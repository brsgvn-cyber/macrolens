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
    const d = new Date(son.t); d.setFullYear(d.getFullYear() - 1);
    const yilOnce = obs.find(o => o.t === d.toISOString().slice(0, 10));
    if (!yilOnce) throw new Error('12 ay önceki gözlem yok');
    out.value = (son.v / yilOnce.v - 1) * 100;
    out.date = son.t;
    const onceki = obs[obs.length - 2];
    const d2 = new Date(onceki.t); d2.setFullYear(d2.getFullYear() - 1);
    const yilOnce2 = obs.find(o => o.t === d2.toISOString().slice(0, 10));
    out.prevValue = yilOnce2 ? (onceki.v / yilOnce2.v - 1) * 100 : null;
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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();
  const results = await Promise.allSettled(SERIES.map(build));
  const data = {};
  SERIES.forEach((s, i) => {
    if (results[i].status === 'fulfilled') data[s.key] = results[i].value;
  });
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=3600');
  return res.status(200).json({ timestamp: new Date().toISOString(), source: 'FRED, St. Louis Fed', data });
}
