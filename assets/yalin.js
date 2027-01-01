/* =========================================================
   YALIN GRAFİK DİLİ (2026-12-24)
   Çizgi ve çubuk grafikleri siyah ve gri tonlarla, düz, kesikli ve noktalı çizgilerle gösterir; seri adı ve son değer
   çizginin ucuna yazılır. Yalnız YALIN listesindeki tuvallere uygulanır; veri, eksen ve kaynak notları değişmez.
   YENİ GRAFİK: tuval kimliği listeye eklenir. seriler: veri setleriyle aynı sırada [uçta yazan ad, stil]; stiller STIL tablosunda.
     ad null ise uca bir şey yazılmaz · yaz: son değerin biçimi · gosterge: true ise seri adları üstteki göstergede kalır
     dolgu: true ise anlam taşıyan dolgu (ör. reel faiz pozitif ve negatif) korunur · nokta: gözlem noktasının yarıçapı
     yalnizDeger: true ise uçta ad yazmaz, gösterge gizlenir (ortak gösterge kartın HTML'inde) · sag: sağ boşluğun en az genişliği
   ÇUBUKLAR (2026-12-25): çubuk serileri aynı listede, CUBUK tablosundaki stillerle durur. 'son': yalnız son gözlem koyu;
     'selale': ilk ve son çubuk koyu, artış dolu gri, azalış içi boş; diğerleri tek ton.
   Rejim sinyali grafiği (zsRejimChart), yılları renkle ayıran saçılımlar ve PMI ısı tablosu bu dilin dışındadır.
   ========================================================= */
(function () {
  const sayi = (v, d) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const yuzde = d => v => (v < 0 ? '-%' : '%') + sayi(Math.abs(v), d);
  const birim = (d, b = '') => v => sayi(v, d) + b;
  const NORMAL = document.documentElement.classList.contains('tema-normal');
  // Bu tonlar assets/klasik.js renk eşlemelerinde yer almaz; iki temada da olduğu gibi çizilir
  const [KOYU, ORTA, ACIK, SOLUK] = NORMAL ? ['#1A1A1A', '#5C5C5C', '#8A8A8A', '#B4B4B4'] : ['#F1F3F8', '#A9B3C7', '#7A86A0', '#56648A'];
  const ACIK_YAZI = NORMAL ? '#6E6E6E' : '#95A0B8';
  const IZGARA = NORMAL ? 'rgba(0,0,0,0.06)' : 'rgba(200,210,230,0.08)';
  const STIL = {
    ana: { renk: KOYU, kesik: [], kalin: 2.2 },
    kesik: { renk: ORTA, kesik: [7, 4], kalin: 1.9 },
    kesikKoyu: { renk: KOYU, kesik: [6, 4], kalin: 1.8 },   // gri çubukların üstünden geçen ikinci çizgi
    nokta: { renk: ACIK, kesik: [2, 3], kalin: 2, yazi: ACIK_YAZI },
    acik: { renk: ACIK, kesik: [], kalin: 1.8, yazi: ACIK_YAZI },
    soluk: { renk: SOLUK, kesik: [], kalin: 1.3, yazi: ACIK_YAZI },
    esik: { renk: SOLUK, kesik: [5, 4], kalin: 1.3, yazi: ACIK_YAZI }
  };
  const ZEMIN = NORMAL ? '#FFFFFF' : '#0C1D40', SIFIR = NORMAL ? '#8A8A8A' : '#7A86A0';
  const CUBUK = {
    koyu: () => KOYU, orta: () => ORTA, acik: () => ACIK, soluk: () => SOLUK, silik: () => NORMAL ? '#D9D9D9' : '#34436A',
    son: (v, i, son) => i === son ? KOYU : SOLUK,
    selale: (v, i, son) => i === 0 || i === son ? KOYU : v[1] >= v[0] ? ACIK : ZEMIN
  };
  // Kart altındaki HTML göstergeler (şelale kartları) aynı tonları kullanır
  for (const [ad, renk] of [['ana', KOYU], ['artis', ACIK], ['azalis', ZEMIN]]) document.documentElement.style.setProperty('--yalin-' + ad, renk);
  const YALIN = {
    // 1. ALM ve faiz
    eurobondChart: { seriler: [[null, 'ana'], [null, 'kesik'], [null, 'acik']], gosterge: true, nokta: [2.6, 0, 0] },
    realYieldPathChart: { seriler: [['10Y tahvil', 'ana'], ['Yıllık TÜFE', 'kesik']], yaz: yuzde(2) },
    inflationSurpriseChart: { seriler: [['Fark', 'son']], yaz: v => (v > 0 ? '+' : '') + sayi(v, 2) + 'p' },
    // 2. Piyasa faizleri
    chartTrfaiz: { seriler: [['Politika faizi', 'ana'], ['2Y tahvil', 'kesik'], ['Ticari kredi', 'nokta']], yaz: yuzde(2) },
    chartPrime: { seriler: [['Fed alt sınır', 'soluk'], ['Fed üst sınır', 'ana'], ['Prime Rate', 'kesik'], ['TR USD kredi', 'nokta']], yaz: yuzde(2), dolgu: true },
    chartEuro: { seriler: [['ECB mevduat', 'ana'], ['Euro B. kredi', 'kesik'], ['TR EUR kredi', 'nokta']], yaz: yuzde(2) },
    chartPolTufe: { seriler: [['Politika faizi', 'ana'], ['AOFM', 'acik'], ['Yıllık TÜFE', 'kesik']], yaz: yuzde(2), dolgu: true },
    chartUst: { seriler: [[null, 'ana'], [null, 'kesik'], [null, 'nokta'], [null, 'acik']], gosterge: true, nokta: [3, 0, 0, 0] },
    chartFed10: { seriler: [['ABD 10Y', 'ana'], ['Fed üst sınır', 'acik'], [null, 'esik']], yaz: yuzde(2), gosterge: true, nokta: [2, 2, 0] },
    // 3. Kur, risk ve carry (carry çizgisinin ucu senaryo varsayımı olduğu için uca değer yazılmaz)
    chartCds: { seriler: [['5Y CDS', 'ana']], yaz: birim(1, ' bp') },
    chartVix: { seriler: [['VIX', 'ana']], yaz: birim(2) },
    carryReturnChart: { seriler: [[null, 'ana'], [null, 'acik']], gosterge: true, nokta: 'koru' },
    ppfUsdChart: { seriler: [['Sepet, USD', 'ana'], ['Sepet, TL', 'kesik']], yaz: yuzde(1) },
    impliedYieldChart: { seriler: [[null, 'ana'], [null, 'kesik'], [null, 'soluk'], [null, 'esik'], [null, 'acik']], gosterge: true, nokta: [3, 0, 0, 0, 3] },
    zimniChart: { seriler: [[null, 'ana'], [null, 'kesik'], [null, 'soluk'], [null, 'esik']], gosterge: true, nokta: [3, 0, 0, 0] },
    chartRedk: { seriler: [['TÜFE bazlı', 'ana'], ['ÜFE bazlı', 'kesik'], [null, 'esik']], yaz: birim(1) },
    chartYab: { seriler: [['Hisse senedi', 'ana'], ['DİBS', 'kesik']], yaz: birim(1, ' mlr $') },
    // 4. Türkiye detay ve makro
    hungerWageChart: { seriler: [['Açlık sınırı', 'kesik'], ['Asgari ücret', 'ana'], ['Emekli aylığı', 'nokta'], ['Memur maaşı', 'acik']], yaz: birim(0, ' TL') },
    miseryIndexChart: { seriler: [['Barro endeksi', 'ana'], ['REDK (sağ)', 'kesik']], yaz: birim(1) },
    ipGdpChart: { seriler: [['Sanayi üretimi', 'ana'], ['Kişi başı USD', 'kesik']], yaz: birim(1) },
    pmiChart: { seriler: [['Türkiye PMI', 'ana'], ['Euro B. PMI', 'kesik'], [null, 'esik']], yaz: birim(1) },
    twinDeficitChart: { seriler: ds => ds.length === 3 ? [[null, 'acik'], [null, 'silik'], ['İkiz denge', 'ana']] : [['İkiz açık', 'son']], yaz: yuzde(1), gosterge: true },
    pmiSektorChart: { seriler: [[null, 'koyu'], [null, 'soluk']], gosterge: true },
    'ch-navlun': { seriler: [[null, 'soluk']], vurgu: 'Akdeniz' },
    'ch-navlun-gecmis': { seriler: ds => { const S = ['kesik', 'nokta', 'acik', 'esik']; return ds.map(d => [null, d.label.startsWith('Akdeniz') ? 'ana' : S.shift() || 'soluk']); }, gosterge: true },
    chartFyGsyh: { seriler: [[null, 'ana'], [null, 'kesik']] },
    chartFyVergi: { seriler: [[null, 'ana'], [null, 'kesik']] },
    chartBeklenti: { seriler: [['Piyasa katılımcıları', 'ana'], ['Reel sektör', 'kesik'], ['Hanehalkı', 'nokta'], ['Gerçekleşen TÜFE', 'acik']], yaz: yuzde(1) },
    'ch-anket-tahvil': { seriler: [[null, 'ana'], ['Tahviller', 'ana'], ['TCMB anketi', 'kesik']], yaz: yuzde(1), dolgu: true, nokta: [4, 4, 4] },
    'ch-tahvilanket': { seriler: [['Tahviller', 'ana'], ['Enflasyon beklentisi', 'kesik']], yaz: yuzde(1), dolgu: true },
    // Üç panelli tek kart: çizgi uçlarında yalnız değer yazar, sağ boşluk üç panelde eşittir (aylar alt alta gelsin)
    ...Object.fromEntries([['ch-bg-enf', yuzde(2)], ['ch-bg-faiz', v => '%' + Number(v).toLocaleString('tr-TR')], ['ch-bg-reel', yuzde(1)]].map(([k, yaz]) =>
      [k, { seriler: [['Gerçekleşen', 'ana'], [null, 'kesik']], yaz, dolgu: true, yalnizDeger: true, sag: 44 }])),
    'ch-butceissizlik': { seriler: [['Bütçe dengesi', 'ana'], ['İşsizlik (sağ, ters)', 'kesik']], yaz: yuzde(1) },
    'ch-konutkart': { seriler: [['Kredi kartı', 'ana'], ['Konut kredisi', 'kesik']], yaz: birim(2, ' trn TL') },
    'ch-reelkur': { seriler: [['Karşılama oranı', 'ana'], ['Reel kur, TÜFE', 'kesik'], ['Reel kur, İTO', 'nokta']], yaz: (v, n) => n ? sayi(v, 1) : yuzde(1)(v) },
    'ch-birimdeger': { seriler: ds => ds.length === 3 ? [['İhracat', 'ana'], ['İthalat', 'kesik'], ['Hadler (sağ)', 'nokta']] : [['İhracat', 'ana'], ['İthalat', 'kesik']], yaz: birim(1) },
    // 5. TCMB bilanço
    chartRezervH: { seriler: [['Toplam', 'ana'], ['Döviz', 'kesik'], ['Altın', 'nokta']], yaz: birim(1, ' mlr $') },
    chartRezervIthalat: { seriler: [['Karşılama', 'ana']], yaz: birim(1, ' ay') },
    'ch-tcmb-ndv': { seriler: [['Net dış varlık', 'ana'], ['Net iç varlık', 'kesik']], yaz: birim(0, ' mlr TL') },
    'ch-tcmb-selale': { seriler: [[null, 'selale']] },
    'ch-tcmb-nur': { seriler: [[null, 'selale']] },
    // 6. Ödemeler dengesi
    bopCariChart: { seriler: [[null, 'acik'], [null, 'soluk'], [null, 'silik'], [null, 'orta'], ['Cari denge', 'ana'], ['Çekirdek cari', 'kesikKoyu']], yaz: birim(1), gosterge: true },
    bopKopruChart: { seriler: [[null, 'selale']] },
    // 7. Likidite ve finansal koşullar
    lkFke: { seriler: ds => [['FKE', 'ana'], ...(ds.length > 1 ? [['CDS hariç', 'kesik']] : [])], yaz: birim(2), dolgu: true, nokta: [2.6, 0] },
    lkKatki: { seriler: [[null, 'koyu'], [null, 'acik'], [null, 'soluk'], [null, 'silik'], [null, 'orta']], gosterge: true },
    lkIki: { seriler: ds => ds.map(d => d.label.startsWith('Finansal') ? ['FKE', 'ana'] : ['Likidite', 'kesik']), yaz: birim(2) },
    lkPara: { seriler: [['M1', 'nokta'], ['M2', 'ana'], ['M3', 'kesik']], yaz: birim(1, ' trn') },
    lkReelM2: { seriler: [['Reel M2', 'ana'], ['Nominal M2', 'nokta']], yaz: yuzde(1), dolgu: true },
    lkKredi: { seriler: [['Reel', 'ana'], ['Nominal', 'nokta'], ['Kur etkisiz', 'kesik']], yaz: yuzde(1) },
    lkKm: { seriler: [['Kredi/mevduat', 'ana']], yaz: yuzde(1) },
    lkFon: { seriler: [['Net fonlama', 'son'], ['Serbest mevduat', 'kesikKoyu']], yaz: birim(0) },
    lkFaiz: { seriler: [['Politika faizi', 'ana'], ['AOFM', 'acik'], ['Reel faiz', 'kesik']], yaz: yuzde(1) },
    lkCds: { seriler: ds => [['5Y CDS', 'ana'], ...(ds.length > 1 ? [['Dosyanız', 'kesik']] : [])], yaz: birim(0, ' bp') },
    lkRez: { seriler: [['Brüt toplam', 'ana'], ['Brüt döviz', 'acik'], ['Net', 'kesik'], ['Swap hariç net', 'nokta']], yaz: birim(1) },
    lkRezD: { seriler: [['Aylık değişim', 'son']], yaz: birim(1) },
    lkBuyume: { seriler: [['Fark, puan', 'son'], ['Kredi', 'ana'], ['Nominal GSYH', 'kesikKoyu']], yaz: birim(1) },
    lkOran: { seriler: [['Banka kredisi', 'ana'], ['BIS oranı', 'kesik'], ['BIS trendi', 'nokta']], yaz: yuzde(1) },
    lkAcik: { seriler: [['Kredi açığı', 'son']], yaz: birim(1) },
    // 8. Kurumsal radar
    chartTurev: { seriler: [['Net türev', 'son']], yaz: birim(1, ' mlr $') },
    'ch-rk': { seriler: [['TÜFE\'ye göre', 'son'], ['Beklentiye göre', 'kesikKoyu']], yaz: birim(1) },
    'ch-fd': { seriler: [['Net pozisyon', 'soluk'], ['Türevler hariç', 'kesikKoyu'], ['Kısa vadeli', 'ana']], yaz: birim(1, ' mlr $') },
    'ch-npl': { seriler: [['Ticari', 'ana'], ['Bireysel', 'kesik']], yaz: yuzde(2) },
    'ch-ml': { seriler: [['TL kredi', 'ana'], ['Dolar kredisi', 'kesik']], yaz: yuzde(1), dolgu: true },
    'ch-mv': { seriler: [['Haftalık', 'soluk'], ['13 hafta ort.', 'ana']], yaz: yuzde(1) }
  };
  const DAR = 520;   // bu genişliğin altında adlar göstergede kalır, uçta yalnız son değer yazar

  const ayar = ch => { const A = YALIN[ch.canvas && ch.canvas.id]; return A && { ...A, seriler: typeof A.seriler === 'function' ? A.seriler(ch.data.datasets) : A.seriler }; };
  const cubukMu = (ch, d) => (d.type || ch.config.type) === 'bar';
  const stil = (A, n) => STIL[(A.seriler[n] || [])[1]] || STIL.acik;
  const boyut = ch => ch.options?.font?.size || Chart.defaults.font.size;
  const font = (ch, kalin) => `${kalin ? 'bold ' : ''}${boyut(ch)}px ${Chart.defaults.font.family}`;
  const sonIndis = d => { let i = d.length - 1; while (i >= 0 && (d[i] == null || isNaN(d[i]))) i--; return i; };
  function satirlar(ch, A) {
    return ch.data.datasets.map((d, n) => {
      const ad = (A.seriler[n] || [])[0]; if (!ad) return null;
      const i = sonIndis(d.data); if (i < 0) return null;
      const t = A.yaz(d.data[i], n);
      return { n, i, cubuk: cubukMu(ch, d), metin: ch.width < DAR || A.gosterge || A.yalnizDeger ? [t] : [ad, t] };
    }).filter(Boolean);
  }
  // Göstergedeki örnek çizgi de grafikteki gibi düz, kesikli veya noktalı görünür
  function gosterge(uret) {
    if (uret && uret.yalin) return uret;
    const f = ch => (uret || Chart.defaults.plugins.legend.labels.generateLabels).call(ch.legend, ch).map(l => {
      const d = ch.data.datasets[l.datasetIndex];
      if (d && cubukMu(ch, d)) { const r = [].concat(d.backgroundColor); return { ...l, pointStyle: 'rect', lineDash: [], lineWidth: 0, fillStyle: r[0] }; }
      return d ? { ...l, lineDash: d.borderDash, lineWidth: d.borderWidth, strokeStyle: d.borderColor } : l;
    });
    f.yalin = true; return f;
  }
  function cubukUygula(ch, A, d, n) {
    const tur = (A.seriler[n] || [])[1], ton = CUBUK[tur] || CUBUK.soluk, son = sonIndis(d.data.map(v => Array.isArray(v) ? v[1] : v));
    const renk = d.data.map((v, i) => A.vurgu && String(ch.data.labels[i]).startsWith(A.vurgu) ? KOYU : ton(v, i, son));
    Object.assign(d, { backgroundColor: renk, hoverBackgroundColor: renk, borderRadius: 0 });
    // Azalış çubuğunun içi boştur; çerçevesi artış çubuğuyla aynı gridir
    if (tur === 'selale') Object.assign(d, { borderColor: renk.map(r => r === ZEMIN ? ACIK : r), hoverBorderColor: renk.map(r => r === ZEMIN ? ACIK : r), borderWidth: 1.4, borderSkipped: false });
  }
  function uygula(ch) {
    const A = ayar(ch); if (!A) return;
    const cubuklu = ch.data.datasets.some(d => cubukMu(ch, d));
    ch.data.datasets.forEach((d, n) => {
      if (cubukMu(ch, d)) { cubukUygula(ch, A, d, n); return; }
      const s = stil(A, n);
      if (cubuklu && d.order == null) d.order = -1;   // çizgi çubukların üstünde kalır
      Object.assign(d, { borderColor: s.renk, borderDash: s.kesik, borderWidth: s.kalin });
      if (A.nokta === 'koru') Object.assign(d, { pointBackgroundColor: s.renk, pointBorderColor: s.renk });
      else { const r = A.nokta ? A.nokta[n] || 0 : 0; Object.assign(d, { pointRadius: r, pointBackgroundColor: s.renk, pointBorderColor: s.renk }); }
      if (!A.dolgu || !d.fill) { d.fill = false; d.backgroundColor = s.renk; }
    });
    const o = ch.config.options, S = satirlar(ch, A);
    if (S.length) {
      let en = A.sag || 0;
      ch.ctx.save();
      S.forEach(s => s.metin.forEach((t, k) => { ch.ctx.font = font(ch, k === s.metin.length - 1); en = Math.max(en, ch.ctx.measureText(t).width); }));
      ch.ctx.restore();
      o.layout = { ...o.layout, padding: { top: 8, right: Math.ceil(en) + 12 } };
    }
    o.plugins = o.plugins || {};
    if (S.length || A.gosterge) {
      const L = o.plugins.legend = { ...o.plugins.legend };
      L.display = !A.yalnizDeger && ch.data.datasets.length > 1 && (ch.width < DAR || !!A.gosterge);
      L.labels = { ...L.labels, usePointStyle: true, pointStyle: 'line', pointStyleWidth: 26, generateLabels: gosterge(L.labels?.generateLabels) };
    }
    const kategori = o.indexAxis === 'y' ? 'y' : 'x';
    // Sıfırın altına inen çubuklarda taban çizgisi sıfırdadır
    const eksi = cubuklu && ch.data.datasets.some(d => cubukMu(ch, d) && d.data.some(v => !Array.isArray(v) && v < 0));
    for (const [ad, e] of Object.entries(o.scales || {})) {
      e.grid = { ...e.grid, color: eksi ? c => c.tick?.value === 0 ? SIFIR : IZGARA : IZGARA, drawTicks: false, ...(ad === kategori ? { display: false } : {}) };
      e.border = { ...e.border, display: ad === kategori && !eksi, color: NORMAL ? '#B8B8B8' : '#3A4A6E' };
      e.ticks = { ...e.ticks, padding: 6, ...(ad === 'x' && ch.width < DAR && (ch.data.labels || []).length > 12 ? { autoSkipPadding: 18 } : {}) };
    }
  }
  Chart.register({
    id: 'yalin',
    beforeInit: uygula,
    resize: uygula,
    afterDatasetsDraw(ch) {
      const A = ayar(ch); if (!A) return;
      if (!satirlar(ch, A).length) return;
      const { ctx, chartArea: a } = ch, sat = boyut(ch) + 2, x = ch.width - (ch.config.options.layout.padding.right - 8);
      const E = satirlar(ch, A).filter(s => ch.isDatasetVisible(s.n)).map(s => {
        const p = ch.getDatasetMeta(s.n).data[s.i];
        return p && { ...s, px: p.x, py: p.y, h: s.metin.length * sat, y: p.y };
      }).filter(Boolean).sort((p, q) => p.py - q.py);
      // Üst üste binmesin: sırayla aşağı it, alttan taşarsa yukarı topla
      E.forEach((e, k) => { e.y = Math.max(e.y, a.top + e.h / 2 - 6, k ? E[k - 1].y + E[k - 1].h / 2 + e.h / 2 + 2 : -1e9); });
      for (let k = E.length - 1; k >= 0; k--) E[k].y = Math.min(E[k].y, k === E.length - 1 ? a.bottom - E[k].h / 2 + 4 : E[k + 1].y - E[k + 1].h / 2 - E[k].h / 2 - 2);
      ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      E.forEach(e => {
        if (!e.cubuk) { ctx.beginPath(); ctx.arc(e.px, e.py, 2.6, 0, 2 * Math.PI); ctx.fillStyle = stil(A, e.n).renk; ctx.fill(); }
        ctx.fillStyle = e.cubuk ? (A.seriler[e.n][1] === 'son' ? KOYU : ACIK_YAZI) : stil(A, e.n).yazi || stil(A, e.n).renk;
        e.metin.forEach((t, k) => { ctx.font = font(ch, k === e.metin.length - 1); ctx.fillText(t, x, e.y - e.h / 2 + sat * (k + 0.5)); });
      });
      ctx.restore();
    }
  });
})();
