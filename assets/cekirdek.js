/* Çekirdek: veri şeması, masa geçişleri, üst göstergeler, 1. masanın grafikleri ve yükleme düzeni.
   Diğer masaların kodu (assets/masa-*.js), kartları (kaynak/*.html) ve verisi masa ilk açıldığında yüklenir; bkz. dosya sonundaki MASA. */
/* =========================================================
   MERKEZİ VERİ ŞEMASI (YEDEK DEĞERLER)
   Aşağıdaki değerler varsayılan (fallback) değerlerdir. Sayfa açılınca /data/site.json,
   /data/makro_seriler.json, /data/carry.json ve /api/* uç noktalarından gelen gerçek veri
   bu objenin üzerine yazılır. Veri gelmeyen panel yedek değerle çizilir ve panelde
   "Varsayılan veri" etiketiyle tarihi gösterilir.
   ========================================================= */
window.TERMINAL_DATA = {
  ayarlar: {
    // false: kaynaklı verisi olmayan paneller (temsili değerler) canlı sitede gizlenir.
    temsiliPanelleriGoster: false,
    varsayilanTarih: '2026-12-15'
  },
  meta: {
    lastUpdated: 'Güncel veri alınamadı',
    policyRate: 36.00, policyDecision: 'sabit', policyDecisionDate: '2026-12-10', nextMeeting: '2027-01-21',
    aofm: 35.88, aofmDate: '2026-12-15',
    cpiYoY: 30.08, cpiPeriod: 'Kasım 2026', cpiDate: '2026-12-03',
    cpiExp12M: 24.04, cpiExpDate: '2026-11',
    tr2y: 41.65, tr2yDate: '2026-12-14', tr10y: 37.44, tr10yDate: '2026-12-11',
    cds5y: 282.2, cds5yPrevWeek: 288.31, cds5yDate: '2026-12-14',
    usdTl: 51.2463, usdTlChg: 0.09, eurTl: 55.2215, eurTlChg: -0.07, eurUsd: 1.0772, eurUsdChg: -0.12,
    dxy: 105.74, dxyChg: -0.17, vix: 24.61, vixPrev: 23.26,
    brent: 81.49, brentChg: -3.88, gold: 3740.60, goldChg: null,
    fedRange: '4,00-4,25', fedDecision: 'artırım', fedDate: '2026-12-09',
    usSlope: 14, usSlopeDate: null
  },
  eurobondDate: '2026-12-11',
  eurobondCurve: [
    { x: 0.3, y: 5.48, ust: 4.35, label: 'Mar 2027' }, { x: 0.8, y: 5.96, ust: 4.28, label: 'Eyl 2027' },
    { x: 1.1, y: 6.62, ust: 4.22, label: 'Oca 2028' }, { x: 1.8, y: 6.89, ust: 4.15, label: 'Eki 2028' },
    { x: 2.3, y: 7.21, ust: 4.12, label: 'Nis 2029' }, { x: 3.1, y: 6.82, ust: 4.10, label: 'Oca 2030' },
    { x: 3.4, y: 7.49, ust: 4.11, label: 'May 2030' }, { x: 4.2, y: 7.56, ust: 4.14, label: 'Şub 2031' },
    { x: 4.7, y: 7.60, ust: 4.16, label: 'Ağu 2031' }, { x: 5.2, y: 7.74, ust: 4.18, label: 'Şub 2032' },
    { x: 6.1, y: 7.93, ust: 4.21, label: 'Oca 2033' }, { x: 7.1, y: 7.66, ust: 4.24, label: 'Oca 2034' },
    { x: 7.5, y: 7.95, ust: 4.26, label: 'Haz 2034' }, { x: 8.8, y: 8.01, ust: 4.29, label: 'Eyl 2035' },
    { x: 9.9, y: 8.06, ust: 4.32, label: 'Kas 2036' }, { x: 11.0, y: 8.15, ust: 4.35, label: 'Ara 2037' },
    { x: 11.2, y: 7.83, ust: 4.36, label: 'Şub 2038' }, { x: 13.5, y: 8.11, ust: 4.42, label: 'Haz 2040' },
    { x: 14.1, y: 8.41, ust: 4.45, label: 'Oca 2041' }, { x: 16.4, y: 8.45, ust: 4.50, label: 'May 2043' },
    { x: 18.2, y: 8.50, ust: 4.54, label: 'Şub 2045' }, { x: 20.4, y: 8.51, ust: 4.58, label: 'May 2047' }
  ],
  eurobondPrevCurve: null,          // [{x, y}] 1 ay önceki eğri; veri birikince doldurulur
  ustCurve: null,                   // [{x, y}] ABD Hazine eğrisi (api/abd_egri)
  realYieldPath: {
    labels: ['2022 Ç1','2022 Ç3','2023 Ç1','2023 Ç3','2024 Ç1','2024 Ç3','2025 Ç1','2025 Ç3','2026 Ç1','2026 Ç3','Kas 2026'],
    bond10y: [24.5, 13.8, 10.6, 26.2, 27.4, 29.1, 31.8, 33.4, 35.9, 38.2, 37.87],
    cpi: [61.1, 83.5, 50.5, 61.5, 68.5, 49.4, 39.1, 33.2, 31.5, 30.8, 30.08]
  },
  inflationSurprise: { labels: [], zScore: [], gercek: [], beklenti: [], fark: [] },   // gerçek veri gelmezse kart gizlenir
  carryData: {
    labels: ['Oca 26','Şub 26','Mar 26','Nis 26','May 26','Haz 26','Tem 26','Ağu 26','Eyl 26','Eki 26','Kas 26','Ara 26'],
    cumulativeUsdCarryPct: [2.1, 4.3, 6.1, 8.4, 10.9, 13.2, 15.6, 17.8, 19.9, 22.1, 24.3, 25.8],
    remainingBufferPct: [18.5, 16.9, 15.2, 13.8, 12.4, 11.0, 9.6, 8.3, 7.1, 5.9, 4.8, 3.9],
    kesitIndex: null, secimEtiketi: null
  },
  ppfBanks: {
    labels: ['İşbankası (TI1)', 'Ziraat (TZL)', 'Garanti (GTL)', 'Yapı Kredi (YLB)', 'TEB (TKM)'],
    usdReturn52W: [24.8, 24.5, 25.1, 24.9, 25.3], tlReturn52W: null, sepet: null
  },
  impliedYield: {
    // Varsayılan değerler temsilidir; canlıda site.json turkiye.terminal.mevduat_egrisi (EVDS) kullanılır.
    tenors: ['1 aya kadar', '3 aya kadar', '6 aya kadar', '1 yıla kadar', '1 yıl ve üzeri'],
    depositPct: [39.4, 40.1, 38.8, 36.5, 34.0], depositPrevPct: null, usdPct: null, farkPct: null, tarih: null, tarihOnce: null
  },
  hungerWage: {
    labels: ['2023 H1','2023 H2','2024 H1','2024 H2','2025 H1','2025 H2','2026 H1','Kas 2026'],
    hungerTl: [10373, 14431, 18978, 21083, 24650, 27900, 30420, 32180],
    minWageTl: [8506, 11402, 17002, 17002, 22104, 22104, 28500, 28500]
  },
  miseryIndex: {
    labels: ['2005','2008','2011','2014','2017','2019','2021','2022','2023','2024','2025','2026 Ç3'],
    indexVal: [16.2, 24.8, 14.5, 19.8, 21.4, 36.5, 42.1, 101.8, 86.4, 98.2, 79.5, 71.8]
  },
  twinDeficit: {
    labels: ['2019','2020','2021','2022','2023','2024','2025','2026 H2'],
    pctGdp: [-1.8, -8.4, -3.5, -6.2, -9.1, -6.4, -4.3, -3.6],
    cari: null, butce: null
  },
  ipVsGdp: {
    labels: ['2011','2013','2015','2017','2019','2021','2023','2025','2026'],
    ipIndex: [100, 111, 121, 134, 132, 158, 164, 169, 173],
    usdGdpCapitaIndex: [100, 110, 97, 94, 81, 85, 116, 134, 142]
  },
  pmiSeries: {
    labels: ['Oca 22','Tem 22','Oca 23','Tem 23','Oca 24','Tem 24','Oca 25','Tem 25','Oca 26','Kas 26'],
    turkeyPmi: [50.5, 46.9, 50.1, 49.9, 49.2, 47.2, 48.0, 48.6, 49.1, 48.8],
    euroPmi: [58.7, 49.8, 48.8, 42.7, 46.6, 45.8, 46.6, 47.9, 48.4, 47.6]
  }
};

/* Panel durumları: her panelin verisinin nereden geldiği ve son gözlem tarihi.
   tip: 'kaynak' (gerçek veri) | 'temsili' (yedek değer). Besleme başarılı olursa üzerine yazılır. */
const VT = window.TERMINAL_DATA.ayarlar.varsayilanTarih;
const DURUM = {};
['eurobond','realPath','surprise','carry','ppf','implied','fxTable','hunger','misery','twin','ipgdp','pmi','zimni','pmiSektor']
  .forEach(p => DURUM[p] = { tip: 'temsili', tarih: VT, kaynak: 'TERMINAL_DATA varsayılan değeri' });
DURUM.signals = { tip: 'temsili', tarih: VT, kaynak: 'Panellerdeki veriden üretilir' };
const KPI = {};   // kpi tarih satırları
['policy', 'tlref', 'cpi', 'exp', 'slope', 'cds', 'vix', 'fx', 'eurusd', 'comm'].forEach(k => KPI[k] = `Varsayılan değer (${VT.split('-').reverse().join('.')})`);

/* ---------- Biçim yardımcıları (Türkçe sayı, % solda) ---------- */
const AY = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
const AY_UZUN = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const num = (v, d = 2) => (v == null || isNaN(v)) ? '-' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 2) => (v == null || isNaN(v)) ? '-' : (v < 0 ? '-%' : '%') + num(Math.abs(v), d);
const sPct = (v, d = 2) => (v == null || isNaN(v)) ? '-' : (v > 0 ? '+%' : v < 0 ? '-%' : '%') + num(Math.abs(v), d);
const sNum = (v, d = 0) => (v == null || isNaN(v)) ? '-' : (v > 0 ? '+' : v < 0 ? '-' : '') + num(Math.abs(v), d);
const cls = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';
function tarihTR(s) {
  if (!s) return '-';
  const p = String(s).slice(0, 10).split('-');
  if (p.length === 3) return `${+p[2]} ${AY[+p[1] - 1]} ${p[0]}`;
  if (p.length === 2) return `${AY_UZUN[+p[1] - 1]} ${p[0]}`;
  return p[0];
}
const ayEt = t => { const p = t.split('-'); return `${AY[+p[1] - 1]} ${p[0].slice(2)}`; };
const son = a => (a && a.length) ? a[a.length - 1] : null;
const $ = id => document.getElementById(id);

/* ---------- Görünüm geçişi: aynı sekme (adres çubuğundaki #) korunur ---------- */
const NORMAL_TEMA = document.documentElement.classList.contains('tema-normal');
function gorunumBaglantisi() {
  const a = $('viewSwitch'); if (!a) return;
  a.textContent = NORMAL_TEMA ? 'Terminal Görünümü' : 'Normal Görünüm';
  a.href = (NORMAL_TEMA ? '/terminal' : '/') + (location.hash || '');
}
gorunumBaglantisi();
window.addEventListener('hashchange', gorunumBaglantisi);

/* ---------- Saat ---------- */
function updateClock() { $('liveClock').textContent = new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' }); }
setInterval(updateClock, 1000); updateClock();

/* ---------- Telefonda menü düğmesi: masalar tek düğmenin altında açılır (Baris, 2026-12-29) ---------- */
function menuAc(ac) { $('deskTabs').classList.toggle('acik', ac); $('menuDugme').setAttribute('aria-expanded', ac ? 'true' : 'false'); }
$('menuDugme').addEventListener('click', () => menuAc(!$('deskTabs').classList.contains('acik')));
document.addEventListener('click', e => { if (!e.target.closest('.topbar')) menuAc(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('deskTabs').classList.contains('acik')) { menuAc(false); $('menuDugme').focus(); } });

/* ---------- Masa geçişleri (adres çubuğunda #fx gibi hatırlanır) ---------- */
function masaAc(desk) {
  if (!$('desk-' + desk)) desk = 'alm';
  document.querySelectorAll('.desk-tab').forEach(b => { b.classList.toggle('active', b.dataset.desk === desk); b.setAttribute('aria-pressed', b.dataset.desk === desk ? 'true' : 'false'); });
  document.querySelectorAll('.workspace').forEach(w => w.classList.toggle('active', w.id === 'desk-' + desk));
  $('menuMasa').textContent = document.querySelector(`.desk-tab[data-desk="${desk}"]`).textContent; menuAc(false);
  document.documentElement.dataset.masa = desk;   // üst gösterge kutuları ve sayfa başlığı yalnız 1. masada (alm)
  masaYukle(desk); masaBildirim();   // ilk açılışta masanın kodu, kartları ve verisi istenir (dosyanın sonunda)
}
document.querySelectorAll('.desk-tab').forEach(btn => btn.addEventListener('click', () => { masaAc(btn.dataset.desk); if (istenenMasa() !== btn.dataset.desk) history.pushState(null, '', '#' + btn.dataset.desk); gorunumBaglantisi(); masaBasinaKaydir(btn.dataset.desk); }));
// Masa değişince sayfa yeni masanın ilk paneline kayar (2026-12-20). Sayfanın üstündeyken (ilk panel zaten görünürken) kaydırılmaz.
function masaBasinaKaydir(desk) {
  const ws = $('desk-' + desk); if (!ws) return;
  const ust = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  const y = ws.getBoundingClientRect().top + window.scrollY - ust - 4;
  if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
}
// Aynı masadaki grafik düğmeleri (dönem, ölçek, seri seçimi): grafik yeniden çizilirken düğme ekranda yerinde kalır.
document.addEventListener('click', e => {
  const btn = e.target.closest('.workspace button'); if (!btn) return;
  const once = btn.getBoundingClientRect().top;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!btn.isConnected || !btn.offsetParent) return;
    const fark = btn.getBoundingClientRect().top - once;
    if (Math.abs(fark) > 1) window.scrollBy(0, fark);
    try { grafikEtiketleri(); } catch (err) {}
  }));
}, true);
// Seçili düğme: aria-pressed (seçici düğmeler 'active', 'on' veya 'aktif' sınıfıyla işaretlenir)
const SECICI_DUGME = '.workspace .secici button, .workspace .mini-btn';
function ariaBasili(b) { b.setAttribute('aria-pressed', /\b(active|on|aktif)\b/.test(b.className) ? 'true' : 'false'); }
function ariaBasiliHepsi() { document.querySelectorAll(SECICI_DUGME).forEach(ariaBasili); }
new MutationObserver(ms => ms.forEach(m => { if (m.target.matches && m.target.matches(SECICI_DUGME)) ariaBasili(m.target); }))
  .observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
// Doğrudan bağlantı: /#odemeler, /?masa=odemeler (eş adlar: #bop, #odemeler-dengesi). Geri/ileri ve bfcache dönüşünde sekme korunur.
const MASA_ES = { bop: 'odemeler', 'odemeler-dengesi': 'odemeler', 'ulke-bilancosu': 'odemeler', 'finansal-kosullar': 'likidite', fke: 'likidite' };
function istenenMasa() {
  const h = decodeURIComponent((location.hash || '').slice(1)) || new URLSearchParams(location.search).get('masa') || 'alm';
  return MASA_ES[h] || h;
}
window.addEventListener('hashchange', () => masaAc(istenenMasa()));
window.addEventListener('popstate', () => { masaAc(istenenMasa()); gorunumBaglantisi(); });
window.addEventListener('pageshow', e => { if (e.persisted) masaAc(istenenMasa()); });

/* ---------- 10Y reel patika başlığı ---------- */
function reelPatikaAltBaslik() {
  const D = window.TERMINAL_DATA.realYieldPath;
  let i = D.cpi.length - 1; while (i >= 0 && D.cpi[i] == null) i--;
  const r = i >= 0 ? D.bond10y[i] - D.cpi[i] : null;
  $('almRightSub').textContent = `2022'den bugüne aylık gözlem · Son reel 10Y getiri: ${sNum(r, 2)} puan (${D.labels[i] || '-'})`;
}

/* ---------- Grafik varsayılanları ---------- */
Chart.defaults.color = '#A9B3C7';
Chart.defaults.borderColor = 'rgba(28, 49, 96, 0.75)';
Chart.defaults.font.family = "Arial, 'Helvetica Neue', Helvetica, sans-serif";
Chart.defaults.font.size = 10;
Chart.defaults.animation = false;
Chart.defaults.devicePixelRatio = Math.max(2, window.devicePixelRatio || 1);
Chart.defaults.plugins.legend.labels.boxWidth = 10;
// Bilgi kutucukları (tooltip) tüm grafiklerde aynı: koyu gri zemin, beyaz yazı (klasik sayfalardan gelenler dahil)
const IPUCU = { backgroundColor: 'rgba(43,48,59,0.97)', titleColor: '#FEFEFE', bodyColor: '#FEFEFE', footerColor: '#FEFEFE', borderColor: '#5A6275', borderWidth: 1, padding: 9, cornerRadius: 4,
  titleFont: { weight: 'bold', size: 11 }, bodyFont: { size: 11 }, boxPadding: 4, multiKeyBackground: 'rgba(43,48,59,0.97)' };
Object.assign(Chart.defaults.plugins.tooltip, IPUCU);
Chart.register({ id: 'koyuIpucu', beforeUpdate(chart) {
  const t = chart.options?.plugins?.tooltip; if (!t || t.external) return;
  for (const [k, v] of Object.entries(IPUCU)) { try { t[k] = v; } catch (e) {} }
  if (t.callbacks && t.callbacks.labelTextColor) t.callbacks.labelTextColor = () => '#FEFEFE';
} });
// Verisi olmayan seriler göstergede listelenmez
Chart.defaults.plugins.legend.labels.filter = (item, data) => (data.datasets[item.datasetIndex]?.data || []).some(v => v != null && (typeof v !== 'object' || v.y != null));
const C = { gold: '#C9A84C', gold2: '#E3CB82', cyan: '#7FA7D9', green: '#4CAF82', red: '#D9605A', grey: '#7A86A0', violet: '#9C8FD9' };
const yuzdeEksen = (d = 0) => ({ ticks: { callback: v => pct(v, d) } });
const CH = {};
function ciz(id, cfg) { if (CH[id]) CH[id].destroy(); CH[id] = new Chart($(id), cfg); return CH[id]; }

/* ---------- Panel damgası (son güncelleme tarihi) ---------- */
function damgalar() {
  const goster = window.TERMINAL_DATA.ayarlar.temsiliPanelleriGoster;
  document.querySelectorAll('[data-stamp]').forEach(el => {
    const d = DURUM[el.dataset.stamp]; if (!d) return;
    if (panelBekliyor(el.dataset.stamp)) { el.textContent = 'Veri yükleniyor'; return; }
    const tag = d.tip === 'kaynak' ? '<span class="tag kaynak">KAYNAKLI</span>' : d.tip === 'temsili' ? '<span class="tag temsili">VARSAYILAN VERİ</span>' : '';
    const etiket = d.tip === 'temsili' ? 'Varsayılan değer tarihi' : d.tip === 'nitel' ? 'Değerlendirme' : 'Son gözlem';
    el.innerHTML = `${tag}${etiket}: <b>${tarihTR(d.tarih)}</b> · ${d.kaynak}`;
  });
  // Kaynaklı verisi olmayan paneller ayara göre gizlenir
  ['surprise', 'ppf', 'implied', 'pmi', 'eurobond', 'carry', 'hunger', 'misery', 'twin', 'ipgdp', 'zimni', 'pmiSektor', 'pmiIsi'].forEach(p => {
    const el = document.querySelector(`[data-panel="${p}"]`);
    if (el) el.hidden = !panelBekliyor(p === 'pmiIsi' ? 'pmiSektor' : p) && (!goster || p === 'zimni' || p === 'pmiSektor' || p === 'pmiIsi') && (DURUM[p === 'pmiIsi' ? 'pmiSektor' : p] || {}).tip === 'temsili';
  });
  document.querySelectorAll('[data-kpi]').forEach(el => { el.textContent = KPI[el.dataset.kpi] || ''; });
  // Gizlenen panelin yanındaki panel satırı doldurur. Masa sekmeleri hiçbir durumda gizlenmez (2026-12-25)
  const gorunur = p => { const el = document.querySelector(`[data-panel="${p}"]`); return el && !el.hidden; };
  const genislik = (p, col) => { const el = document.querySelector(`[data-panel="${p}"]`); if (el) el.className = el.className.replace(/col-\d+/, 'col-' + col); };
  genislik('carry', gorunur('ppf') ? 6 : 12);
  const satir3 = ['twin', 'ipgdp', 'pmi'].filter(gorunur); satir3.forEach(p => genislik(p, 12 / satir3.length));
  // ALM Vade Uyumsuzluğu ve NIM Stres Testi kaldırıldı (Baris, 2026-12-20): sürpriz ve sinyal akışı yan yana
  if (gorunur('surprise')) { genislik('surprise', 6); genislik('signals', 6); } else genislik('signals', 12);
  // Yükleme sırasında yedek tarihler yerine durum; veri alınamadıysa yedek değerli kartlar soluk gösterilir
  document.querySelectorAll('[data-kpi]').forEach(el => {
    const kart = el.closest('.kpi-card'), bek = bekliyor(KPI_KAYNAK[el.dataset.kpi]);
    if (bek) el.textContent = 'Veri yükleniyor';
    kart?.classList.toggle('bekliyor', bek);
    kart?.classList.toggle('kpi-varsayilan', !bek && /^Varsayılan/.test(KPI[el.dataset.kpi] || ''));
  });
  document.querySelectorAll('.panel[data-panel]').forEach(el => el.classList.toggle('bekliyor', panelBekliyor(PANEL_ES[el.dataset.panel] || el.dataset.panel)));
  try { grafikEtiketleri(); } catch (e) {}
  ariaBasiliHepsi();
  try { window.tazelikCiz?.(window.TAZELIK); } catch (e) { console.warn('[tazelik]', e); }
}

/* ---------- Erişilebilirlik: her grafiğe başlık ve son değer özeti (2026-12-20) ---------- */
function grafikEtiketleri() {
  GRAFIKLER().forEach(c => {
    const cv = c.canvas;
    const kap = cv.closest('.panel, .card');
    const bas = kap?.querySelector('.panel-title, .card-title, h2, h3')?.textContent.trim() || 'Grafik';
    const alt = kap?.querySelector('.panel-subtitle, .card-sub')?.textContent.trim() || '';
    const etiketler = c.data?.labels || [];
    const seriler = (c.data?.datasets || []).filter((d, i) => c.isDatasetVisible(i) && d.label).slice(0, 6).map(d => {
      const v = d.data || []; let i = v.length - 1;
      const deger = x => (x && typeof x === 'object') ? x.y : x;
      while (i >= 0 && (deger(v[i]) == null || isNaN(deger(v[i])))) i--;
      if (i < 0) return null;
      const x = (v[i] && typeof v[i] === 'object' && v[i].x != null) ? v[i].x : etiketler[i];
      const xm = typeof x === 'number' ? num(x, 2) : x;
      return `${d.label}: son değer ${num(deger(v[i]), 2)}${xm != null && xm !== '' ? ' (' + xm + ')' : ''}`;
    }).filter(Boolean);
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', [bas, alt, seriler.length ? 'Seriler: ' + seriler.join('; ') : ''].map(t => t.replace(/[.\s]+$/, '')).filter(Boolean).join('. ') + '.');
  });
}

/* =========================================================
   ÇİZİM
   ========================================================= */
function kpiCiz() {
  const M = window.TERMINAL_DATA.meta;
  const yaz = (id, metin, sinif) => { const el = $(id); el.textContent = metin; if (sinif !== undefined) el.className = sinif; };
  const renk = (id, iyi) => { $(id).classList.toggle('alert-green', iyi); $(id).classList.toggle('alert-red', !iyi); };
  yaz('kpiPolicy', pct(M.policyRate));
  yaz('kpiPolicySub1', `${tarihTR(M.policyDecisionDate).replace(/ \d{4}$/, '')} PPK: ${M.policyDecision ? M.policyDecision[0].toLocaleUpperCase('tr-TR') + M.policyDecision.slice(1) : '-'}`);
  yaz('kpiPolicySub2', `AOFM ${pct(M.aofm)}`);
  const tf = M.tlref != null ? M.tlref - M.policyRate : null;
  yaz('kpiTlref', M.tlref != null ? pct(M.tlref) : '-');
  yaz('kpiTlrefSub1', tf != null ? `Pol. farkı ${sNum(tf, 2)}p` : 'Veri bekleniyor');
  yaz('kpiTlrefSub2', M.aofm != null && M.tlref != null ? `AOFM farkı ${sNum(M.tlref - M.aofm, 2)}p` : '');
  const exAnte = SORU.reelOran(M.policyRate, M.cpiExp12M);
  yaz('kpiRealExAnte', pct(exAnte), 'kpi-value mono ' + cls(exAnte));
  renk('kpiCardExAnte', exAnte >= 0);
  yaz('kpiRealExAnteSub1', `12A Bekl.: ${pct(M.cpiExp12M)}, fark ${sNum(M.policyRate - M.cpiExp12M, 2)}p`);
  yaz('kpiRealExAnteSub2', `Ex post: ${pct(SORU.reelOran(M.policyRate, M.cpiYoY))}`);
  yaz('kpiCds', num(M.cds5y, 1) + ' bps');
  const dc = M.cds5yPrevWeek != null ? M.cds5y - M.cds5yPrevWeek : null;
  yaz('kpiCdsSub1', `1H önce: ${num(M.cds5yPrevWeek, 2)}`);
  yaz('kpiCdsSub2', `${sNum(dc, 2)} bps (1H)`, cls(-dc));
  const vd = M.vix != null && M.vixPrev != null ? M.vix - M.vixPrev : null;
  yaz('kpiVix', num(M.vix, 2));
  yaz('kpiVixSub1', `Önceki: ${num(M.vixPrev, 2)}`);
  yaz('kpiVixSub2', vd != null ? `${sNum(vd, 2)} puan` : '', cls(-vd));
  renk('kpiCardVix', !(M.vix >= 20));
  yaz('kpiUsdTl', num(M.usdTl, 4));
  yaz('kpiUsdTlSub1', sPct(M.usdTlChg), '');
  yaz('kpiUsdTlSub2', `EUR/TL: ${num(M.eurTl, 4)}`);
  yaz('kpiEurUsd', num(M.eurUsd, 4));
  yaz('kpiEurUsdSub1', sPct(M.eurUsdChg), '');
  yaz('kpiEurUsdSub2', `DXY: ${num(M.dxy, 2)}`);
  if (!bekliyor('site')) { $('lastUpdateText').textContent = M.lastUpdated; $('lastUpdateText').title = M.lastUpdatedTitle || ''; }
}

function eurobondCiz() {
  const D = window.TERMINAL_DATA;
  const ust = D.ustCurve;
  // ABD Hazine eğrisi: doğal kübik spline ile aynı vadeye ara değer (I-spread; Baris kararı 2026-12-15)
  const spline = P => {
    const n = P.length; if (n < 3) return null;
    const x = P.map(p => p.x), y = P.map(p => p.y), h = x.slice(1).map((v, i) => v - x[i]);
    const a = new Array(n).fill(0), b = new Array(n).fill(1), c = new Array(n).fill(0), d = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) { a[i] = h[i - 1]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i]; d[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]); }
    for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m * c[i - 1]; d[i] -= m * d[i - 1]; }
    const M2 = new Array(n).fill(0); for (let i = n - 2; i > 0; i--) M2[i] = (d[i] - c[i] * M2[i + 1]) / b[i];
    return t => {
      if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1];
      let i = 0; while (t > x[i + 1]) i++;
      const A = (x[i + 1] - t) / h[i], B = (t - x[i]) / h[i];
      return A * y[i] + B * y[i + 1] + ((A ** 3 - A) * M2[i] + (B ** 3 - B) * M2[i + 1]) * h[i] * h[i] / 6;
    };
  };
  const ustF = ust && ust.length ? spline(ust) : null;
  const ustAt = x => ustF ? ustF(x) : null;
  const ustEgri = ustF ? Array.from({ length: 121 }, (_, i) => { const t = ust[0].x + (son(ust).x - ust[0].x) * i / 120; return { x: +t.toFixed(3), y: +ustF(t).toFixed(4) }; }) : null;
  const pts = D.eurobondCurve.map(p => ({ x: p.x, y: p.y, bondLabel: p.label, ust: ust ? ustAt(p.x) : p.ust }));
  const ys = pts.map(p => p.y).concat(ust ? ust.map(p => p.y) : pts.map(p => p.ust)).filter(v => v != null);
  const ds = [
    { label: `TR USD Eurobond (${tarihTR(D.eurobondDate)})`, data: pts, borderColor: C.gold, backgroundColor: C.gold, borderWidth: 2, pointRadius: 3.2, showLine: true, tension: 0.15 },
    { label: '1 Ay Önceki Eğri', data: D.eurobondPrevCurve || [], borderColor: C.grey, borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, showLine: true, hidden: !$('togglePrevCurve').classList.contains('active') },
    { label: 'ABD Hazine Eğrisi (UST, spline)', data: ustEgri || pts.map(p => ({ x: p.x, y: p.ust })), borderColor: C.cyan, backgroundColor: C.cyan, borderWidth: 1.8, pointRadius: 0, pointHoverRadius: 0, showLine: true, hidden: !$('toggleUstCurve').classList.contains('active') }
  ];
  $('togglePrevCurve').hidden = !(D.eurobondPrevCurve && D.eurobondPrevCurve.length);
  $('toggleUstCurve').hidden = !(ust && ust.length) && pts.every(p => p.ust == null);
  ciz('eurobondChart', {
    type: 'scatter', data: { datasets: ds },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { tooltip: { callbacks: { label: ctx => {
        const r = ctx.raw;
        if (r.bondLabel) { const sp = r.ust != null ? Math.round((r.y - r.ust) * 100) : null; return `${r.bondLabel}: ${pct(r.y)}${sp != null ? ` (aynı vadede UST farkı, spline: ${sNum(sp)} bps)` : ''}`; }
        return `${ctx.dataset.label}: ${pct(r.y)}`; } }, filter: c => !!c.raw.bondLabel || c.datasetIndex === 1 } },
      scales: { x: { title: { display: true, text: 'Vadeye Kalan Süre (Yıl)' }, min: 0, max: Math.max(22, Math.ceil(Math.max(...pts.map(p => p.x)) + 1)) },
        y: { title: { display: true, text: 'Getiri' }, min: Math.floor(Math.min(...ys) - 0.4), max: Math.ceil(Math.max(...ys) + 0.4), ...yuzdeEksen(1) } } }
  });
  $('ebTitle').textContent = `Türkiye USD Eurobond Getiri Eğrisi (${D.eurobondCurve.length} Hazine İhracı)`;
  // Vade şeridi: yaklaşık 2, 5, 10 yıl ve en uzun vade
  const yakin = h => pts.reduce((a, b) => Math.abs(b.x - h) < Math.abs(a.x - h) ? b : a);
  const kutu = (bas, p) => `<div class="tenor-box"><div class="t-head">${bas}</div><div class="t-val mono">${pct(p.y)}</div><div class="t-date">${p.vadeUzun || p.bondLabel}</div></div>`;
  const uz = pts.reduce((a, b) => b.x > a.x ? b : a);
  D.eurobondCurve.forEach((p, i) => pts[i].vadeUzun = p.vadeUzun);
  const M = D.meta;
  $('tenorStrip').innerHTML = kutu('Yaklaşık 2 Yıl', yakin(2)) + kutu('Yaklaşık 5 Yıl', yakin(5)) + kutu('Yaklaşık 10 Yıl', yakin(10)) + kutu('En Uzun Vade', uz) +
    `<div class="tenor-box cds"><div class="t-head">5 Yıllık CDS</div><div class="t-val mono neg">${num(M.cds5y, 1)} bps</div><div class="t-date">${tarihTR(M.cds5yDate)}</div></div>`;
}

function realPathCiz() {
  const D = window.TERMINAL_DATA.realYieldPath;
  ciz('realYieldPathChart', { type: 'line',
    data: { labels: D.labels, datasets: [
      { label: '10Y Tahvil Faizi', data: D.bond10y, borderColor: C.green, backgroundColor: 'rgba(76,175,130,0.12)', fill: true, tension: 0.25, pointRadius: 0, borderWidth: 2 },
      { label: 'Yıllık TÜFE', data: D.cpi, borderColor: C.red, borderDash: [4, 3], tension: 0.25, pointRadius: 0, borderWidth: 2 } ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${pct(c.parsed.y)}` } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: yuzdeEksen(0) } } });
  reelPatikaAltBaslik();
}

function surpriseCiz() {
  const D = window.TERMINAL_DATA.inflationSurprise;
  // Ana gösterge gerçekleşen eksi beklenen (puan). z, farkın kendi 36 aylık ortalamasına göre konumudur; işareti sürprizin yönünü vermez (2026-12-29)
  ciz('inflationSurpriseChart', { type: 'bar',
    data: { labels: D.labels, datasets: [{ label: 'Enflasyon sürprizi', data: D.fark, backgroundColor: D.fark.map(v => v > 0 ? C.red : C.cyan) }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
      label: c => `Fark: ${sNum(c.parsed.y, 2)} puan`,
      afterLabel: c => [`Gerçekleşen aylık TÜFE: ${pct(D.gercek[c.dataIndex])}`, `Anket beklentisi: ${pct(D.beklenti[c.dataIndex])}`, `Son 36 ayın ortalamasına göre z: ${num(D.zScore[c.dataIndex], 2)}`] } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 9 } }, y: { ticks: { callback: v => num(v, 1) } } } } });
  if (D.fark.length) { const i = D.fark.length - 1;
    $('surpriseSub').textContent = `Son ay (${D.labels[i]}): gerçekleşen ${pct(D.gercek[i])}, beklenti ${pct(D.beklenti[i])}, fark ${sNum(D.fark[i], 2)} puan. Artı: enflasyon beklentinin üzerinde.`; }
}

function sinyalCiz() {
  const D = window.TERMINAL_DATA, M = D.meta, out = [];
  const I = D.inflationSurprise;
  if (I.fark.length && DURUM.surprise.tip === 'kaynak') { const i = I.fark.length - 1, f = I.fark[i];
    out.push({ t: Math.abs(f) < 0.05 ? '' : f > 0 ? 'risk' : 'opp', m: `ENFLASYON SÜRPRİZİ · ${I.labels[i].toLocaleUpperCase('tr-TR')}`,
      x: `Aylık TÜFE (${pct(I.gercek[i])}) anket beklentisinin (${pct(I.beklenti[i])}) ${Math.abs(f) < 0.05 ? 'yakınında gerçekleşti' : f > 0 ? 'üzerinde gerçekleşti' : 'altında gerçekleşti'}; fark ${sNum(f, 2)} puan.` }); }
  const slope = Math.round((M.tr10y - M.tr2y) * 100);
  out.push({ t: slope < 0 ? 'risk' : 'opp', m: `EĞRİ EĞİMİ · ${sNum(slope)} BPS`,
    x: slope < 0 ? `10Y-2Y DİBS eğrisi ters: 2 yıllık getiri (${pct(M.tr2y)}) 10 yıllığın (${pct(M.tr10y)}) üzerinde. Kısa vadeli fonlama maliyeti uzun vadeli getiriyi aşıyor.`
                 : `10Y-2Y DİBS eğrisi pozitif eğimli: 10 yıllık getiri (${pct(M.tr10y)}) 2 yıllığın (${pct(M.tr2y)}) üzerinde.` });
  const exAnte = SORU.reelOran(M.policyRate, M.cpiExp12M);
  out.push({ t: exAnte > 0 ? 'opp' : 'risk', m: `EX-ANTE REEL FAİZ · ${pct(exAnte)}`,
    x: `Politika faizi 12 ay sonrası enflasyon beklentisinin (${pct(M.cpiExp12M)}) ${exAnte > 0 ? 'üzerinde' : 'altında'}; reel faiz tamponu ${exAnte > 0 ? 'pozitif' : 'negatif'}.` });
  if (M.cds5yPrevWeek != null) {
    const dc = M.cds5y - M.cds5yPrevWeek;
    out.push({ t: dc > 0 ? 'risk' : '', m: `EUROBOND ve CDS · ${num(M.cds5y, 1)} BPS`,
      x: `5Y CDS bir haftada ${num(Math.abs(dc), 2)} bps ${dc > 0 ? 'yükseldi; risk primi tarafında baskı arttı' : 'geriledi; risk primi tarafında rahatlama sürdü'}.` });
  }
  const mBek = bekliyor('market'), aBek = bekliyor('abd');   // henüz gelmeyen kaynağın yedek değeri yazılmaz
  if (!mBek && M.brentChg != null && Math.abs(M.brentChg) >= 2) out.push({ t: M.brentChg > 0 ? 'risk' : 'opp', m: `BRENT · ${sPct(M.brentChg)}`,
    x: `Brent petrol günlük ${sPct(M.brentChg)} ${M.brentChg > 0 ? 'yükseldi; enerji ithalatı ve enflasyon tarafında maliyet baskısı artabilir' : 'geriledi; enerji maliyeti tarafında rahatlama sağlayabilir'}.` });
  const vd = M.vix != null && M.vixPrev != null ? M.vix - M.vixPrev : null;
  out.push({ t: '', m: `KÜRESEL · FED %${M.fedRange}`,
    x: `Fed hedef aralığı %${M.fedRange} (${tarihTR(M.fedDate)}, ${M.fedDecision}).` + (!aBek && M.usSlope != null ? ` ABD 10Y-2Y eğimi ${sNum(M.usSlope)} bps.` : '') +
       (!mBek && M.vix != null ? ` VIX ${num(M.vix, 2)}${vd != null ? ` (${sNum(vd, 2)} puan)` : ''}.` : '') });
  $('signalList').innerHTML = out.map(s => `<div class="signal-item ${s.t}"><div class="signal-meta">${s.m}</div>${s.x}</div>`).join('');
}

document.getElementById('togglePrevCurve').addEventListener('click', function () { this.classList.toggle('active'); eurobondCiz(); });
document.getElementById('toggleUstCurve').addEventListener('click', function () { this.classList.toggle('active'); eurobondCiz(); });

/* =========================================================
   CANLI BESLEME: mevcut site verisini TERMINAL_DATA şemasına yazar.
   Her blok ayrı try içinde: bir kaynak bozuksa yalnız o panel yedek değerde kalır.
   ========================================================= */
// Açlık sınırı ve net asgari ücret: kaynak/turkiye.html "Gelirler ve Açlık Sınırı" ile aynı kaynaklı seri (Türk-İş, Ocak ve Temmuz).
// Yeni dönem açıklandığında kaynak/turkiye.html ile birlikte buraya da eklenir.
function besle(src) {
  const D = window.TERMINAL_DATA, M = D.meta;
  const S = src.site?.turkiye, ok = (ad, f) => { try { f(); } catch (e) { console.warn('[terminal besleme]', ad, e); } };
  const kay = (p, tarih, kaynak) => { DURUM[p] = { tip: 'kaynak', tarih, kaynak }; };

  if (S) {
    ok('politika', () => { const p = S.politika_faizi; if (p?.deger != null) { M.policyRate = p.deger; M.policyDecision = p.karar; M.policyDecisionDate = p.karar_tarihi; M.nextMeeting = p.sonraki_toplanti;
      KPI.policy = `Karar: ${tarihTR(p.karar_tarihi)} · Sonraki PPK: ${tarihTR(p.sonraki_toplanti)}`; } });
    ok('aofm', () => { const a = son(S.aofm?.seri); if (a) { M.aofm = a.v; M.aofmDate = a.t; } });
    ok('tufe', () => { const t = S.tufe_yillik; if (t?.deger != null) { M.cpiYoY = t.deger; M.cpiDate = t.tarih; M.cpiPeriod = `${t.donem} ${String(t.tarih).slice(0, 4)}`;
      KPI.cpi = `TÜİK, açıklama ${tarihTR(t.tarih)}`; } });
    ok('beklenti', () => { const b = S.tufe_beklenti_12ay; if (b?.deger != null) { M.cpiExp12M = b.deger; M.cpiExpDate = String(b.tarih).slice(0, 7); KPI.exp = `TCMB PKA, ${tarihTR(M.cpiExpDate)} anketi`; } });
    ok('tahvil', () => { if (S.tr_2y?.deger != null) { M.tr2y = S.tr_2y.deger; M.tr2yDate = S.tr_2y.tarih; } if (S.tr_10y?.deger != null) { M.tr10y = S.tr_10y.deger; M.tr10yDate = S.tr_10y.tarih; }
      KPI.slope = `2Y: ${tarihTR(M.tr2yDate)} · 10Y: ${tarihTR(M.tr10yDate)}`; });
    ok('cds', () => { const c = S.cds_5y; if (c?.deger != null) { M.cds5y = c.deger; M.cds5yDate = c.tarih; M.cds5yPrevWeek = c.hafta_once_deger ?? (c.degisim_1_hafta != null ? c.deger - c.degisim_1_hafta : null);
      KPI.cds = `Son gözlem: ${tarihTR(c.tarih)}`; } });
    ok('eurobond', () => { const e = S.eurobond; if (e?.tahviller?.length) {
      const t0 = Date.parse(e.tarih + 'T00:00:00Z');
      D.eurobondCurve = e.tahviller.filter(b => b.getiri != null && b.vade).map(b => {
        const x = (Date.parse(b.vade + 'T00:00:00Z') - t0) / (365.25 * 86400000);
        return { x: +x.toFixed(2), y: b.getiri, ust: null, label: `${ayEt(b.vade.slice(0, 7))} · kupon %${num(b.kupon, 3)}`, vadeUzun: tarihTR(b.vade) };
      }).filter(b => b.x > 0).sort((a, b) => a.x - b.x);
      D.eurobondDate = e.tarih; if (e.onceki_ay?.length) D.eurobondPrevCurve = e.onceki_ay;
      kay('eurobond', e.tarih, 'Hazine USD Eurobond kotasyonları (günlük bülten); UST: FRED'); } });
    ok('reelPatika', () => { const s = (S.tahvil10_tufe?.seri || []).filter(o => o.t >= '2022-01'); if (s.length > 6) {
      D.realYieldPath = { labels: s.map(o => ayEt(o.t)), bond10y: s.map(o => o.tahvil), cpi: s.map(o => o.tufe) };
      let i = s.length - 1; while (i > 0 && s[i].tufe == null) i--;
      // Damga, alt başlıktaki reel getiriyle aynı ayı gösterir (iki serinin de bulunduğu son ay); tahvilin daha yeni ayı ayrıca yazılır
      const st = s[s.length - 1].t, ek = st !== s[i].t ? ` (tahvilde ${tarihTR(st)} son değeri de çizildi)` : '';
      kay('realPath', s[i].t, 'Tahvil: doviz.com (ay sonu) · TÜFE: TÜİK (TCMB EVDS)' + ek); } });
  }

  ok('ppf', () => { const P = src.site?.turkiye?.terminal?.ppf?.fonlar?.length ? src.site.turkiye.terminal.ppf : src.ppf; if (!P?.fonlar?.length) return;
    D.ppfBanks = { labels: P.fonlar.map(f => `${f.banka} (${f.kod})`), usdReturn52W: P.fonlar.map(f => f.usd_52h), tlReturn52W: P.fonlar.map(f => f.tl_52h), sepet: P.sepet?.seri || null };
    $('ppfSub').textContent = `${tarihTR(P.baslangic_52h)} ile ${tarihTR(P.son_tarih)} arası. Sepet ortalaması USD bazında ${pct(P.sepet.usd_52h, 1)}, TL bazında ${pct(P.sepet.tl_52h, 1)}; aynı dönemde USD/TL ${pct(P.usdtl_52h_degisim, 1)} değişti. Stopaj ve kur makası hariç, geçmiş getiridir.`;
    kay('ppf', P.son_tarih, 'TEFAS fon fiyatları; TCMB EVDS gösterge USD/TL; MacroLenz hesabı'); });
  ok('zimni', () => { const Z = src.site?.turkiye?.terminal?.zimni; if (!Z?.noktalar?.length) return;
    D.zimni = Z; kay('zimni', Z.olusturma_zamani.slice(0, 10), 'VİOP USD/TL vadeli kontratları (Borsa İstanbul), SOFR (FRED); MacroLenz hesabı'); });
  ok('pmiSektor', () => { const P = src.pmi; if (!P?.sektorler?.length) return;
    D.pmiSektor = P; kay('pmiSektor', son(P.donemler), 'İstanbul Sanayi Odası Türkiye Sektörel PMI (S&P Global PMI, İSO)'); });
  ok('carry', () => { const c = src.carry; const s = c?.senaryolar?.[1] || c?.senaryolar?.[0]; if (!s) return;
    const nis = Object.keys(s.K).find(k => k.startsWith('Nisan')) || Object.keys(s.K)[0];
    const kes = s.tarih.indexOf(s.kesit), sec = s.tarih.indexOf(s.ozet[nis].secim_tarihi);
    const bitis = sec > 0 ? sec + 1 : s.tarih.length;
    D.carryData = { labels: s.tarih.slice(0, bitis).map(t => tarihTR(t)), cumulativeUsdCarryPct: s.R.slice(0, bitis).map(v => +(v * 100).toFixed(2)),
      remainingBufferPct: s.K[nis].slice(0, bitis).map(v => v == null ? null : +(v * 100).toFixed(2)), kesitIndex: kes, secimEtiketi: nis.replace(/ \(.*\)/, ''),
      secimler: Object.entries(s.ozet).map(([ad, o]) => ({ i: s.tarih.indexOf(o.secim_tarihi), ad: ad.replace(/ \((.*)\)/, ', $1') })).filter(x => x.i >= 0 && x.i < bitis) };
    $('carrySub').textContent = `Eylül 2023'ten bu yana birikmiş getiri ${pct(s.R[kes] * 100, 1)} (${tarihTR(s.kesit)}). Seçime kalan getiri: Nisan 2028 ${pct(s.ozet[nis].K_bugun * 100, 1)}. Kesikli bölüm senaryo varsayımıdır.`;
    // Aracı ve vergiyi açıkça yazar: sonuç seçilen araca göre değişir (2026-12-29)
    const kr = c.karsilastirma;
    if (kr) $('carryNot').textContent = `Araç: politika faizinden TL repo (haftalık ihaleye ara verilen dönemlerde AOFM), yeniden yatırım haftalık. Stopaj yalnız TL faizden ${pct(c.stopaj * 100, 0)}. Aynı faizle vergi öncesi getiri ${pct(kr.vergi_oncesi * 100, 1)}, TL mevduat stopajıyla ${pct(kr.mevduat_stopaji * 100, 1)}.`;
    kay('carry', s.kesit, 'TCMB EVDS (USD/TL, AOFM), politika faizi kararları; MacroLenz hesabı'); });

  ok('makro', () => { const m = src.makro; if (!m) return;
    if (m.barro?.length) { D.miseryIndex = { labels: m.barro.map(o => o.c.replace('-Ç', ' Ç')), indexVal: m.barro.map(o => o.bmi), redk: m.barro.map(o => o.redk ?? null) };
      kay('misery', son(m.barro).c.replace('-Ç', ' Ç'), 'TÜİK, TCMB (MacroLenz hesabı, data/makro_seriler.json)'); }
    if (m.ikiz?.length) { const s = m.ikiz.filter(o => +o.d.slice(0, 2) >= 10 && o.d6);
      const et = d => `20${d.slice(0, 2)} ${d.slice(3) === '1' ? '1Y' : '2Y'}`;
      D.twinDeficit = { labels: s.map(o => et(o.d)), cari: s.map(o => o.d6.cari), butce: s.map(o => o.d6.butce), pctGdp: s.map(o => +(o.d6.cari + o.d6.butce).toFixed(2)) };
      kay('twin', et(son(s).d), 'TCMB ödemeler dengesi, Hazine ve Maliye Bakanlığı bütçe, TÜİK GSYH'); }
    if (m.sanayi) { const yil = Object.keys(m.sanayi).sort(); const b = m.sanayi['2011']?.ort;
      // Kişi başı USD GSYH: TÜİK (data/tuik.json, 2026-12-17); yoksa önceki varsayılan dizi
      const kb = {}; (src.tuik?.kisi_basi?.yillik || []).forEach(x => kb[x.y] = x.usd); const kb11 = kb[2011];
      if (b) { const g = D.ipVsGdp, eski = {}; g.labels.forEach((l, i) => eski[l] = g.usdGdpCapitaIndex[i]);
        D.ipVsGdp = { labels: yil.map(y => m.sanayi[y].ay < 12 ? `${y} (${m.sanayi[y].ay} ay)` : y), ipIndex: yil.map(y => +(m.sanayi[y].ort / b * 100).toFixed(1)),
          usdGdpCapitaIndex: kb11 ? yil.map(y => kb[y] != null ? +(kb[y] / kb11 * 100).toFixed(1) : null) : yil.map(y => eski[y] ?? null), gdpKaynakli: !!kb11 };
        kay('ipgdp', `${son(yil)}-${String(m.sanayi[son(yil)].ay).padStart(2, '0')}`, 'Sanayi üretimi: TÜİK (TCMB EVDS) · Kişi başı GSYH: ' + (kb11 ? `TÜİK, cari fiyatlarla ABD doları (son veri ${src.tuik.kisi_basi.son_yil})` : 'varsayılan (TÜİK verisi bekleniyor)')); } }
  });

  ok('gelir', () => {
    const GELIR = src.gelir; if (!GELIR?.donem?.length) return;
    D.hungerWage = { labels: GELIR.donem.map(t => `${t.endsWith('01') ? 'Oca' : 'Tem'} ${t.slice(2, 4)}`), hungerTl: GELIR.aclik, minWageTl: GELIR.asgari, emekliTl: GELIR.emekli, memurTl: GELIR.memur };
    kay('hunger', son(GELIR.donem), 'Türk-İş açlık sınırı' + (GELIR.son_aclik ? ` (son açıklama ${tarihTR(GELIR.son_aclik.ay)}: ${GELIR.son_aclik.v.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL)` : '') + '; net asgari ücret; SGK en düşük emekli aylığı; Hazine ve Maliye Bakanlığı memur maaşı (Türkiye Detay sayfasıyla aynı seri)'); });

  ok('piyasa', () => { const it = src.market?.items; if (!it) return;
    const q = k => it[k]?.price != null ? it[k] : null;
    if (q('USDTL')) { M.usdTl = it.USDTL.price; M.usdTlChg = it.USDTL.changePct; }
    if (q('EURTL')) { M.eurTl = it.EURTL.price; M.eurTlChg = it.EURTL.changePct; }
    if (q('EURUSD')) { M.eurUsd = it.EURUSD.price; M.eurUsdChg = it.EURUSD.changePct; }
    if (q('DXY')) { M.dxy = it.DXY.price; M.dxyChg = it.DXY.changePct; }
    if (q('BRENT')) { M.brent = it.BRENT.price; M.brentChg = it.BRENT.changePct; }
    if (q('GOLD')) { M.gold = it.GOLD.price; M.goldChg = it.GOLD.changePct; }
    if (q('VIX')) { M.vix = it.VIX.price; M.vixPrev = it.VIX.prevClose; }
    const zt = k => it[k]?.time ? new Date(it[k].time).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    if (zt('USDTL')) KPI.fx = `${it.USDTL.source || 'Yahoo Finance'} · ${zt('USDTL')}`;
    if (zt('BRENT')) KPI.comm = `${it.BRENT.source || 'Yahoo Finance'} · ${zt('BRENT')}`;
    if (zt('VIX')) KPI.vix = `${it.VIX.source || 'Yahoo Finance'} · ${zt('VIX')}`;
    if (zt('EURUSD')) KPI.eurusd = `${it.EURUSD.source || 'Yahoo Finance'} · ${zt('EURUSD')}`;
    const t = Object.values(it).map(x => x.time).filter(Boolean).sort().pop();
    if (t) kay('fxTable', t.slice(0, 10), 'Yahoo Finance (kur, DXY, VIX) · FRED (ABD eğrisi) · Fed kararı');
  });

  ok('terminalEk', () => { const T = S?.terminal; if (!T) return;
    const m = T.mevduat_egrisi;
    if (m?.tl?.some(v => v != null)) {
      D.impliedYield = { tenors: m.vadeler, depositPct: m.tl, depositPrevPct: m.tl_once, usdPct: m.usd, farkPct: m.fark, tarih: m.tarih, tarihOnce: m.tarih_once };
      kay('implied', m.tarih, 'TCMB EVDS mevduat faizleri (TP.TRY.MT01-05, TP.USD.MT01-05), TLREF (TP.BISTTLREF.ORAN)');
    }
    if (T.tlref?.deger != null) { M.tlref = T.tlref.deger; M.tlrefDate = T.tlref.tarih; KPI.tlref = `Borsa İstanbul (TCMB EVDS), ${tarihTR(T.tlref.tarih)}`; }
    const e = T.enf_surpriz;
    if (e?.seri?.length) {
      D.inflationSurprise = { labels: e.seri.map(o => ayEt(o.t)), zScore: e.seri.map(o => o.z), gercek: e.seri.map(o => o.gercek), beklenti: e.seri.map(o => o.beklenti), fark: e.seri.map(o => o.fark) };
      kay('surprise', son(e.seri).t, 'TÜİK TÜFE, TCMB Piyasa Katılımcıları Anketi (cari ay beklentisi); MacroLenz hesabı');
    }
  });

  ok('fed', () => { const f = src.site?.merkez_bankalari?.Fed; if (f) { M.fedRange = f.metin; M.fedDecision = f.karar; M.fedDate = f.karar_tarihi; } });

  ok('abdEgri', () => { const u = src.abd; const e = u?.egriler?.find(x => x.anahtar === 'son'); if (!e) return;
    const yil = { '3 ay': 0.25, '6 ay': 0.5, '1 yıl': 1, '2 yıl': 2, '3 yıl': 3, '5 yıl': 5, '7 yıl': 7, '10 yıl': 10, '20 yıl': 20, '30 yıl': 30 };
    D.ustCurve = u.vadeler.map((v, i) => ({ x: yil[v], y: e.degerler[i] })).filter(p => p.x != null && p.y != null && p.x <= 22);
    const i2 = u.vadeler.indexOf('2 yıl'), i10 = u.vadeler.indexOf('10 yıl');
    if (e.degerler[i2] != null && e.degerler[i10] != null) { M.usSlope = Math.round((e.degerler[i10] - e.degerler[i2]) * 100); M.usSlopeDate = e.tarih; } });

  // Üst satır ve rozet
  // Son başarılı güncelleme = Türkiye verisinin (site.json) derlendiği an; her panelin gözlem tarihi panelde "Son gözlem" olarak ayrıca yazar.
  const zamTR = z => new Date(z).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/ (\d\d:\d\d)$/, ' · $1');
  const piy = Object.values(src.market?.items || {}).map(x => x.time).filter(Boolean).sort();
  M.lastUpdated = src.site?.olusturma_zamani ? 'Son güncelleme: ' + zamTR(src.site.olusturma_zamani) : 'Güncel veri alınamadı';
  M.lastUpdatedTitle = (src.site?.olusturma_zamani ? 'Türkiye verisinin son başarılı derlenme zamanı. ' : 'Site verisi alınamadı; paneller varsayılan değer gösteriyor. ')
    + (piy.length ? 'Kur ve emtia son fiyat zamanı: ' + zamTR(son(piy)) + '. ' : '') + 'Her panelin gözlem tarihi panelde ayrıca yazar.';
  const canli = !!src.market?.items?.USDTL?.price && VERI.durum(KAYNAK.market)?.durum !== 'kayit';
  $('liveBadge').className = 'live-badge' + (canli ? '' : ' gunluk');
  $('liveBadgeText').textContent = canli ? 'PİYASA CANLI' : (src.site ? 'GÜNLÜK VERİ' : 'VARSAYILAN VERİ');
  if (!canli && src.site && VERI.durum(KAYNAK.site)?.durum === 'kayit') $('liveBadgeText').textContent = 'KAYITLI VERİ';
  $('liveBadge').title = canli ? 'Kur ve emtia 5 dakikalık gecikmeli; Türkiye verisi her sabah güncellenir.' : 'Türkiye verisi her sabah güncellenir.';
  DURUM.signals = { tip: src.site ? 'kaynak' : 'temsili', tarih: src.site?.olusturma_zamani?.slice(0, 10) || VT, kaynak: 'Panellerdeki gerçekleşen veriden otomatik üretilir' };
}

/* =========================================================
   YÜKLEME DÜZENİ (2026-12-25)
   İlk açılışta yalnız açık masanın verisi, kodu ve kartları istenir; diğer masalar ilk tıklamada yüklenir ve bir daha yüklenmez.
   Her kaynak kendi başına gelir: gelen veri işlenir, yalnız ona bağlı paneller çizilir. Geciken kaynak menüyü ve diğer panelleri bekletmez.
   YENİ PANEL: çizim fonksiyonu masanın modülüne, satırı PANELLER listesine yazılır. YENİ KAYNAK: KAYNAK ve KAYNAK_AD listelerine.
   ========================================================= */
const KAYNAK = { site: '/data/site.json', market: '/api/market', abd: '/api/abd_egri', fred: '/api/fred', enfl: '/api/enflasyon', fed10y: '/api/fed10y',
  carry: '/data/carry.json', ppf: '/data/ppf.json', makro: '/data/makro_seriler.json', pmi: '/data/pmi.json', gelir: '/data/gelir.json', tuik: '/data/tuik.json',
  reelkur: '/data/reelkur_ticaret.json', navlun: '/data/navlun.json', rejim: '/data/fx_regime_signal.json', ton: '/data/tcmb_ton.json' };
const KAYNAK_AD = { site: 'Türkiye verileri', market: 'Kur ve piyasa fiyatları', abd: 'ABD Hazine eğrisi', fred: 'ABD ve Euro Bölgesi faizleri (FRED, ECB)', enfl: 'İngiltere ve Japonya enflasyonu',
  fed10y: 'Fed faizi ve ABD 10Y', carry: 'Carry getirisi', ppf: 'Para piyasası fonları', makro: 'Makro seriler', pmi: 'Sektörel PMI', gelir: 'Gelirler ve açlık sınırı', tuik: 'TÜİK serileri',
  reelkur: 'Reel kur ve dış ticaret', navlun: 'Navlun', rejim: 'Rejim sinyali', ton: 'TCMB ton puanları' };
// Masa: kaynak = istenen veriler, sayfa = kartları içeren kaynak sayfalar (assets/klasik.js), modul = masanın kendi kodu
const MASA = {
  alm: { kaynak: ['site', 'market', 'abd'], sayfa: ['ozet.html'] },
  faiz: { kaynak: ['site', 'fred', 'abd', 'enfl', 'fed10y'], sayfa: ['ana.html'] },
  fx: { kaynak: ['site', 'market', 'abd', 'carry'], sayfa: ['ana.html'], modul: ['/assets/masa-kur.js'] },
  macro: { kaynak: ['site', 'makro', 'pmi', 'gelir', 'tuik', 'reelkur', 'navlun'], sayfa: ['ana.html', 'turkiye.html'], modul: ['/assets/masa-makro.js'] },
  tcmb: { kaynak: ['site', 'ton'], sayfa: ['ana.html', 'turkiye.html'], modul: ['/assets/masa-tcmb.js'] },
  odemeler: { kaynak: ['site'], modul: ['/assets/masa-odemeler.js'], hazir: () => { const s = bopSnapshotOku(); if (s && bekliyor('site')) bopCiz(s.veri, { tip: 'onbellek', alinma: s.alinma }); } },
  likidite: { kaynak: ['makro'], modul: ['/assets/masa-likidite.js'] },
  corp: { kaynak: ['site'], sayfa: ['ana.html', 'kurumsal.html'] },
  zihnisinir: { kaynak: ['rejim'], modul: ['/assets/masa-zihnisinir.js'] },
  news: { kaynak: [], modul: ['/assets/haber.js'], hazir: () => window.haberAc() },
  metod: { kaynak: [], sayfa: ['ana.html'] }
};
// Panel: gerek = çizilmeden önce sonucu beklenen kaynaklar, ek = gelince panelin yeniden çizildiği kaynaklar
const PANELLER = [
  { masa: 'alm', p: 'kpi', gerek: [], ek: ['site', 'market'], ciz: () => kpiCiz() },
  { masa: 'alm', p: 'eurobond', gerek: ['site'], ek: ['abd'], ciz: () => eurobondCiz() },
  { masa: 'alm', p: 'realPath', gerek: ['site'], ciz: () => realPathCiz() },
  { masa: 'alm', p: 'surprise', gerek: ['site'], ciz: () => surpriseCiz() },
  { masa: 'alm', p: 'signals', gerek: ['site'], ek: ['market', 'abd'], ciz: () => sinyalCiz() },
  { masa: 'fx', p: 'carry', gerek: ['carry'], ciz: () => carryCiz() },
  { masa: 'fx', p: 'ppf', gerek: ['site'], ek: ['ppf'], ciz: () => ppfCiz() },
  { masa: 'fx', p: 'implied', gerek: ['site'], ciz: () => impliedCiz() },
  { masa: 'fx', p: 'fxTable', gerek: ['site', 'market'], ek: ['abd'], ciz: () => fxTabloCiz() },
  { masa: 'fx', p: 'zimni', gerek: ['site'], ciz: () => zimniCiz() },
  { masa: 'macro', p: 'hunger', gerek: ['gelir'], ciz: () => hungerCiz() },
  { masa: 'macro', p: 'misery', gerek: ['makro'], ciz: () => miseryCiz() },
  { masa: 'macro', p: 'twin', gerek: ['makro'], ciz: () => twinCiz() },
  { masa: 'macro', p: 'ipgdp', gerek: ['makro', 'tuik'], ciz: () => ipCiz() },
  { masa: 'macro', p: 'pmi', gerek: [], ciz: () => pmiCiz() },
  { masa: 'macro', p: 'pmiSektor', gerek: ['pmi'], ciz: () => pmiSektorCiz() },
  { masa: 'tcmb', p: 'tcmbTon', gerek: ['site', 'ton'], ciz: () => tonCiz(SRC.ton, SRC.site) },
  { masa: 'odemeler', p: 'bop', gerek: ['site'], ciz: () => bopYukle(SRC) },
  { masa: 'likidite', p: 'likidite', gerek: ['makro'], ciz: () => likiditeCiz(SRC.makro?.likidite) },
  { masa: 'zihnisinir', p: 'fxRejim', gerek: ['rejim'], ciz: () => zsYukle(SRC.rejim) }
];
const PANEL_ES = { almRight: 'realPath', pmiIsi: 'pmiSektor' };   // aynı veriyle dolan ikinci paneller
const KPI_KAYNAK = { policy: 'site', tlref: 'site', exp: 'site', cds: 'site', vix: 'market', fx: 'market', eurusd: 'market' };
const SRC = {}, SONUC = new Set();   // gelen veriler; sonucu belli olan (gelen veya alınamayan) kaynaklar
const MASA_DURUM = {};               // masa -> { hazir: modülü yüklendi, acilis: ilk açılış anı, hata }
function bekliyor(ad) { return !!ad && !SONUC.has(ad); }
function panelBekliyor(p) { const x = PANELLER.find(y => y.p === p); return !!x && x.gerek.some(bekliyor); }

// FRED yanıtı eksik gelebilir (api/fred.js); eksikse arka planda yeniden istenir
const TAM = { fred: f => !!(f?.data?.fed_prime?.seri?.length && f.data.euro_faiz?.seri?.length) };
const istenenKaynak = new Set();
function kaynakIste(ad) {
  if (istenenKaynak.has(ad)) return; istenenKaynak.add(ad);
  VERI.iste(KAYNAK[ad], k => {
    if (k.durum === 'bekliyor') { masaBildirim(); return; }
    if (k.veri !== undefined) SRC[ad] = k.veri;
    SONUC.add(ad); kaynakGeldi(ad);
  }, TAM[ad]);
}
function kaynakGeldi(ad) {
  try { besle(SRC); } catch (e) { console.warn('[terminal besleme]', e); }
  if (ad === 'site') {
    window.TAZELIK = SRC.site?.tazelik;   // kart altı son gözlem / sonraki güncelleme notları
    document.body.classList.remove('yukleniyor');
    if (!SRC.site?.turkiye?.terminal?.ppf?.fonlar?.length && MASA_DURUM.fx) kaynakIste('ppf');   // yedek PPF dosyası
  }
  // Üst satır (son güncelleme) her masada görünür
  if (!MASA_DURUM.alm) try { kpiCiz(); } catch (e) { console.warn('[terminal] kpi', e); }
  panelleriCiz(x => x.gerek.includes(ad) || x.ek?.includes(ad));
  window.klasikVeri?.(ad, SRC);
  damgalarSonra();
}
function panelleriCiz(sec) {
  for (const x of PANELLER) if (MASA_DURUM[x.masa]?.hazir && sec(x) && !x.gerek.some(bekliyor)) { try { x.ciz(); } catch (e) { console.warn('[terminal]', x.p, e); } }
}
let damgaSirada = 0;
function damgalarSonra() { if (!damgaSirada) damgaSirada = setTimeout(() => { damgaSirada = 0; damgalar(); masaBildirim(); }, 0); }

async function masaYukle(desk) {
  const m = MASA[desk]; if (!m || MASA_DURUM[desk]) return;
  const d = MASA_DURUM[desk] = { hazir: false, acilis: Date.now(), hata: false };
  m.kaynak.forEach(kaynakIste);
  if (desk === 'fx' && SONUC.has('site') && !SRC.site?.turkiye?.terminal?.ppf?.fonlar?.length) kaynakIste('ppf');
  setTimeout(masaBildirim, 1000);
  const parca = async f => { try { await f(); } catch (e) { d.hata = true; console.warn('[masa]', desk, e); } };
  await Promise.all([
    parca(async () => { await Promise.all((m.modul || []).map(modulYukle)); d.hazir = true; m.hazir?.(); panelleriCiz(x => x.masa === desk); }),
    parca(async () => { klasikMasa(desk); await Promise.all((m.sayfa || []).map(s => klasikSayfa(s))); })
  ]);
  d.bitti = true;
  if (d.hata) { delete MASA_DURUM[desk]; MASA_HATA.add(desk); } else MASA_HATA.delete(desk);
  damgalarSonra();
}
const MASA_HATA = new Set();   // kodu veya kartları yüklenemeyen masalar

/* Masa üstü bildirim: yalnız veri geciktiğinde, kayıtlı veri gösterildiğinde veya alınamadığında görünür */
function masaBildirim() {
  const desk = document.querySelector('.workspace.active')?.id.slice(5), m = MASA[desk]; if (!m) return;
  const ws = $('desk-' + desk); let el = ws.querySelector(':scope > .masa-durum');
  const ad = (...durum) => m.kaynak.filter(k => durum.includes(VERI.durum(KAYNAK[k])?.durum));
  const bek = ad('bekliyor'), kay = ad('kayit'), hata = ad('hata'), satir = [], isim = a => a.map(k => KAYNAK_AD[k]).join(', ');
  const sure = Date.now() - (MASA_DURUM[desk]?.acilis || Date.now());
  if (sure >= 900 && (bek.length || (MASA_DURUM[desk] && !MASA_DURUM[desk].bitti))) satir.push(bek.length ? `Yükleniyor: ${isim(bek)}. Diğer paneller kullanılabilir.` : 'Masa yükleniyor.');
  kay.forEach(k => satir.push(`Güncel değil: ${KAYNAK_AD[k]} şu anda alınamadı; ${new Date(VERI.durum(KAYNAK[k]).alinma).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} tarihinde kaydedilen son başarılı veri gösteriliyor.`));
  if (hata.length) satir.push(`Alınamadı: ${isim(hata)}. Arka planda yeniden deneniyor.`);
  if (MASA_HATA.has(desk)) satir.push('Bu masanın bazı bölümleri yüklenemedi.');
  if (!satir.length) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'masa-durum'; el.setAttribute('role', 'status'); ws.prepend(el); }
  const metin = satir.join('\n'); if (el.dataset.metin === metin) return; el.dataset.metin = metin;
  el.textContent = ''; satir.forEach(t => { const s = document.createElement('div'); s.textContent = t; el.appendChild(s); });
  if (kay.length || hata.length || MASA_HATA.has(desk)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-btn'; b.textContent = 'Yeniden dene';
    b.onclick = () => { [...kay, ...hata].forEach(k => VERI.yeniden(KAYNAK[k])); if (MASA_HATA.has(desk)) masaYukle(desk); };
    el.appendChild(b);
  }
}

damgalar();                // panel ve gösterge kutuları "Veri yükleniyor" durumunda
kaynakIste('site'); kaynakIste('market');   // üst satır (güncelleme zamanı, piyasa rozeti) her masada bu iki kaynağı kullanır
masaAc(istenenMasa());
// Fare sekmenin üzerine gelince veya sekmeye dokununca masa önceden yüklenmeye başlar
document.querySelectorAll('.desk-tab').forEach(b => { for (const o of ['pointerenter', 'focus']) b.addEventListener(o, () => { if (b.dataset.desk !== 'news') masaYukle(b.dataset.desk); }, { once: true }); });
