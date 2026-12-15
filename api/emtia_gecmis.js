// api/emtia_gecmis.js
// Terminal Görünümü emtia grafiği: Brent petrol (BZ=F) ve ons altın (GC=F) için son 13 ayın aylık kapanışları.
// Kaynak: Yahoo Finance grafik uç noktası (anahtarsız), api/market.js ile aynı yöntem.
// Yalnız gerçekleşmiş fiyatlar döner; ileriye dönük değer üretilmez. Veri gelmezse alan null kalır. Önbellek: 6 saat.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const SEMBOLLER = [
  { key: 'brent', symbol: 'BZ=F', label: 'Brent petrol (dolar/varil)' },
  { key: 'altin', symbol: 'GC=F', label: 'Ons altın (dolar)' },
];

async function yahooChart(symbol) {
  let lastErr;
  for (const h of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    try {
      const r = await fetch(`https://${h}/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1mo`,
        { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const res = (await r.json())?.chart?.result?.[0];
      if (!res?.timestamp) throw new Error('boş yanıt');
      return res;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// Aylık seri: { t: 'YYYY-MM', v }. Aynı aya düşen birden fazla nokta varsa sonuncusu alınır (içinde bulunulan ay = son fiyat).
export function aylikSeri(res) {
  const ts = res.timestamp || [], cl = res.indicators?.quote?.[0]?.close || [];
  const ay = new Map();
  ts.forEach((t, i) => { if (cl[i] != null) ay.set(new Date(t * 1000).toISOString().slice(0, 7), +cl[i].toFixed(2)); });
  if (res.meta?.regularMarketPrice != null && res.meta?.regularMarketTime) {
    ay.set(new Date(res.meta.regularMarketTime * 1000).toISOString().slice(0, 7), +res.meta.regularMarketPrice.toFixed(2));
  }
  return [...ay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-13).map(([t, v]) => ({ t, v }));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();
  const sonuc = await Promise.allSettled(SEMBOLLER.map(s => yahooChart(s.symbol)));
  const out = { timestamp: new Date().toISOString(), source: 'Yahoo Finance' };
  SEMBOLLER.forEach((s, i) => {
    const seri = sonuc[i].status === 'fulfilled' ? aylikSeri(sonuc[i].value) : [];
    out[s.key] = seri.length >= 6 ? { seri, symbol: s.symbol, label: s.label } : null;
  });
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=43200');
  return res.status(200).json(out);
}
