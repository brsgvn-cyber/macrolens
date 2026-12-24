// api/market.js
// Kur ve emtia fiyatları. Birincil kaynak: Yahoo Finance grafik uç noktası (anahtarsız).
// Yahoo yanıt vermezse kurlar için yedek: Frankfurter (ECB referans kurları, günlük).
// Yalnız gerçekleşmiş fiyatlar döner; ileriye dönük değer üretilmez. Veri gelmezse alan null kalır.
// Önbellek: 5 dakika.

const SYMBOLS = [
  { key: 'USDTL',  symbol: 'USDTRY=X', label: 'USD/TL',   group: 'fx' },
  { key: 'EURTL',  symbol: 'EURTRY=X', label: 'EUR/TL',   group: 'fx' },
  { key: 'EURUSD', symbol: 'EURUSD=X', label: 'EUR/USD',  group: 'fx' },
  { key: 'DXY',    symbol: 'DX-Y.NYB', label: 'Dolar endeksi (DXY)', group: 'fx' },
  { key: 'GOLD',   symbol: 'GC=F',     label: 'Ons altın', group: 'commodities', unit: 'dolar' },
  { key: 'SILVER', symbol: 'SI=F',     label: 'Gümüş',    group: 'commodities', unit: 'dolar' },
  { key: 'BRENT',  symbol: 'BZ=F',     label: 'Brent petrol', group: 'commodities', unit: 'dolar' },
  { key: 'WTI',    symbol: 'CL=F',     label: 'WTI petrol', group: 'commodities', unit: 'dolar' },
  { key: 'VIX',    symbol: '^VIX',     label: 'VIX (S&P 500 oynaklık endeksi)', group: 'risk' },
  { key: 'NATGAS', symbol: 'NG=F',     label: 'Doğal gaz (Henry Hub)', group: 'commodities', unit: 'dolar' },
];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function yahooChart(symbol, range = '5d', interval = '1d') {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastErr;
  for (const h of hosts) {
    try {
      const r = await fetch(`https://${h}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`,
        { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const res = j?.chart?.result?.[0];
      if (!res?.meta) throw new Error('boş yanıt');
      return res;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

function quoteFromChart(res) {
  const m = res.meta;
  const price = m.regularMarketPrice ?? null;
  // Önceki kapanış: günlük kapanış serisinin sondan bir önceki değeri; yoksa meta alanları.
  const closes = (res.indicators?.quote?.[0]?.close || []).filter(v => v != null);
  const prev = closes.length >= 2 ? closes[closes.length - 2] : (m.chartPreviousClose ?? m.previousClose ?? null);
  // Haftalık değişim (Günlük Hazine Özeti): son işlem gününden 7 takvim günü önceki veya daha eski son kapanış
  const ts = res.timestamp || [], cl = res.indicators?.quote?.[0]?.close || [];
  let week = null;
  const sonT = m.regularMarketTime || ts[ts.length - 1];
  if (sonT && price != null) {
    for (let i = ts.length - 1; i >= 0; i--) {
      if (ts[i] <= sonT - 7 * 86400 && cl[i] != null) { week = { date: new Date(ts[i] * 1000).toISOString().slice(0, 10), close: cl[i], changePct: (price - cl[i]) / cl[i] * 100 }; break; }
    }
  }
  return {
    week,
    price,
    prevClose: prev,
    changePct: price != null && prev ? (price - prev) / prev * 100 : null,
    time: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null,
    source: 'Yahoo Finance',
  };
}

// Son bir ayın günlük kapanışları (Panel sekmesindeki Brent kartının seyir çizgisi)
function gunlukSeri(res) {
  const ts = res.timestamp || [], cl = res.indicators?.quote?.[0]?.close || [];
  return ts.map((t, i) => ({ t: new Date(t * 1000).toISOString().slice(0, 10), v: cl[i] })).filter(p => p.v != null);
}

async function frankfurter() {
  // ECB referans kurları: USD/TL, EUR/TL, EUR/USD son iki iş günü
  const end = new Date();
  const start = new Date(end.getTime() - 10 * 86400000);
  const d = x => x.toISOString().slice(0, 10);
  const r = await fetch(`https://api.frankfurter.app/${d(start)}..${d(end)}?from=EUR&to=TRY,USD`);
  if (!r.ok) throw new Error(`Frankfurter HTTP ${r.status}`);
  const j = await r.json();
  const dates = Object.keys(j.rates).sort();
  const last = j.rates[dates[dates.length - 1]];
  const prev = j.rates[dates[dates.length - 2]];
  const mk = (p, q, date) => ({ price: p, prevClose: q, changePct: q ? (p - q) / q * 100 : null,
    time: date, source: 'ECB referans kuru (Frankfurter)' });
  const date = dates[dates.length - 1];
  return {
    EURTL: mk(last.TRY, prev?.TRY, date),
    EURUSD: mk(last.USD, prev?.USD, date),
    USDTL: mk(last.TRY / last.USD, prev ? prev.TRY / prev.USD : null, date),
  };
}

// VIX günlük kapanış, Aralık 2023'ten bugüne (CDS grafiğiyle aynı dönem)
const VIX_BASLANGIC = '2023-12-01';
async function vixHistory() {
  const res = await yahooChart('^VIX', '5y', '1d');
  const ts = res.timestamp || [];
  const cl = res.indicators?.quote?.[0]?.close || [];
  const seri = ts.map((t, i) => ({ t: new Date(t * 1000).toISOString().slice(0, 10), v: cl[i] }))
    .filter(p => p.v != null && p.t >= VIX_BASLANGIC);
  return seri.length > 20 ? { seri, source: 'Yahoo Finance (^VIX, Cboe)' } : null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const results = await Promise.allSettled(SYMBOLS.map(s => yahooChart(s.symbol, '1mo')));
  const items = {};
  SYMBOLS.forEach((s, i) => {
    const q = results[i].status === 'fulfilled' ? quoteFromChart(results[i].value) : null;
    items[s.key] = { key: s.key, symbol: s.symbol, label: s.label, group: s.group, unit: s.unit || null,
      ...(s.key === 'BRENT' && q ? { seri: gunlukSeri(results[i].value) } : {}),
      ...(q || { price: null, prevClose: null, changePct: null, week: null, time: null, source: null }) };
  });

  const fxMissing = ['USDTL', 'EURTL', 'EURUSD'].some(k => items[k].price == null);
  if (fxMissing) {
    try {
      const f = await frankfurter();
      for (const k of Object.keys(f)) if (items[k].price == null) Object.assign(items[k], f[k]);
    } catch (e) { /* kur verisi yok: alanlar null kalır */ }
  }

  const [h2] = await Promise.allSettled([vixHistory()]);
  const vix = h2.status === 'fulfilled' ? h2.value : null;

  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  return res.status(200).json({ timestamp: new Date().toISOString(), items, vix_history: vix });
}
