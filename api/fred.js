// api/fred.js
// ABD ve Euro Bölgesi verileri, FRED (St. Louis Fed).
// FRED_API_KEY ortam değişkeni varsa resmi API, yoksa anahtarsız fredgraph.csv kullanılır.
// Yalnız gerçekleşmiş, tarihli gözlemler döner. Önbellek: 6 saat.

const KEY = process.env.FRED_API_KEY || null;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) MacroLenzFetcher/1.0';

// tip: 'seviye' son gözlem; 'yillik' 12 ay önceye göre yüzde değişim (endeks serileri)
const SERIES = [
  { key: 'fed_ust',      id: 'DFEDTARU', label: 'Fed hedef aralığı üst sınırı', tip: 'seviye' },
  { key: 'fed_alt',      id: 'DFEDTARL', label: 'Fed hedef aralığı alt sınırı', tip: 'seviye' },
  { key: 'issizlik',     id: 'UNRATE',   label: 'ABD işsizlik oranı', tip: 'seviye' },
  { key: 'tufe',         id: 'CPIAUCSL', label: 'ABD TÜFE (yıllık)', tip: 'yillik' },
  { key: 'buyume',       id: 'A191RL1Q225SBEA', label: 'ABD GSYH büyümesi (çeyreklik, yıllıklandırılmış)', tip: 'seviye' },
  { key: 'ecb_mevduat',  id: 'ECBDFR',   label: 'ECB mevduat faizi', tip: 'seviye' },
  { key: 'euro_tufe',    id: 'CP0000EZ19M086NEST', label: 'Euro Bölgesi TÜFE (yıllık)', tip: 'yillik' },
  { key: 'y3a',  id: 'DGS3MO', label: '3 ay',  tip: 'seviye', egri: true },
  { key: 'y6a',  id: 'DGS6MO', label: '6 ay',  tip: 'seviye', egri: true },
  { key: 'y1',   id: 'DGS1',   label: '1 yıl', tip: 'seviye', egri: true },
  { key: 'y2',   id: 'DGS2',   label: '2 yıl', tip: 'seviye', egri: true },
  { key: 'y5',   id: 'DGS5',   label: '5 yıl', tip: 'seviye', egri: true },
  { key: 'y10',  id: 'DGS10',  label: '10 yıl', tip: 'seviye', egri: true },
  { key: 'y30',  id: 'DGS30',  label: '30 yıl', tip: 'seviye', egri: true },
];

function startDate(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

async function fetchObs(id, days) {
  const start = startDate(days);
  if (KEY) {
    const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${KEY}&file_type=json&observation_start=${start}`);
    if (!r.ok) throw new Error(`FRED HTTP ${r.status}`);
    const j = await r.json();
    return (j.observations || []).filter(o => o.value !== '.').map(o => ({ t: o.date, v: parseFloat(o.value) }));
  }
  const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`FRED HTTP ${r.status}`);
  const txt = await r.text();
  return txt.trim().split('\n').slice(1).map(l => l.split(','))
    .filter(p => p.length >= 2 && p[1] !== '.' && p[1] !== '')
    .map(p => ({ t: p[0], v: parseFloat(p[1]) }))
    .filter(o => !isNaN(o.v));
}

function sonra(obs, t) {
  // t tarihine en yakın önceki veya eşit gözlem
  let best = null;
  for (const o of obs) if (o.t <= t) best = o;
  return best;
}

async function build(s) {
  const days = s.tip === 'yillik' ? 500 : (s.key.startsWith('fed') || s.key === 'ecb_mevduat') ? 420 : 120;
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
    if (s.egri) {
      const ayOnce = new Date(son.t); ayOnce.setMonth(ayOnce.getMonth() - 1);
      const o = sonra(obs, ayOnce.toISOString().slice(0, 10));
      out.monthAgo = o ? o.v : null;
    }
    if (s.key === 'fed_ust' || s.key === 'ecb_mevduat') {
      // Aylık örneklenmiş 12 aylık geçmiş (grafik için)
      const ay = {};
      for (const o of obs) ay[o.t.slice(0, 7)] = o.v;
      out.history = Object.keys(ay).sort().slice(-13).map(k => ({ t: k, v: ay[k] }));
    }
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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();
  const [results, fp] = await Promise.all([Promise.allSettled(SERIES.map(build)), Promise.allSettled([fedPrime()])]);
  const data = {};
  SERIES.forEach((s, i) => {
    if (results[i].status === 'fulfilled') data[s.key] = results[i].value;
  });
  if (fp[0].status === 'fulfilled') data.fed_prime = fp[0].value;
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=3600');
  return res.status(200).json({ timestamp: new Date().toISOString(), source: 'FRED, St. Louis Fed', data });
}
