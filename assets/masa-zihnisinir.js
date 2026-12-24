/* =========================================================
   ZİHNİSİNİR: TL Carry / Risk Primi Rejim Sinyali (2026-12-20)
   Veri: data/fx_regime_signal.json (scripts/fx_rejim_sinyali.py). Signal_N = z(Real_Diff) / z(CDS_Ratio), N = 24 veya 36 ay.
   |z(CDS_Ratio)| < 0,25 ise oran tanımsızdır: değer çizilmez, çizgi kesilir. Rejim orandan değil iki bileşenin işaretinden okunur.
   Rejim okumasıdır; kur veya faiz için tahmin, hedef ya da seviye değildir.
   ========================================================= */
const ZS = { veri: null, pencere: '24A' };
const ZS_REJIM = {
  carry_lehine: { ad: 'TL carry lehine', k: 'carry' }, kur_baskisi: { ad: 'Kur baskısı / stres', k: 'baski' },
  ikisi_yuksek: { ad: 'Reel fark ve risk primi birlikte yüksek', k: 'notr' }, ikisi_dusuk: { ad: 'Reel fark ve risk primi birlikte düşük', k: 'notr' },
  notr: { ad: 'Nötr: reel faiz farkı ortalamasına yakın', k: 'notr' }, tanimsiz: { ad: 'Sinyal tanımsız: CDS oranı ortalamasına çok yakın', k: 'notr' }
};
const zsIsaretli = v => (v == null || isNaN(v)) ? '-' : (v > 0 ? '+' : v < 0 ? '-' : '') + num(Math.abs(v), 2);
const zsSigma = v => (v == null || isNaN(v)) ? '-' : zsIsaretli(v) + 'σ';
const ZS_SIKLIK = { haftalik: 'Haftalık', gunluk: 'Günlük', aylik: 'Aylık' };

// Rejim dönemleri zemin rengiyle (yeşil: carry lehine, kırmızı: kur baskısı, gri: sinyal tanımsız ya da veri eksik); 0 ve ±1 referans çizgileri
const ZS_ZEMIN = { carry_lehine: 'rgba(76,175,130,0.10)', kur_baskisi: 'rgba(217,96,90,0.10)', tanimsiz: 'rgba(169,179,199,0.35)', veri: 'rgba(169,179,199,0.35)' };
const zsBantlar = { id: 'zsBantlar', beforeDatasetsDraw(ch) {
  const { ctx, chartArea: a, scales: { x, y } } = ch; if (!a || !y) return;
  const rj = ch.config.options.zsRejimler || [], n = rj.length;
  ctx.save();
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && rj[j + 1] === rj[i]) j++;
    if (ZS_ZEMIN[rj[i]]) {
      const sol = i ? (x.getPixelForValue(i - 1) + x.getPixelForValue(i)) / 2 : a.left, sag = j < n - 1 ? (x.getPixelForValue(j) + x.getPixelForValue(j + 1)) / 2 : a.right;
      ctx.fillStyle = ZS_ZEMIN[rj[i]]; ctx.fillRect(sol, a.top, sag - sol, a.bottom - a.top);
    }
    i = j + 1;
  }
  [[0, 'rgba(169,179,199,0.75)', []], [1, 'rgba(169,179,199,0.40)', [2, 3]], [-1, 'rgba(169,179,199,0.40)', [2, 3]]].forEach(([v, r, d]) => {
    if (v < y.min || v > y.max) return;
    const py = y.getPixelForValue(v);
    ctx.strokeStyle = r; ctx.lineWidth = 1; ctx.setLineDash(d); ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
  });
  ctx.setLineDash([]); ctx.restore();
} };
// Sağ eksende son USD/TL değeri etiketi (gerçekleşmiş kur, kaynaklı)
const zsSonEtiket = { id: 'zsSonEtiket', afterDatasetsDraw(ch) {
  const ds = ch.data.datasets[1], meta = ch.getDatasetMeta(1); if (!ds || meta.hidden) return;
  let i = ds.data.length - 1; while (i >= 0 && ds.data[i] == null) i--; if (i < 0) return;
  const pt = meta.data[i]; if (!pt) return;
  const { ctx, chartArea: a } = ch, t = num(ds.data[i], 2);
  ctx.save(); ctx.font = 'bold 10px Arial'; const w = ctx.measureText(t).width + 8;
  const x = Math.min(pt.x + 4, a.right - w), yy = Math.max(a.top, Math.min(a.bottom - 14, pt.y - 7));
  ctx.fillStyle = '#7FA7D9'; ctx.fillRect(x, yy, w, 14); ctx.fillStyle = '#060D1E'; ctx.fillText(t, x + 4, yy + 10.5); ctx.restore();
} };

function zsCiz() {
  const D = ZS.veri, P = ZS.pencere, k = 'signal_' + P.replace('A', '');
  const ek = P.replace('A', ''), zr = 'z_real_' + ek, zc = 'z_cds_' + ek;
  const tum = (D?.seri || []), ilkI = tum.findIndex(r => r[zr] != null && r[zc] != null);
  const satir = ilkI < 0 ? [] : tum.slice(ilkI);   // ısınma sonrası; tanımsız ve eksik noktalar çizgide boşluk olarak kalır
  const bos = $('zsBos');
  document.querySelectorAll('[data-zs-pencere]').forEach(b => b.classList.toggle('active', b.dataset.zsPencere === P));
  if (satir.length < 12) {
    if (CH.zsRejimChart) { CH.zsRejimChart.destroy(); delete CH.zsRejimChart; }
    bos.classList.add('on'); bos.textContent = D ? `${P} penceresi için veri hazırlanıyor` : 'Veri hazırlanıyor';
    $('zsOzet').innerHTML = '<span class="zs-rozet">Veri hazırlanıyor</span>';
    return;
  }
  bos.classList.remove('on');
  const M = D.meta, sonS = satir[satir.length - 1];
  const zsDurum = r => r['neden_' + ek] === 'veri' ? 'veri' : r['rejim_' + ek];
  const rj = ZS_REJIM[zsDurum(sonS)] || { ad: 'Veri eksik, sinyal hesaplanamadı', k: 'notr' };
  const deger = r => r[k] != null ? zsIsaretli(r[k]) : 'tanımsız';
  const pencereBilgi = M.pencereler?.[P] || {};
  $('zsOzet').innerHTML = `<span class="zs-rozet ${rj.k}">Sinyal ${deger(sonS)} · ${rj.ad}</span>`
    + `<span class="zs-rozet ince">Reel fark z: ${zsSigma(sonS[zr])} · CDS oranı z: ${zsSigma(sonS[zc])}</span>`
    + `<span class="zs-rozet ince">Son gözlem: ${tarihTR(sonS.date)}</span>`
    + `<span class="zs-rozet ince">${ZS_SIKLIK[M.siklik] || M.siklik} · ${P} kayan pencere (${pencereBilgi.gozlem || '-'} gözlem)</span>`
    + (sonS.is_cds_proxy ? '<span class="zs-rozet proxy" title="Son noktada ABD veya Türkiye CDS değeri 7 günden eski ya da donuk">CDS PROXY</span>' : '');
  const etiket = satir.map(r => r.date);
  const ipAy = t => { const p = t.split('-'); return `${AY[+p[1] - 1]} ${p[0].slice(2)}`; };
  const sig = satir.map(r => r[k]);
  const proxy = i => satir[i]?.is_cds_proxy;
  const dolu = sig.filter(v => v != null), alt = Math.floor(Math.min(-1, ...dolu)) - 0.5, ust = Math.ceil(Math.max(1, ...dolu)) + 0.5;
  const yalniz = i => sig[i] != null && sig[i - 1] == null && sig[i + 1] == null;   // iki boşluk arasında kalan tek nokta görünür olsun
  ciz('zsRejimChart', {
    type: 'line',
    data: { labels: etiket, datasets: [
      { label: `Rejim sinyali (${P}, oran)`, data: sig, yAxisID: 'y', borderColor: '#C9A84C', borderWidth: 2, tension: 0.15, spanGaps: false,
        pointRadius: ctx => yalniz(ctx.dataIndex) ? 2 : 0, pointHoverRadius: 4, pointBackgroundColor: '#C9A84C', pointBorderColor: '#C9A84C',
        segment: { borderDash: c => (proxy(c.p0DataIndex) || proxy(c.p1DataIndex)) ? [4, 3] : undefined } },
      { label: 'USD/TL (sağ eksen)', data: satir.map(r => r.usdtry), yAxisID: 'y1', borderColor: '#7FA7D9', borderWidth: 1.4, pointRadius: 0, pointHoverRadius: 3, tension: 0.1 }
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, zsRejimler: satir.map(zsDurum),
      scales: {
        x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 9, callback: function (v) { return ipAy(this.getLabelForValue(v)); } }, grid: { display: false } },
        y: { position: 'left', min: alt, max: ust, ticks: { callback: v => Number.isInteger(v) ? (v > 0 ? '+' : v < 0 ? '-' : '') + num(Math.abs(v), 0) : null }, title: { display: true, text: 'Sinyal (oran)' } },
        y1: { position: 'right', grid: { display: false }, ticks: { callback: v => num(v, 0) }, title: { display: true, text: 'USD/TL' } }
      },
      plugins: {
        legend: { labels: { usePointStyle: false } },
        tooltip: { callbacks: {
          title: it => tarihTR(it[0].label),
          label: () => null,
          afterBody: it => {
            const r = satir[it[0].dataIndex]; if (!r) return [];
            const z = ZS_REJIM[zsDurum(r)];
            return [`Sinyal (${P}): ${deger(r)} · ${z ? z.ad : 'Veri eksik'}`, `Reel fark z: ${zsSigma(r[zr])} / CDS oranı z: ${zsSigma(r[zc])}`, `USD/TL: ${num(r.usdtry, 4)}`,
              `Reel faiz farkı (TR - ABD): ${sNum(r.real_diff, 2)} puan`,
              `CDS oranı (TR / ABD 5Y): ${r.cds_ratio != null ? num(r.cds_ratio, 2) : '-'}  (${num(r.cds_tr, 0)} / ${r.cds_us != null ? num(r.cds_us, 1) : '-'} bp)`]
              .concat(r.is_cds_proxy ? ['CDS proxy: ABD veya TR CDS değeri eski ya da donuk'] : []);
          }
        } }
      }
    },
    plugins: [zsBantlar, zsSonEtiket]
  });
  const g = M.girdi_son || {};
  $('zsNot').innerHTML = [
    `<b>Okuma:</b> Sinyal, reel faiz farkının kendi geçmişinden sapmasının risk primindeki (CDS oranı) sapmaya oranıdır. Mutlak değer 1'in üzerindeyse reel faiz farkındaki, altındaysa risk primindeki sapma daha belirgindir. Oranın işareti tek başına rejimi göstermez: eksi sinyal hem güçlü reel fark ve düşük risk primiyle (TL carry lehine) hem zayıf reel fark ve yüksek risk primiyle (kur baskısı / stres) oluşur. Bu yüzden rejim iki bileşenin işaretinden okunur ve zeminde renkle gösterilir. Bu bir rejim okumasıdır; kur veya faiz için tahmin, hedef ya da seviye değildir.`,
    `<b>Yöntem:</b> Türkiye reel faizi = TCMB politika faizi - TÜFE yıllık; ABD reel faizi = Fed hedef aralığı orta noktası - ABD TÜFE yıllık; Real_Diff = fark. CDS_Ratio = Türkiye 5Y CDS / ABD 5Y CDS. Her ikisinin ${P === '36A' ? '36' : '24'} aylık kayan z-skoru alınır; Signal = z(Real_Diff) / z(CDS_Ratio). Payda sıfıra çok yakınken (-0,25 ile +0,25 arası) oran tanımsız sayılır; değer çizilmez, çizgi kesilir ve zemin gri olur (bu pencerede ${pencereBilgi.payda_tanimsiz ?? '-'} gözlem). İlk ${P === '36A' ? '36' : '24'} ay ısınma penceresidir, sinyal üretilmez. TÜFE verisi yayımlandığı günden (ayın 3'ü), ABD TÜFE ayın 15'inden itibaren kullanılır; arada son yayımlanan değer taşınır. Kesikli çizgi: ABD veya Türkiye CDS değeri 7 günden eski ya da donuk (CDS proxy).`,
    `<b>Kaynak:</b> TCMB (politika faizi, EVDS USD/TL), TÜİK (TÜFE), FRED (Fed hedef aralığı, ABD TÜFE), worldgovernmentbonds.com (5Y CDS geçmişi). Son girdiler: TÜFE ${tarihTR(g.tufe_ay)}, ABD TÜFE ${tarihTR(g.abd_tufe_ay)}, CDS ${tarihTR(g.cds_tr)}. MacroLenz hesaplaması.`
  ].map(t => `<p>${t}</p>`).join('');
}
function zsYukle(veri) { ZS.veri = veri || null; zsCiz(); }
document.querySelectorAll('[data-zs-pencere]').forEach(b => b.addEventListener('click', () => { ZS.pencere = b.dataset.zsPencere; zsCiz(); }));
