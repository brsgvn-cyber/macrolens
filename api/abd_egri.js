// api/abd_egri.js
// ABD Hazine getiri eğrisi: son gözlem, 1 hafta, 1 ay ve 1 yıl önceki eğri (sabit vadeli getiriler).
// Kaynak: FRED (St. Louis Fed) anahtarsız fredgraph.csv; seriler ABD Hazinesi'nin günlük getiri eğrisinden türetilir.
// Yalnız gerçekleşmiş gözlemler döner; ileriye dönük değer yoktur. Önbellek: 6 saat.
const UA = 'Mozilla/5.0 (X11; Linux x86_64) MacroLenzFetcher/1.0';

const VADELER = [
  ['3 ay', 'DGS3MO'], ['6 ay', 'DGS6MO'], ['1 yıl', 'DGS1'], ['2 yıl', 'DGS2'], ['3 yıl', 'DGS3'],
  ['5 yıl', 'DGS5'], ['7 yıl', 'DGS7'], ['10 yıl', 'DGS10'], ['20 yıl', 'DGS20'], ['30 yıl', 'DGS30'],
];

const KEY = process.env.FRED_API_KEY || null;
async function csv(id, bas) {
  // FRED_API_KEY varsa resmi API (api/fred.js ile aynı yol); anahtarsız fredgraph.csv Vercel'den 403 verebiliyor (2026-12-20)
  if (KEY) {
    const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${KEY}&file_type=json&observation_start=${bas}`);
    if (r.ok) {
      const j = await r.json();
      return (j.observations || []).filter(o => o.value !== '.' && o.value !== '').map(o => ({ t: o.date, v: parseFloat(o.value) })).filter(o => !isNaN(o.v));
    }
  }
  // FRED aynı anda çok istekte zaman zaman 403/429 döner: kısa beklemeyle en fazla 3 deneme (2026-12-20)
  let r;
  for (let d = 0; d < 3; d++) {
    r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${bas}`, { headers: { 'User-Agent': UA } });
    if (r.ok || ![403, 429, 500, 502, 503].includes(r.status)) break;
    await new Promise(z => setTimeout(z, 400 * (d + 1) + Math.random() * 300));
  }
  if (!r.ok) throw new Error(`${id} HTTP ${r.status}`);
  const t = await r.text();
  return t.trim().split('\n').slice(1).map(l => l.split(','))
    .filter(p => p.length >= 2 && p[1] !== '.' && p[1] !== '')
    .map(p => ({ t: p[0], v: parseFloat(p[1]) })).filter(o => !isNaN(o.v));
}

// gün tarihine eşit veya ondan önceki son gözlem
const oncekiGozlem = (obs, gun) => { let b = null; for (const o of obs) { if (o.t <= gun) b = o; else break; } return b; };
const gunEkle = (t, g) => new Date(Date.parse(t + 'T00:00:00Z') + g * 86400000).toISOString().slice(0, 10);
const ayEkle = (t, a) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + a); return d.toISOString().slice(0, 10); };

export function egriler(seriler) {
  // Son tarih: 10 yıllık ve 2 yıllık getirinin birlikte bulunduğu en yeni gün
  const g10 = seriler['DGS10'] || [], g2 = new Set((seriler['DGS2'] || []).map(o => o.t));
  const son = [...g10].reverse().find(o => g2.has(o.t));
  if (!son) throw new Error('ortak son gözlem yok');
  const hedefler = [
    ['son', 'Son gözlem', son.t],
    ['hafta', '1 hafta önce', gunEkle(son.t, -7)],
    ['ay', '1 ay önce', ayEkle(son.t, -1)],
    ['yil', '1 yıl önce', ayEkle(son.t, -12)],
  ];
  return hedefler.map(([anahtar, ad, gun]) => {
    const noktalar = VADELER.map(([, id]) => oncekiGozlem(seriler[id] || [], gun));
    const tarih = noktalar.filter(Boolean).map(o => o.t).sort().pop() || gun;
    return { anahtar, ad, tarih, degerler: noktalar.map(o => (o ? o.v : null)) };
  });
}

export default async function handler(req, res) {
  try {
    const bas = ayEkle(new Date().toISOString().slice(0, 10), -13);
    // İkişerli gruplar halinde çekilir (FRED eşzamanlı isteklerde 403 verebiliyor)
    const seriler = {};
    for (let i = 0; i < VADELER.length; i += 2) {
      const grup = VADELER.slice(i, i + 2);
      const sonuc = await Promise.allSettled(grup.map(([, id]) => csv(id, bas)));
      grup.forEach(([, id], j) => { if (sonuc[j].status === 'fulfilled') seriler[id] = sonuc[j].value; });
    }
    const e = egriler(seriler);
    res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
    res.status(200).json({
      kaynak: 'FRED, St. Louis Fed (ABD Hazinesi sabit vadeli getirileri: ' + VADELER.map(v => v[1]).join(', ') + ')',
      url: 'https://fred.stlouisfed.org/categories/115',
      vadeler: VADELER.map(v => v[0]), egriler: e,
    });
  } catch (e) {
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=600');
    res.status(502).json({ hata: String(e.message || e) });
  }
}
