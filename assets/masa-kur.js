/* 3. Kur, risk ve carry masasının kendi grafikleri. Masa ilk açıldığında yüklenir (assets/cekirdek.js MASA). */
// Dikey işaret çizgisi: options.plugins.dikey.cizgiler = [{ i, etiket, renk, kesik }]
const dikeyCizgi = { id: 'dikey', afterDatasetsDraw(ch, _a, o) {
  const { ctx, chartArea: { top, bottom }, scales: { x } } = ch;
  (o.cizgiler || []).forEach(c => {
    if (c.i == null || c.i < 0) return; const px = x.getPixelForValue(c.i);
    ctx.save(); ctx.strokeStyle = c.renk; ctx.lineWidth = c.kalin || 1.2; ctx.setLineDash(c.kesik || []);
    ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, bottom); ctx.stroke(); ctx.setLineDash([]);
    if (c.etiket) {
      ctx.font = "bold 10px Arial"; const sat = c.etiket.split('\n'); const w = Math.max(...sat.map(t => ctx.measureText(t).width)) + 8;
      const sag = px + w + 4 > ch.chartArea.right; const h = sat.length * 12 + 4; const bx = sag ? px - w - 4 : px + 4, by = c.alt ? bottom - h - 22 - (c.y || 0) : top + 4 + (c.y || 0);
      ctx.fillStyle = c.zemin || 'rgba(6,13,30,0.85)'; ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = c.yazi || c.renk; ctx.textAlign = 'left'; sat.forEach((t, k) => ctx.fillText(t, bx + 4, by + 12 + k * 12));
    }
    ctx.restore();
  });
} };

function carryCiz() {
  const D = window.TERMINAL_DATA.carryData, k = D.kesitIndex;
  const kesik = ctx => (k != null && ctx.p0DataIndex >= k) ? [6, 4] : undefined;
  const nokta = D.labels.map((_, j) => j === k ? 5 : 0);
  const cizgiler = [];
  if (k != null) cizgiler.push({ i: k, etiket: `SON VERİ: ${D.labels[k]}\nBirikmiş ${pct(D.cumulativeUsdCarryPct[k], 1)} · Kalan ${pct(D.remainingBufferPct[k], 1)}`, renk: C.gold2, kalin: 2 });
  (D.secimler || []).forEach((sc, n) => cizgiler.push({ i: sc.i, etiket: sc.ad, renk: '#A9B3C7', kesik: [3, 3], alt: true, y: n * 18 }));
  ciz('carryReturnChart', { type: 'line',
    data: { labels: D.labels, datasets: [
      { label: 'Birikmiş USD getirisi', data: D.cumulativeUsdCarryPct, borderColor: C.green, backgroundColor: 'rgba(76,175,130,0.14)', pointBackgroundColor: C.green, pointBorderColor: '#fff', pointBorderWidth: 2, fill: true, tension: 0.2, pointRadius: nokta, borderWidth: 2, segment: { borderDash: kesik } },
      { label: D.secimEtiketi ? `Seçime kalan getiri (${D.secimEtiketi})` : 'Dönem sonu kalan kur tamponu', data: D.remainingBufferPct, borderColor: C.gold, pointBackgroundColor: C.gold, pointBorderColor: '#fff', pointBorderWidth: 2, tension: 0.2, pointRadius: nokta, borderWidth: 2, segment: { borderDash: ctx => (k != null && ctx.p0DataIndex >= k) ? [6, 4] : undefined } },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { dikey: { cizgiler }, tooltip: { filter: c => c.parsed.y != null, callbacks: {
        title: c => (D.labels[c[0].dataIndex] || '') + (k != null && c[0].dataIndex > k ? ' (senaryo varsayımı)' : ''),
        label: c => `${c.dataset.label}: ${pct(c.parsed.y, 1)}` } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 9 } }, y: yuzdeEksen(0) } },
    plugins: [dikeyCizgi, senaryoGolge] });
}
// Son veriden sonrası (senaryo varsayımı) hafif gölgeli
const senaryoGolge = { id: 'senaryoGolge', beforeDatasetsDraw(ch) {
  const k = window.TERMINAL_DATA.carryData.kesitIndex; if (k == null) return;
  const { ctx, chartArea: { top, bottom, right }, scales: { x } } = ch; const px = x.getPixelForValue(k);
  ctx.save(); ctx.fillStyle = 'rgba(169,179,199,0.06)'; ctx.fillRect(px, top, right - px, bottom - top);
  ctx.fillStyle = '#7A86A0'; ctx.font = '10px Arial'; ctx.textAlign = 'right'; ctx.fillText('Senaryo varsayımı, tahmin değildir', right - 6, bottom - 6); ctx.restore();
} };

function ppfCiz() {
  const D = window.TERMINAL_DATA.ppfBanks;
  // Yalnız "Sepet, zaman içinde" görünümü (Baris, 2026-12-20); sepet serisi yoksa fon bazında çubuk grafik yedek
  if (D.sepet) {
    const s = D.sepet;
    ciz('ppfUsdChart', { type: 'line',
      data: { labels: s.map(p => tarihTR(p.t)), datasets: [
        { label: 'Sepet, USD bazında 52 haftalık getiri', data: s.map(p => p.usd), borderColor: C.gold, backgroundColor: 'rgba(201,168,76,0.12)', fill: 'origin', borderWidth: 2, pointRadius: 0, tension: 0.15 },
        { label: 'Sepet, TL bazında 52 haftalık getiri', data: s.map(p => p.tl), borderColor: C.cyan, borderDash: [5, 4], borderWidth: 1.6, pointRadius: 0, tension: 0.15 } ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${pct(c.parsed.y, 1)}` } } },
        scales: { x: { ticks: { maxTicksLimit: 8, maxRotation: 0 } }, y: yuzdeEksen(0) } } });
    return;
  }
  const ds = [{ label: 'USD bazında 52 haftalık getiri', data: D.usdReturn52W, backgroundColor: C.gold, borderRadius: 2 }];
  if (D.tlReturn52W) ds.push({ label: 'TL bazında 52 haftalık getiri', data: D.tlReturn52W, backgroundColor: C.cyan, borderRadius: 2 });
  const tum = ds.flatMap(d => d.data);
  ciz('ppfUsdChart', { type: 'bar',
    data: { labels: D.labels, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: ds.length > 1 }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${pct(c.parsed.y, 2)}` } } },
      scales: { y: { min: Math.min(0, Math.floor(Math.min(...tum) - 3)), ...yuzdeEksen(0) } } } });
}

function impliedCiz() {
  const D = window.TERMINAL_DATA.impliedYield, M = window.TERMINAL_DATA.meta;
  const yatay = (label, v, renk) => ({ label, data: D.tenors.map(() => v), borderColor: renk, borderDash: [2, 3], borderWidth: 1.2, pointRadius: 0, yAxisID: 'y' });
  const ds = [{ label: `TL mevduat${D.tarih ? ' (' + tarihTR(D.tarih) + ')' : ''}`, data: D.depositPct, borderColor: C.gold, backgroundColor: C.gold, tension: 0.2, pointRadius: 3, borderWidth: 2.2, yAxisID: 'y' }];
  if (D.depositPrevPct) ds.push({ label: `TL mevduat, 4 hafta önce (${tarihTR(D.tarihOnce)})`, data: D.depositPrevPct, borderColor: C.cyan, backgroundColor: C.cyan, borderDash: [5, 4], tension: 0.2, pointRadius: 2.5, borderWidth: 1.8, yAxisID: 'y' });
  ds.push({ ...yatay(`Politika faizi ${pct(M.policyRate)}`, M.policyRate, '#F1F3F8'), borderDash: [8, 4], borderWidth: 1.8 });
  if (M.tlref != null) ds.push({ ...yatay(`TLREF ${pct(M.tlref)}`, M.tlref, C.red), borderDash: [2, 3], borderWidth: 2 });
  if (D.usdPct) ds.push({ label: 'USD mevduat (sağ eksen)', data: D.usdPct, borderColor: C.green, backgroundColor: C.green, tension: 0.2, pointRadius: 3, borderWidth: 2, yAxisID: 'y2' });
  ciz('impliedYieldChart', { type: 'line', data: { labels: D.tenors, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${pct(c.parsed.y, 2)}`,
        afterBody: c => D.farkPct && D.farkPct[c[0].dataIndex] != null ? `TL - USD faiz farkı: ${num(D.farkPct[c[0].dataIndex], 2)} puan` : '' } } },
      scales: { y: yuzdeEksen(0), y2: { display: !!D.usdPct, position: 'right', grid: { drawOnChartArea: false }, ticks: { callback: v => pct(v, 1) } } } } });
}

function fxTabloCiz() {
  const M = window.TERMINAL_DATA.meta;
  const r = (ad, son, gun, gc, not) => `<tr><td><strong>${ad}</strong></td><td class="num">${son}</td><td class="num ${gc}">${gun}</td><td class="num">${not}</td></tr>`;
  const vd = M.vix != null && M.vixPrev != null ? M.vix - M.vixPrev : null;
  $('fxBody').innerHTML =
    r('USD/TL', num(M.usdTl, 4), sPct(M.usdTlChg), '', 'Spot') +
    r('EUR/TL', num(M.eurTl, 4), sPct(M.eurTlChg), '', `Sepet: ${num((M.usdTl + M.eurTl) / 2, 2)}`) +
    r('EUR/USD', num(M.eurUsd, 4), sPct(M.eurUsdChg), '', 'Parite') +
    r('DXY Endeksi', num(M.dxy, 2), sPct(M.dxyChg), '', 'Dolar Endeksi') +
    r('Fed Hedef Aralığı', '%' + M.fedRange, M.fedDecision || '-', M.fedDecision === 'artırım' ? 'warn' : '', `FOMC ${tarihTR(M.fedDate)}`) +
    (bekliyor('abd') ? r('ABD 10Y - 2Y Eğim', '-', '-', '', 'Veri yükleniyor') : r('ABD 10Y - 2Y Eğim', sNum(M.usSlope) + ' bps', M.usSlope >= 0 ? 'Pozitif' : 'Ters', cls(M.usSlope), M.usSlopeDate ? tarihTR(M.usSlopeDate) : 'UST Eğrisi')) +
    r('VIX Volatilite', num(M.vix, 2), vd != null ? sNum(vd, 2) + 'p' : '-', vd > 0 ? 'neg' : vd < 0 ? 'pos' : '', `Önceki: ${num(M.vixPrev, 2)}`);
}

// Güncel eğrinin noktalarına yalnız oran yazılır. Yazı önceki eğrinin ters tarafında durur; dar ekranda sırayla üste ve alta geçer
const zimniOran = { id: 'zimniOran', afterDatasetsDraw(ch) {
  if (!ch.isDatasetVisible(0)) return;
  const { ctx } = ch, dar = ch.width < 520, normal = document.documentElement.classList.contains('tema-normal');
  const v = ch.data.datasets[0].data, o = ch.$zimniOnceki && ch.isDatasetVisible(1) ? ch.data.datasets[1].data : [];
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 3;
  ctx.font = `bold ${dar ? 9.5 : 11.5}px ${Chart.defaults.font.family}`;
  ctx.strokeStyle = normal ? '#FFFFFF' : '#0C1D40'; ctx.fillStyle = normal ? '#1A1A1A' : '#F1F3F8';
  // Önceki eğride o ay yoksa çizginin geçtiği yer komşu iki aydan bulunur
  const onceki = i => {
    let a = i, b = i; while (a >= 0 && o[a] == null) a--; while (b < o.length && o[b] == null) b++;
    if (a < 0 || b >= o.length) return null;
    return a === b ? o[a] : o[a] + (o[b] - o[a]) * (i - a) / (b - a);
  };
  let sira = 0, ust;
  ch.getDatasetMeta(0).data.forEach((p, i) => {
    if (v[i] == null) return;
    if (dar) ust = sira++ % 2 === 0; else { const e = onceki(i); ust = e == null || v[i] >= e; }
    const t = pct(v[i], dar ? 1 : 2), yari = ctx.measureText(t).width / 2;
    // Yazı eksen değerlerinin üstüne binmez, kartın kenarından taşmaz
    const x = Math.min(Math.max(p.x, ch.chartArea.left + yari + (dar ? -9 : 3)), ch.width - yari - 2), y = p.y + (ust || p.y + 20 > ch.chartArea.bottom ? -12 : 13);
    ctx.strokeText(t, x, y); ctx.fillText(t, x, y);
  });
  ctx.restore();
} };

function zimniCiz() {
  const Z = window.TERMINAL_DATA.zimni, M = window.TERMINAL_DATA.meta;
  if (!Z) return;
  // Eksende her ay yer alır; o gün yeterli işlem görmeyen vadede nokta yoktur, çizgi komşu noktaları birleştirir
  const ayNo = v => +v.slice(0, 4) * 12 + +v.slice(5, 7) - 1, ayBul = {};
  Z.noktalar.forEach(p => { ayBul[ayNo(p.vade)] = p; });
  const ilk = ayNo(Z.baslangic_vadesi) + 1, n = Array.from({ length: ayNo(son(Z.noktalar).vade) - ilk + 1 }, (_, i) => ayBul[ilk + i] || null);
  const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const lab = n.map((_, i) => `${AYLAR[(ilk + i) % 12]} ${Math.floor((ilk + i) / 12)}`);
  const yatay = (label, v, renk, dash) => ({ label, data: lab.map(() => v), borderColor: renk, borderDash: dash, borderWidth: 1.8, pointRadius: 0 });
  const ds = [{ label: `Zımni TL faizi (${tarihTR(Z.baslangic_vadesi)} vadesinden itibaren)`, data: n.map(p => p ? p.zimni_tl : null), borderColor: C.gold, backgroundColor: C.gold, borderWidth: 2.4, pointRadius: 3.5, tension: 0.25, spanGaps: true },
    yatay(`Politika faizi ${pct(M.policyRate)}`, M.policyRate, '#F1F3F8', [8, 4])];
  if (M.tlref != null) ds.push(yatay(`TLREF ${pct(M.tlref)}`, M.tlref, C.red, [2, 3]));
  // Önceki eğri: bir ay önceki kayıt; kayıt bir ayı doldurana kadar eldeki en eski kayıt, tarihiyle
  const O = Z.onceki;
  if (O) {
    const gunFark = Math.round((new Date(Z.olusturma_zamani.slice(0, 10)) - new Date(O.tarih)) / 864e5);
    const onceki = {}; Object.entries(O.oranlar).forEach(([v, o]) => { onceki[ayNo(v)] = o; });
    ds.splice(1, 0, { label: `${O.bir_ay ? 'Bir ay önce' : `${gunFark} gün önce`} (${tarihTR(O.tarih)})`, data: n.map((_, i) => onceki[ilk + i] ?? null), borderColor: C.grey, backgroundColor: C.grey, borderDash: [5, 4], borderWidth: 1.8, pointRadius: 2.5, tension: 0.25, spanGaps: true });
  }
  ciz('zimniChart', { type: 'line', data: { labels: lab, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { title: c => `${c[0].label} vadesi${n[c[0].dataIndex] ? ` (${n[c[0].dataIndex].gun} gün)` : ''}`, label: c => `${c.dataset.label}: ${pct(c.parsed.y, 2)}` } } },
      scales: { x: { ticks: { maxRotation: 0 } }, y: { ...yuzdeEksen(1), grace: '8%' } } }, plugins: [{ id: 'zimniOnceki', beforeInit(ch) { ch.$zimniOnceki = !!O; } }, zimniOran] });
  $('zimniSub').textContent = `${Z.baslangic_etiket} kontratı vadesinden başlayan ileri dönemler için, piyasa fiyatlamasının ima ettiği basit yıllık TL faizi. USD faizi: SOFR ${pct(Z.sofr, 2)} (${tarihTR(Z.sofr_tarih)}).`;
  $('zimniNot').textContent = 'Hesaplama: zımni TL faizi = ((F vadeli / F başlangıç) x (1 + SOFR x gün/360) - 1) x 365/gün. F başlangıç en yakın vadeli kontrattır, böylece hesap spot kura bağlı kalmaz. Hacmi 1 milyon TL altındaki kontratlar dışarıda bırakılır; o aylarda nokta yoktur. Kontrat ve kur fiyatları yayımlanmaz. Piyasa fiyatlamasıdır, MacroLenz tahmini değildir.'
    + (O ? ` Kesik çizgi ${tarihTR(O.tarih)} tarihli eğridir${O.bir_ay ? '' : '; günlük kayıt bir ayı doldurduğunda bir ay önceki eğri gösterilir'}.` : '');
}
