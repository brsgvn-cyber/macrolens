// Arayüz denetimi: masa gezinmesi, üst kutular, PMI tablosu, grafik sırası, kaldırılan paneller (2026-12-24).
// Çalıştırma: depo kökünü ve /api uçlarını sunan bir adresle  node tests/arayuz.js http://localhost:8102
// Gerekli: playwright. Geç ve bozuk kaynak denetimi: tests/yukleme.js
const { chromium } = require('playwright');
const kok = (process.argv[2] || 'http://localhost:8102').replace(/\/$/, '');
const MASALAR = ['alm', 'faiz', 'fx', 'macro', 'tcmb', 'odemeler', 'likidite', 'corp', 'zihnisinir', 'news', 'metod'];
let hata = 0;
const denet = (ad, kosul, ek = '') => { if (!kosul) hata++; console.log(`${kosul ? 'TAMAM' : 'HATA '} ${ad}${ek ? ' · ' + ek : ''}`); };

async function sayfa(b, yol, w) {
  const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
  p.kayit = [];
  p.on('pageerror', e => p.kayit.push(e.message));
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) p.kayit.push(m.text()); });
  await p.route(u => !u.href.startsWith(kok), r => r.fulfill({ status: 200, body: '' }));
  await p.goto(kok + yol);
  await p.waitForFunction(() => !document.body.classList.contains('yukleniyor') && typeof MASA_DURUM !== 'undefined' && MASA_DURUM[istenenMasa()]?.bitti);
  await p.waitForTimeout(500);
  return p;
}
// Telefonda masalar menü düğmesinin altındadır
const masa = async (p, m) => { if (await p.isVisible('#menuDugme') && !await p.isVisible('#deskTabs')) await p.click('#menuDugme'); await p.click(`.desk-tab[data-desk="${m}"]`); };
const durum = p => p.evaluate(() => ({
  masa: document.querySelector('.workspace.active').id.slice(5), kutu: !!document.getElementById('kpiStrip').offsetParent,
  bosluk: Math.round(document.querySelector('.workspace.active').getBoundingClientRect().top + scrollY - document.querySelector('.topbar').offsetHeight)
}));

(async () => {
  const b = await chromium.launch();
  for (const [tema, yol] of [['Normal', '/'], ['Terminal', '/terminal']]) for (const w of [1440, 390]) {
    const et = `${tema} ${w}px`, p = await sayfa(b, yol, w);
    denet(`${et}: açılış 1. masa, üst kutular görünür`, (await durum(p)).kutu);
    const kotu = [];
    for (const m of MASALAR) {
      await masa(p, m);
      const d = await durum(p);
      if (d.masa !== m || d.kutu !== (m === 'alm') || (m !== 'alm' && d.bosluk > 1)) kotu.push(JSON.stringify(d));
    }
    denet(`${et}: 11 masada gezinme ve üst kutular`, !kotu.length, kotu.join(' '));
    await p.goBack(); const g = await durum(p); await p.goForward(); const i = await durum(p);
    denet(`${et}: geri ve ileri`, g.masa === 'news' && i.masa === 'metod');
    denet(`${et}: görünüm bağlantısı sekmeyi korur`, (await p.getAttribute('#viewSwitch', 'href')).endsWith('#metod'));

    await masa(p, 'macro'); await p.waitForFunction(() => MASA_DURUM.macro?.bitti && !bekliyor('pmi'));
    // Grafikler ekrana yaklaşınca çizilir
    await p.evaluate(() => document.getElementById('pmiSektorChart').scrollIntoView({ block: 'center' }));
    await p.waitForFunction(() => Chart.getChart('pmiSektorChart')); await p.waitForTimeout(200);
    const t = await p.evaluate(async () => {
      const P = await (await fetch('/data/pmi.json')).json(), tb = document.getElementById('pmiIsiTablo');
      const olcu = [...tb.querySelectorAll('td.h')].map(x => { const r = x.getBoundingClientRect(); return [r.width, r.height]; });
      const h = [...tb.querySelectorAll('tbody tr:first-child td.h')].map(x => x.getBoundingClientRect()), th = [...tb.querySelectorAll('th')].slice(1).map(x => x.getBoundingClientRect());
      const ch = Chart.getChart('pmiSektorChart'), AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
      const s = P.donemler.at(-1).split('-');
      const c = ch.ctx; c.save(); c.font = 'bold 10px Arial';
      const tasan = ch.getDatasetMeta(0).data.filter((x, k) => x.x + 5 + c.measureText('48,5').width > ch.width).length; c.restore();
      const yazilan = [], asil = c.fillText; c.fillText = function (m, ...k) { yazilan.push(String(m)); return asil.call(this, m, ...k); }; ch.draw(); delete c.fillText;
      const degerler = ch.data.datasets[0].data.map(v => v.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
      return { n: olcu.length, beklenen: P.sektorler.length * Math.min(12, P.donemler.length), en: Math.min(...olcu.flat()), enb: Math.max(...olcu.flat()),
        hiza: h.every((r, k) => Math.abs(r.left - th[k].left) < 0.6), ay: ch.data.datasets[0].label, beklenenAy: `${AY[s[1] - 1]} ${s[0].slice(2)}`, tasan,
        yalnizDeger: degerler.every(v => yazilan.includes(v)) && !yazilan.some(m => /^\d+,\d \(/.test(m)) };
    });
    denet(`${et}: PMI hücreleri eşit kare`, t.n === t.beklenen && t.enb - t.en < 0.1 && t.hiza, `${t.n} hücre, ${t.en}-${t.enb} px`);
    denet(`${et}: PMI çubuğunda yalnız son değer, ay göstergede veriden, kesilme yok`, t.yalnizDeger && t.ay === t.beklenenAy && !t.tasan, t.ay);

    const s = await p.evaluate(() => {
      const L = m => [...document.querySelectorAll(`#desk-${m} .grid-12 > *`)].filter(x => !x.hidden).map(x => x.dataset.klasik || x.dataset.panel);
      return { fx: L('fx'), corp: L('corp'), metin: document.body.textContent,
        cizilmeyen: GRAFIKLER().filter(t => t.canvas.closest('.workspace') && !t.data.datasets.some(x => x.data.length)).map(t => t.canvas.id) };
    });
    denet(`${et}: yabancı hisse/DİBS 3. masanın sonunda`, s.fx.at(-1) === 'chartYab');
    denet(`${et}: net türev, ardından firma mevduatı en altta`, s.corp.slice(-2).join() === 'chartTurev,ch-mv');
    denet(`${et}: kaldırılanlar yok`, !['Kişi Başı Gayrisafi Yurt İçi Hasıla', 'Emtia ve Sanayi Girdi Maliyeti', 'ALM Fonlama', 'Önceki kapanışa göre'].some(x => s.metin.includes(x)));
    denet(`${et}: verisi boş grafik yok`, !s.cizilmeyen.length, s.cizilmeyen.join());
    await masa(p, 'alm'); await p.evaluate(() => document.getElementById('realYieldPathChart').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    denet(`${et}: 10Y reel patika çiziliyor`, await p.evaluate(() => !!Chart.getChart('realYieldPathChart')?.data.datasets[0].data.length));
    // Yan yana kartlarda ilk grafik veya tablo aynı yükseklikte başlar, altta boşluk kalmaz (assets/hiza.js)
    const egri = [];
    for (const m of MASALAR) {
      await masa(p, m); await p.waitForFunction(m => MASA_DURUM[m]?.bitti, m); await p.waitForTimeout(400);
      egri.push(...await p.evaluate(m => {
        const satir = {}, kotu = [];
        for (const k of document.querySelectorAll(`#desk-${m} .grid-12 > *`)) {
          const g = k.offsetParent && [...k.querySelectorAll('.chart-wrap, .table-wrap')].find(e => e.offsetParent);
          if (g) (satir[Math.round(k.getBoundingClientRect().top + scrollY)] ??= []).push(g);
        }
        const fark = a => Math.max(...a) - Math.min(...a);
        for (const g of Object.values(satir)) {
          if (fark(g.map(e => e.getBoundingClientRect().top)) > 1) kotu.push(`${m}:${g.map(e => e.firstElementChild?.id).join('/')}`);
        }
        // Grafiği olan kartın altında boş alan kalmaz: grafik kartın sonuna kadar uzar
        for (const k of document.querySelectorAll(`#desk-${m} .grid-12 > *`)) {
          if (!k.offsetParent || ![...k.querySelectorAll('.chart-wrap')].some(e => e.offsetParent)) continue;
          const son = Math.max(...[...k.children].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom));
          const bos = k.getBoundingClientRect().bottom - parseFloat(getComputedStyle(k).paddingBottom) - son;
          if (bos > 32) kotu.push(`${m}:${k.querySelector('canvas')?.id} altında ${Math.round(bos)} px boş`);
        }
        return kotu;
      }, m));
    }
    denet(`${et}: yan yana grafikler hizalı, altları dolu`, !egri.length, egri.join(' '));
    const boy = await p.evaluate(() => {
      const f = s => [...new Set([...document.querySelectorAll(s)].map(e => getComputedStyle(e).fontSize))];
      return [f('.workspace .panel:not(.bop-durum) .panel-title, .klasik.card .card-title'), f('.workspace .soru-cevap'), f('.workspace .panel .panel-subtitle, .klasik.card .card-sub'), f('.workspace .panel .panel-note, .klasik.card .src')];
    });
    denet(`${et}: aynı görevdeki yazılar aynı boyutta`, boy.every(x => x.length === 1), JSON.stringify(boy));
    // Sade menü: masaüstünde tek satır, telefonda düğme ve en az 44 px yüksek seçenekler
    const mn = await p.evaluate(() => { const g = () => [...document.querySelectorAll('.desk-tab')].filter(x => x.offsetParent), d = document.getElementById('menuDugme');
      if (!d.offsetParent) return { satir: new Set(g().map(x => Math.round(x.getBoundingClientRect().top))).size };
      const kapali = g().length; d.click(); const r = { kapali, acik: g().length, boy: Math.min(d.offsetHeight, ...g().map(x => x.offsetHeight)) }; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return { ...r, son: g().length }; });
    denet(`${et}: menü`, w > 640 ? mn.satir === 1 : mn.kapali === 0 && mn.acik === 11 && mn.boy >= 44 && mn.son === 0, JSON.stringify(mn));
    // Grafiğe tıklanınca kart büyür, kapanınca sayfa aynı yerdedir; indirme düğmesi yoktur (assets/buyut.js)
    const by = [];
    for (const [m, id] of [['alm', 'realYieldPathChart'], ['macro', 'chartFyGsyh'], ['fx', 'chartCds']]) {
      await masa(p, m); await p.waitForFunction(m => MASA_DURUM[m]?.bitti, m); await p.waitForTimeout(400);
      await p.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'center' }), id); await p.waitForTimeout(500);
      const o = () => p.evaluate(i => { const c = document.getElementById(i), r = c.getBoundingClientRect(); return { h: c.offsetHeight, y: scrollY, x: r.left + r.width / 2, o: r.top + r.height * 0.6, b: !!c.closest('.buyuk') }; }, id);
      const a = await o(); await p.mouse.click(a.x, a.o); await p.waitForTimeout(400); const c = await o();
      await p.keyboard.press('Escape'); await p.waitForTimeout(700); const e = await o();
      if (!c.b || c.h <= a.h || e.b || Math.abs(e.y - a.y) > 1 || Math.abs(e.h - a.h) > 1) by.push(`${id} ${JSON.stringify([a, c, e])}`);
    }
    denet(`${et}: grafik tıklanınca büyür, kapanınca yerine döner`, !by.length, by.join(' '));
    denet(`${et}: indirme düğmesi yok`, await p.evaluate(() => !document.querySelector('a[download]') && ![...document.querySelectorAll('button, a')].some(x => /\bindir\b/i.test(x.textContent))));
    const tas = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    denet(`${et}: yatay taşma yok`, tas <= 0, `${tas}px`);
    denet(`${et}: konsol temiz`, !p.kayit.length, p.kayit.slice(0, 3).join(' | '));
    await p.context().close();
    const q = await sayfa(b, yol + '#corp', w), d = await durum(q);
    denet(`${et}: doğrudan bağlantı #corp`, d.masa === 'corp' && !d.kutu); await q.context().close();
  }
  await b.close();
  console.log(hata ? `${hata} denetim başarısız` : 'Tüm denetimler geçti'); process.exit(hata ? 1 : 0);
})();
