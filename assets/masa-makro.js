/* 4. Türkiye detay ve makro masasının kendi grafikleri. Masa ilk açıldığında yüklenir (assets/cekirdek.js MASA). */
function hungerCiz() {
  const D = window.TERMINAL_DATA.hungerWage;
  const seri = (label, data, renk, ek = {}) => ({ label, data, borderColor: renk, backgroundColor: renk, borderWidth: 2.2, pointRadius: 2.4, pointHoverRadius: 5, stepped: 'after', spanGaps: false, ...ek });
  const ds = [seri('Açlık sınırı (Türk-İş, 4 kişilik aile)', D.hungerTl, C.red, { borderDash: [6, 4], borderWidth: 2.6 }), seri('Net asgari ücret', D.minWageTl, '#E9EDF5')];
  if (D.emekliTl) ds.push(seri('En düşük emekli aylığı', D.emekliTl, C.gold));
  if (D.memurTl) ds.push(seri('En düşük memur maaşı (evli, 2 çocuklu)', D.memurTl, C.green));
  ciz('hungerWageChart', { type: 'line',
    data: { labels: D.labels, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { filter: c => c.parsed.y != null, itemSort: (a, b) => b.parsed.y - a.parsed.y, callbacks: { label: c => `${c.dataset.label}: ${num(c.parsed.y, 0)} TL` +
        (c.datasetIndex > 0 && D.hungerTl[c.dataIndex] ? ` (açlık sınırının %${num(c.parsed.y / D.hungerTl[c.dataIndex] * 100, 0)}'i)` : '') } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true } }, y: { ticks: { callback: v => num(v, 0) } } } } });
  SORU.yaz($('hungerWageChart').closest('.panel'), SORU.asgari(SRC.gelir));
}

function miseryCiz() {
  const D = window.TERMINAL_DATA.miseryIndex;
  ciz('miseryIndexChart', { type: 'line',
    data: { labels: D.labels, datasets: [
      { label: 'Barro sefalet endeksi', data: D.indexVal, borderColor: C.red, backgroundColor: 'rgba(217,96,90,0.12)', fill: true, tension: 0.25, pointRadius: 0, borderWidth: 2, yAxisID: 'y' },
      ...(D.redk ? [{ label: 'TÜFE bazlı REDK, 2025=100 (sağ eksen)', data: D.redk, borderColor: C.gold, backgroundColor: C.gold, tension: 0.15, pointRadius: 0, borderWidth: 2.2, yAxisID: 'y2' }] : []) ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: !!D.redk }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${num(c.parsed.y, 1)}` } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } }, y: { position: 'left' },
        y2: { display: !!D.redk, position: 'right', grid: { drawOnChartArea: false } } } } });
  if (D.labels.length) $('miseryTitle').textContent = `Türkiye Barro Sefalet Endeksi ve REDK (Çeyreklik, ${String(D.labels[0]).slice(0, 4)} - ${String(son(D.labels)).slice(0, 4)})`;
}

function twinCiz() {
  const D = window.TERMINAL_DATA.twinDeficit;
  const ds = D.cari && D.butce
    ? [{ label: 'Cari denge', data: D.cari, backgroundColor: 'rgba(127,167,217,0.85)', stack: 's' },
       { label: 'Bütçe dengesi', data: D.butce, backgroundColor: 'rgba(217,96,90,0.8)', stack: 's' },
       { label: 'İkiz denge (toplam)', data: D.pctGdp, type: 'line', borderColor: C.gold2, pointRadius: 0, borderWidth: 1.6 }]
    : [{ label: 'İkiz Açık (% GSYH)', data: D.pctGdp, backgroundColor: 'rgba(217,96,90,0.8)' }];
  ciz('twinDeficitChart', { type: 'bar', data: { labels: D.labels, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: ds.length > 1 }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${pct(c.parsed.y, 1)}` } } },
      scales: { x: { stacked: true, ticks: { maxRotation: 0, autoSkip: true } }, y: { stacked: true, ...yuzdeEksen(0) } } } });
}

function ipCiz() {
  const D = window.TERMINAL_DATA.ipVsGdp, goster = window.TERMINAL_DATA.ayarlar.temsiliPanelleriGoster;
  const ds = [{ label: 'Sanayi Üretimi', data: D.ipIndex, borderColor: C.cyan, tension: 0.2, pointRadius: 2 }];
  if (D.usdGdpCapitaIndex && (D.gdpKaynakli || goster))
    ds.push({ label: 'Kişi Başı USD GSYH' + (D.gdpKaynakli ? '' : ' (varsayılan)'), data: D.usdGdpCapitaIndex, borderColor: C.green, borderDash: D.gdpKaynakli ? undefined : [3, 3], tension: 0.2, pointRadius: 2, spanGaps: true });
  ciz('ipGdpChart', { type: 'line', data: { labels: D.labels, datasets: ds },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${num(c.parsed.y, 1)}` } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
}

function pmiCiz() {
  const D = window.TERMINAL_DATA.pmiSeries;
  ciz('pmiChart', { type: 'line',
    data: { labels: D.labels, datasets: [
      { label: 'İstanbul Sanayi Odası Türkiye İmalat PMI', data: D.turkeyPmi, borderColor: C.gold, tension: 0.2, pointRadius: 2 },
      { label: 'Euro Bölgesi PMI', data: D.euroPmi, borderColor: C.grey, borderDash: [4, 3], tension: 0.2, pointRadius: 2 },
      { label: '50 eşiği', data: D.labels.map(() => 50), borderColor: 'rgba(169,179,199,0.45)', borderWidth: 1, pointRadius: 0 } ] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${num(c.parsed.y, 1)}` } } },
      scales: { x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
}

// Son ayın çubuğunun ucunda yalnız değer yazar (2026-12-24): "48,5". Ay adı göstergede ve alt başlıkta durur.
const pmiSonDeger = { id: 'pmiSonDeger', afterDatasetsDraw(ch) {
  const d = ch.data.datasets[0], c = ch.ctx; if (!d || !ch.isDatasetVisible(0)) return;
  c.save(); c.font = 'bold 10px Arial'; c.textAlign = 'left'; c.textBaseline = 'middle';
  ch.getDatasetMeta(0).data.forEach((b, k) => { 
    if (d.data[k] == null) return;
    const t = num(d.data[k], 1);
    // 50 eşiği çizgisi yazının içinden geçmesin diye arkası panel rengiyle kapatılır
    c.fillStyle = '#0B1C3F'; c.fillRect(b.x + 3, b.y - 6, c.measureText(t).width + 4, 12);
    c.fillStyle = '#F1F3F8'; c.fillText(t, b.x + 5, b.y);
  });
  c.restore();
} };

function pmiSektorCiz() {
  const P = window.TERMINAL_DATA.pmiSektor; if (!P) return;
  const i = P.donemler.length - 1, sirali = [...P.sektorler].sort((a, b) => b.seri[i] - a.seri[i]);
  const ay = t => ayEt(t);
  const enDusuk = Math.min(...sirali.flatMap(s => [s.seri[i], s.seri[i - 1]]).filter(v => v != null));
  // Dar ekranda uzun sektör adları iki satıra bölünür
  const adSatir = ad => { if (window.innerWidth >= 700 || ad.length < 18) return ad; const k = ad.split(' '), n = Math.ceil(k.length / 2); return [k.slice(0, n).join(' '), k.slice(n).join(' ')]; };
  ciz('pmiSektorChart', { type: 'bar',
    data: { labels: sirali.map(s => adSatir(s.ad)), datasets: [
      { label: ay(P.donemler[i]), data: sirali.map(s => s.seri[i]), backgroundColor: sirali.map(s => s.seri[i] >= 50 ? C.green : C.red), borderRadius: 2, barPercentage: 0.75 },
      { label: ay(P.donemler[i - 1]), data: sirali.map(s => s.seri[i - 1]), backgroundColor: 'rgba(127,167,217,0.55)', borderRadius: 2, barPercentage: 0.75 } ] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${num(c.parsed.x, 1)}` } } },
      layout: { padding: { right: 28 } },
      scales: { x: { min: Math.min(35, Math.floor(enDusuk) - 1), max: 60, ticks: { callback: v => num(v, 0) } }, y: { ticks: { autoSkip: false, font: { size: 10 } } } } },
    plugins: [{ id: 'esik50', afterDatasetsDraw(ch) { const x = ch.scales.x.getPixelForValue(50), a = ch.chartArea, c = ch.ctx;
      c.save(); c.strokeStyle = '#F1F3F8'; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(x, a.top); c.lineTo(x, a.bottom); c.stroke();
      c.fillStyle = '#F1F3F8'; c.font = '10px Arial'; c.fillText('50 eşiği', x + 4, a.top - 5); c.restore(); } }, pmiSonDeger] });
  const renk = v => { const d = Math.max(-1, Math.min(1, (v - 50) / 7)); return d >= 0 ? `rgba(76,175,130,${0.18 + 0.7 * d})` : `rgba(217,96,90,${0.18 + 0.7 * -d})`; };
  const son12 = a => a.slice(-12);   // yeni ay eklendiğinde pencere kendiliğinden kayar
  $('pmiIsiTablo').innerHTML = `<thead><tr><th>Sektör</th>${son12(P.donemler).map(t => `<th>${ay(t)}</th>`).join('')}</tr></thead><tbody>` +
    P.sektorler.map(s => `<tr><td>${s.ad}</td>${son12(s.seri).map(v => `<td class="h" style="background:${(window.temaRenk || (x => x))(renk(v))}">${num(v, 1)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  const ust = P.sektorler.filter(s => s.seri[i] >= 50).length;
  $('pmiSektorSub').textContent = `${tarihTR(P.donemler[i])}: ${ust ? `${P.sektorler.length} sektörün ${ust} tanesi 50 eşiğinin üzerinde.` : `${P.sektorler.length} sektörün hiçbiri 50 eşiğinin üzerinde değil.`} Mevsimsellikten arındırılmış; 50 üzeri bir önceki aya göre iyileşme.`;
}
