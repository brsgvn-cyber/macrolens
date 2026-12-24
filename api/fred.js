// api/fred.js
// ABD ve Euro Bölgesi verileri, FRED (St. Louis Fed).
// FRED_API_KEY ortam değişkeni varsa resmi API, yoksa anahtarsız fredgraph.csv kullanılır.
// Yalnız gerçekleşmiş, tarihli gözlemler döner. Önbellek: 6 saat.

const KEY = process.env.FRED_API_KEY || null;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) MacroLenzFetcher/1.0';

// tip: 'seviye' son gözlem; 'yillik' 12 ay önceye göre yüzde değişim (endeks serileri)
const SERIES = [
  { key: 'tufe',         id: 'CPIAUCSL', label: 'ABD TÜFE (yıllık)', tip: 'yillik' },
  { key: 'ecb_mevduat',  id: 'ECBDFR',   label: 'ECB mevduat faizi', tip: 'seviye' },
  { key: 'euro_tufe',    id: 'CP0000EZ19M086NEST', label: 'Euro Bölgesi TÜFE (yıllık)', tip: 'yillik' },
  // ABD Hazine sabit vadeli getirileri ve işsizlik oranı (ana sayfa Küresel Görünüm ve özet)
  { key: 'ust_3m',       id: 'DGS3MO',   label: 'ABD Hazine 3 ay', tip: 'seviye' },
  { key: 'ust_2y',       id: 'DGS2',     label: 'ABD Hazine 2 yıl', tip: 'seviye' },
  { key: 'ust_10y',      id: 'DGS10',    label: 'ABD Hazine 10 yıl', tip: 'seviye' },
  { key: 'ust_30y',      id: 'DGS30',    label: 'ABD Hazine 30 yıl', tip: 'seviye' },
  { key: 'abd_issizlik', id: 'UNRATE',   label: 'ABD işsizlik oranı', tip: 'seviye' },
];

function startDate(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

// FRED zaman zaman yanıtı uzun süre bekletiyor veya 403/429 dönüyor (2026-12-24: 40 saniyeyi aşan yanıt görüldü).
// Her istek kısa sürede kesilir ve yeniden denenir; aynı anda en fazla 5 istek gönderilir.
const ISTEK_SURESI = 2500, DENEME = 3, ESZAMANLI = 5;
let acik = 0;
const sira = [];
async function siraliCalistir(fn) {
  if (acik >= ESZAMANLI) await new Promise(z => sira.push(z)); else acik++;
  try { return await fn(); }
  finally { const s = sira.shift(); if (s) s(); else acik--; }
}

async function metinAl(url, ek) {
  let hata;
  for (let d = 0; d < DENEME; d++) {
    if (d) await new Promise(z => setTimeout(z, 300 * d + Math.random() * 200));
    try {
      const r = await fetch(url, { ...ek, signal: AbortSignal.timeout(ISTEK_SURESI) });
      if (r.ok) return await r.text();
      hata = new Error(`HTTP ${r.status}`);
      if (![403, 408, 429, 500, 502, 503, 504].includes(r.status)) break;
    } catch (e) { hata = e; }
  }
  throw hata;
}

async function fetchObs(id, days) {
  const start = startDate(days);
  return siraliCalistir(async () => {
    if (KEY) {
      try {
        const j = JSON.parse(await metinAl(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${KEY}&file_type=json&observation_start=${start}`));
        return (j.observations || []).filter(o => o.value !== '.' && o.value !== '').map(o => ({ t: o.date, v: parseFloat(o.value) })).filter(o => !isNaN(o.v));
      } catch (e) { /* resmi API yanıt vermezse anahtarsız CSV denenir */ }
    }
    const txt = await metinAl(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`, { headers: { 'User-Agent': UA } });
    return txt.trim().split('\n').slice(1).map(l => l.split(','))
      .filter(p => p.length >= 2 && p[1] !== '.' && p[1] !== '')
      .map(p => ({ t: p[0], v: parseFloat(p[1]) }))
      .filter(o => !isNaN(o.v));
  });
}

function sonra(obs, t) {
  // t tarihine en yakın önceki veya eşit gözlem
  let best = null;
  for (const o of obs) if (o.t <= t) best = o;
  return best;
}

async function build(s) {
  const days = s.tip === 'yillik' ? 500 : 120;
  const obs = await fetchObs(s.id, days);
  if (!obs.length) throw new Error('gözlem yok');
  const son = obs[obs.length - 1];
  const out = { key: s.key, id: s.id, label: s.label, url: `https://fred.stlouisfed.org/series/${s.id}` };
  if (s.tip === 'yillik') {
    // Yıllık değişim, 12 ay önceki gözlemi bulunan en yeni ay için hesaplanır.
    // (ABD'de Ekim 2025 TÜFE'si yayımlanmadığı için bazı aylarda 12 ay önceki gözlem yoktur.)
    const yoy = o => {
      const d = o.t.split('-').map(Number);
      const t = `${d[0] - 1}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`;
      const y = obs.find(x => x.t === t);
      return y ? (o.v / y.v - 1) * 100 : null;
    };
    let i = obs.length - 1;
    while (i >= 0 && yoy(obs[i]) == null) i--;
    if (i < 0) throw new Error('12 ay önceki gözlem yok');
    out.value = yoy(obs[i]);
    out.date = obs[i].t;
    out.prevValue = i > 0 ? yoy(obs[i - 1]) : null;
  } else {
    out.value = son.v;
    out.date = son.t;
    out.prevValue = obs.length > 1 ? obs[obs.length - 2].v : null;
  }
  return out;
}

// Fed hedef aralığı ve ABD Prime Rate, son 3 yıl, haftalık örneklenmiş (grafik için)
async function fedPrime() {
  const days = 3 * 365 + 7;
  const [ust, alt, prime] = await Promise.all(['DFEDTARU', 'DFEDTARL', 'DPRIME'].map(id => fetchObs(id, days)));
  if (!ust.length || !alt.length || !prime.length) throw new Error('gözlem yok');
  const tarihler = [...new Set([...ust, ...alt, ...prime].map(o => o.t))].sort();
  const haftalik = {};
  for (const t of tarihler) {
    const d = new Date(t + 'T00:00:00Z');
    const pazartesi = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    const u = sonra(ust, t), a = sonra(alt, t), p = sonra(prime, t);
    if (u && a && p) haftalik[pazartesi] = { t, ust: u.v, alt: a.v, prime: p.v };
  }
  const seri = Object.keys(haftalik).sort().map(k => haftalik[k]);
  const son = { ust: ust[ust.length - 1], alt: alt[alt.length - 1], prime: prime[prime.length - 1] };
  return {
    seri,
    son: { ust: son.ust.v, alt: son.alt.v, prime: son.prime.v, fedTarih: son.ust.t, primeTarih: son.prime.t },
    kaynak: 'FRED, St. Louis Fed (DFEDTARL, DFEDTARU, DPRIME)',
    url: 'https://fred.stlouisfed.org/series/DPRIME',
  };
}

// ECB mevduat faizi (FRED ECBDFR, haftalık) ve Euro Bölgesi şirket kredisi bileşik maliyeti
// (ECB Data Portal, MIR.M.U2.B.A2I.AM.R.A.2240.EUR.N, aylık), son 3 yıl
const MIR_SERI = 'MIR.M.U2.B.A2I.AM.R.A.2240.EUR.N';
async function ecbMir(baslangicAy) {
  const txt = await metinAl(`https://data-api.ecb.europa.eu/service/data/MIR/${MIR_SERI.slice(4)}?format=csvdata&detail=dataonly&startPeriod=${baslangicAy}`,
    { headers: { 'User-Agent': UA, 'Accept': 'text/csv' } });
  const satirlar = txt.trim().split(/\r?\n/);
  const bas = satirlar[0].split(',');
  const it = bas.indexOf('TIME_PERIOD'), iv = bas.indexOf('OBS_VALUE');
  if (it < 0 || iv < 0) throw new Error('ECB CSV biçimi tanınmadı');
  return satirlar.slice(1).map(l => l.split(',')).map(p => ({ t: p[it], v: parseFloat(p[iv]) }))
    .filter(o => /^\d{4}-\d{2}$/.test(o.t) && !isNaN(o.v)).sort((a, b) => a.t < b.t ? -1 : 1);
}

async function euroFaiz() {
  const days = 3 * 365 + 7;
  const [ecb, mir] = await Promise.allSettled([fetchObs('ECBDFR', days), ecbMir(startDate(days).slice(0, 7))]);
  const e = ecb.status === 'fulfilled' ? ecb.value : [];
  const m = mir.status === 'fulfilled' ? mir.value : [];
  if (!e.length && !m.length) throw new Error('gözlem yok');
  const haftalik = {};
  for (const o of e) {
    const d = new Date(o.t + 'T00:00:00Z');
    const pazartesi = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    haftalik[pazartesi] = { t: o.t, ecb: o.v };
  }
  const seri = Object.keys(haftalik).sort().map(k => haftalik[k]);
  return {
    seri, mir: m,
    son: { ecb: e.length ? e[e.length - 1].v : null, ecbTarih: e.length ? e[e.length - 1].t : null,
      mir: m.length ? m[m.length - 1].v : null, mirAy: m.length ? m[m.length - 1].t : null },
    kaynak_ecb: 'FRED, St. Louis Fed (ECBDFR)', url_ecb: 'https://fred.stlouisfed.org/series/ECBDFR',
    kaynak_mir: 'ECB Data Portal (MIR, şirket kredileri bileşik maliyet göstergesi)',
    url_mir: `https://data.ecb.europa.eu/data/datasets/MIR/${MIR_SERI}`,
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();
  const [results, fp] = await Promise.all([Promise.allSettled(SERIES.map(build)), Promise.allSettled([fedPrime(), euroFaiz()])]);
  const data = {};
  SERIES.forEach((s, i) => {
    if (results[i].status === 'fulfilled') data[s.key] = results[i].value;
  });
  if (fp[0].status === 'fulfilled') data.fed_prime = fp[0].value;
  if (fp[1].status === 'fulfilled') data.euro_faiz = fp[1].value;
  if (!Object.keys(data).length) {
    // Hiç veri yoksa hata döner: önbellekteki son iyi yanıt boş yanıtla değişmez (stale-if-error)
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ hata: 'FRED yanıt vermedi' });
  }
  // Eksik yanıt 6 saat saklanmaz, kısa sürede yeniden denenir
  const tam = SERIES.every(s => data[s.key]) && data.fed_prime && data.euro_faiz?.seri.length && data.euro_faiz.mir.length;
  res.setHeader('Cache-Control', tam ? 's-maxage=21600, stale-while-revalidate=86400, stale-if-error=86400' : 's-maxage=60');
  return res.status(200).json({ timestamp: new Date().toISOString(), source: 'FRED, St. Louis Fed', data });
}
