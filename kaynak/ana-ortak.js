// kaynak/ana.html ve kaynak/ozet.html betiklerinin ortak yardımcıları (biçimlendirme, tarih, bağlantı).
// MacroLenz Research veri katmanı.
// Kurallar: yalnız gerçekleşmiş, kaynaklı ve tarihli değerler gösterilir; ileriye dönük seviye yazılmaz.
// Verisi gelmeyen kutu gizli kalır; yerine tahmin veya sabit değer konmaz.

const AYLAR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const AY_KISA = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
let site = null, market = null, fred = null, enfl = null, abdEgri = null;
const charts = {};

// Biçimlendirme: Türkçe ondalık virgül, yüzde işareti rakamın solunda (%3,2)
const num = (v, d = 2) => (v == null || isNaN(v)) ? null : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 2) => num(v, d) == null ? null : '%' + num(v, d);
// Yuvarlanınca sıfır olan değişimde işaret yazılmaz (%0,00); diğerlerinde + veya - rakamın solundadır
const yuv = (v, d) => Math.round(Number(v) * 10 ** d) / 10 ** d;
const sgnPct = (v, d = 2) => v == null || isNaN(v) ? null : (yuv(v, d) > 0 ? '+' : yuv(v, d) < 0 ? '-' : '') + '%' + num(Math.abs(yuv(v, d)), d);
const sgnNum = (v, d = 2) => v == null || isNaN(v) ? null : (yuv(v, d) > 0 ? '+' : yuv(v, d) < 0 ? '-' : '') + num(Math.abs(yuv(v, d)), d);
const BEKLE = '<span class="bekleniyor">Veri bekleniyor</span>';
// Kaynak etiketi: birincil kaynak öne, aracı haber kanalı yalnız bağlantının ipucunda (TÜİK · 3 Aralık 2026)
function kaynakEtiket(kaynak, url, tarih) {
  const ham = String(kaynak || '').trim();
  const m = ham.match(/^([^()]+?)\s*\((.+)\)\s*$/);
  let ad = m ? m[1].trim() : ham;
  const arac = m ? m[2].trim() : '';
  ad = ad.replace(/\s+kararı$/, '');
  const ipucu = arac ? ` title="Aktarım: ${arac.replace(/"/g, '')}"` : '';
  const metin = url ? `<a href="${url}" target="_blank" rel="noopener"${ipucu}>${ad}</a>` : ad;
  return metin + (tarih ? ` &middot; ${tarih}` : '');
}
const saatTR = t => { const d = new Date(t); const g = d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
  const h = d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.'); return `${g}, ${h}`; };
function trDate(s) {
  if (!s) return '';
  const p = s.slice(0, 10).split('-').map(Number);
  if (p.length === 2 || isNaN(p[2])) return `${AYLAR[p[1] - 1]} ${p[0]}`;
  return `${p[2]} ${AYLAR[p[1] - 1]} ${p[0]}`;
}
const cls = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';

const link = (txt, url) => url ? `<a href="${url}" target="_blank" rel="noopener">${txt}</a>` : txt;

async function getJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return r.json();
}

// Bugünün tarihi İstanbul saatine göre (YYYY-MM-DD)
const bugunTR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
const gunEkle = (t, g) => new Date(Date.parse(t + 'T00:00:00Z') + g * 86400000).toISOString().slice(0, 10);
const yon = (a, b) => b > a ? 'yükseldi' : b < a ? 'düştü' : 'değişmedi';
const saatMetni = t => new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' });
const yahooUrl = sym => sym ? `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}` : null;
const YAHOO = { USDTL: 'USDTRY=X', EURTL: 'EURTRY=X', EURUSD: 'EURUSD=X', GOLD: 'GC=F', SILVER: 'SI=F', BRENT: 'BZ=F', WTI: 'CL=F', NATGAS: 'NG=F', VIX: '^VIX', DXY: 'DX-Y.NYB' };
