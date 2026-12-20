// api/fed10y.js (önizleme)
// Fed politika faizi (hedef üst sınır) ve ABD 10 yıllık tahvil getirisi, son 20 yıl, 6 aylık dönem sonu gözlemleri.
// Kaynak: FRED (St. Louis Fed) anahtarsız fredgraph.csv. DFEDTAR 2008-12-15'e kadar tek hedef, sonrası DFEDTARU.
const UA = 'Mozilla/5.0 (X11; Linux x86_64) MacroLenzFetcher/1.0';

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
const sonDeger = (obs, gun) => { let b = null; for (const o of obs) { if (o.t <= gun) b = o; else break; } return b; };

export default async function handler(req, res) {
  try {
    const simdi = new Date();
    const basYil = simdi.getUTCFullYear() - 20;
    const bas = `${basYil - 1}-01-01`;
    const [g10, eski, ust] = await Promise.all([csv('DGS10', bas), csv('DFEDTAR', bas), csv('DFEDTARU', '2008-12-01')]);
    const fed = [...eski.filter(o => o.t < '2008-12-16'), ...ust].sort((a, b) => a.t < b.t ? -1 : 1);
    const nokta = [];
    for (let y = basYil; y <= simdi.getUTCFullYear(); y++) {
      for (const g of [`${y}-06-30`, `${y}-12-31`]) {
        if (g > g10[g10.length - 1].t) continue;
        if (g < `${basYil}-12-31`) continue;
        const a = sonDeger(g10, g), b = sonDeger(fed, g);
        if (a && b) nokta.push({ donem: g.slice(0, 7), t10: a.v, t10_tarih: a.t, fed: b.v, fed_tarih: b.t });
      }
    }
    const s10 = g10[g10.length - 1], sf = fed[fed.length - 1];
    nokta.push({ donem: s10.t.slice(0, 7), t10: s10.v, t10_tarih: s10.t, fed: sf.v, fed_tarih: sf.t, son: true });
    res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
    res.status(200).json({ kaynak: 'FRED: DGS10, DFEDTAR, DFEDTARU', nokta });
  } catch (e) {
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=600');
    res.status(502).json({ hata: String(e.message || e) });
  }
}
