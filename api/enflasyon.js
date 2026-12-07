// api/enflasyon.js
// İngiltere ve Japonya yıllık TÜFE (en son açıklanan ay). Yalnız gerçekleşmiş, kaynaklı ve tarihli değerler.
//   İngiltere: OECD Data Explorer (SDMX), CPI, yıllık değişim (GY).
//   Japonya: Japonya İstatistik Bürosu (stat.go.jp), ulusal TÜFE son ay özeti, genel endeks yıllık değişim.
// Önbellek: 12 saat.

const UA = 'Mozilla/5.0 (X11; Linux x86_64) MacroLenzFetcher/1.0';

async function ingiltere() {
  const start = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 7);
  const url = `https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/GBR.M.N.CPI.PA._T.N.GY?startPeriod=${start}&dimensionAtObservation=AllDimensions&format=jsondata`;
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`OECD HTTP ${r.status}`);
  const j = await r.json();
  const st = (j.data.structures || [j.data.structure])[0];
  const dims = st.dimensions.observation;
  const ti = dims.findIndex(d => d.id === 'TIME_PERIOD');
  const obs = Object.entries(j.data.dataSets[0].observations)
    .map(([k, v]) => ({ t: dims[ti].values[Number(k.split(':')[ti])].id, v: Number(v[0]) }))
    .filter(o => !isNaN(o.v)).sort((a, b) => a.t < b.t ? -1 : 1);
  if (!obs.length) throw new Error('gözlem yok');
  const son = obs[obs.length - 1];
  return { value: son.v, date: son.t, kaynak: 'OECD (İngiltere TÜFE, yıllık)', url: 'https://data-explorer.oecd.org/' };
}

// Yedek: İngiltere İstatistik Ofisi (ONS), D7G7 (CPI yıllık oran)
async function ingiltereOns() {
  const url = 'https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23/data';
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`ONS HTTP ${r.status}`);
  const j = await r.json();
  const AY = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  const m = (j.months || []).map(o => ({ t: `${o.year}-${String(AY[String(o.month).slice(0, 3).toUpperCase()]).padStart(2, '0')}`, v: Number(o.value) }))
    .filter(o => !isNaN(o.v) && !o.t.includes('undefined')).sort((a, b) => a.t < b.t ? -1 : 1);
  if (!m.length) throw new Error('gözlem yok');
  const son = m[m.length - 1];
  return { value: son.v, date: son.t, kaynak: 'ONS (İngiltere TÜFE, yıllık)', url: 'https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23' };
}

async function japonya() {
  const url = 'https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.html';
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`stat.go.jp HTTP ${r.status}`);
  const html = new TextDecoder('shift_jis').decode(await r.arrayBuffer());
  const ay = html.match(/全国[\s　]*(\d{4})年（令和\d+年）(\d{1,2})月分/);
  const oran = html.match(/総合指数<\/strong>は[^<]*<br>[\s　]*前年同月比は(-?\d+(?:\.\d+)?)[%％]の(上昇|下落)/);
  if (!ay || !oran) throw new Error('sayfa biçimi tanınmadı');
  const v = Number(oran[1]) * (oran[2] === '下落' ? -1 : 1);
  return { value: v, date: `${ay[1]}-${ay[2].padStart(2, '0')}`, kaynak: 'Japonya İstatistik Bürosu (ulusal TÜFE)', url };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const [uk, jp] = await Promise.allSettled([ingiltere().catch(() => ingiltereOns()), japonya()]);
  const data = {};
  if (uk.status === 'fulfilled') data.ingiltere = uk.value; else data.ingiltere_hata = String(uk.reason?.message || uk.reason);
  if (jp.status === 'fulfilled') data.japonya = jp.value; else data.japonya_hata = String(jp.reason?.message || jp.reason);
  res.setHeader('Cache-Control', 's-maxage=43200, stale-while-revalidate=3600');
  return res.status(200).json({ timestamp: new Date().toISOString(), data });
}
