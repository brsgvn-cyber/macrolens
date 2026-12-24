/* =========================================================
   YALIN GRAFİK DİLİ (2026-12-24)
   Çizgi grafikleri siyah ve gri tonlarla, düz, kesikli ve noktalı çizgilerle gösterir; seri adı ve son değer
   çizginin ucuna yazılır. Yalnız YALIN listesindeki tuvallere uygulanır; veri, eksen ve kaynak notları değişmez.
   YENİ GRAFİK: tuval kimliği ve seri sırasıyla kısa adlar listeye eklenir.
     seriler: çizginin ucunda yazan adlar (veri setleriyle aynı sıra) · yaz: son değerin biçimi
   ========================================================= */
(function () {
  const sayi = (v, d) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const yuzde = v => (v < 0 ? '-%' : '%') + sayi(Math.abs(v), 2);
  const YALIN = {
    chartTrfaiz: { seriler: ['Politika faizi', '2Y tahvil', 'Ticari kredi'], yaz: yuzde },
    realYieldPathChart: { seriler: ['10Y tahvil', 'Yıllık TÜFE'], yaz: yuzde },
    miseryIndexChart: { seriler: ['Barro endeksi', 'REDK (sağ)'], yaz: v => sayi(v, 1) }
  };
  const NORMAL = document.documentElement.classList.contains('tema-normal');
  // Bu tonlar assets/klasik.js renk eşlemelerinde yer almaz; iki temada da olduğu gibi çizilir
  const TON = NORMAL ? ['#1A1A1A', '#5C5C5C', '#8A8A8A'] : ['#F1F3F8', '#A9B3C7', '#7A86A0'];
  const YAZI = NORMAL ? ['#1A1A1A', '#5C5C5C', '#6E6E6E'] : ['#F1F3F8', '#A9B3C7', '#95A0B8'];
  const IZGARA = NORMAL ? 'rgba(0,0,0,0.06)' : 'rgba(200,210,230,0.08)';
  const CIZGI = [[], [7, 4], [2, 3]];
  const KALINLIK = [2.2, 1.9, 2];
  const DAR = 520;   // bu genişliğin altında adlar göstergede kalır, uçta yalnız son değer yazar

  const ayar = ch => YALIN[ch.canvas && ch.canvas.id];
  const boyut = ch => ch.options?.font?.size || Chart.defaults.font.size;
  const font = (ch, kalin) => `${kalin ? 'bold ' : ''}${boyut(ch)}px ${Chart.defaults.font.family}`;
  const sonIndis = d => { let i = d.length - 1; while (i >= 0 && (d[i] == null || isNaN(d[i]))) i--; return i; };
  function satirlar(ch, A) {
    const dar = ch.width < DAR;
    return ch.data.datasets.map((d, n) => {
      const i = sonIndis(d.data); if (i < 0 || !A.seriler[n]) return null;
      return { n, i, metin: dar ? [A.yaz(d.data[i])] : [A.seriler[n], A.yaz(d.data[i])] };
    }).filter(Boolean);
  }
  function uygula(ch) {
    const A = ayar(ch); if (!A) return;
    ch.data.datasets.forEach((d, n) => Object.assign(d, { borderColor: TON[n % 3], backgroundColor: TON[n % 3], borderDash: CIZGI[n % 3], borderWidth: KALINLIK[n % 3], fill: false, pointRadius: 0 }));
    const o = ch.config.options, dar = ch.width < DAR;
    ch.ctx.save();
    let en = 0;
    satirlar(ch, A).forEach(s => s.metin.forEach((t, k) => { ch.ctx.font = font(ch, k === s.metin.length - 1); en = Math.max(en, ch.ctx.measureText(t).width); }));
    ch.ctx.restore();
    o.layout = { ...o.layout, padding: { top: 8, right: Math.ceil(en) + 12 } };
    o.plugins = o.plugins || {};
    const L = o.plugins.legend = { ...o.plugins.legend };
    L.display = dar && ch.data.datasets.length > 1;
    L.labels = { ...L.labels, usePointStyle: true, pointStyle: 'line', pointStyleWidth: 26 };
    for (const [ad, e] of Object.entries(o.scales || {})) {
      e.grid = { ...e.grid, color: IZGARA, drawTicks: false, ...(ad === 'x' ? { display: false } : {}) };
      e.border = { ...e.border, display: ad === 'x', color: NORMAL ? '#B8B8B8' : '#3A4A6E' };
      e.ticks = { ...e.ticks, padding: 6 };
    }
  }
  Chart.register({
    id: 'yalin',
    beforeInit: uygula,
    resize: uygula,
    afterDatasetsDraw(ch) {
      const A = ayar(ch); if (!A) return;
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
        ctx.beginPath(); ctx.arc(e.px, e.py, 2.6, 0, 2 * Math.PI); ctx.fillStyle = TON[e.n % 3]; ctx.fill();
        ctx.fillStyle = YAZI[e.n % 3];
        e.metin.forEach((t, k) => { ctx.font = font(ch, k === e.metin.length - 1); ctx.fillText(t, x, e.y - e.h / 2 + sat * (k + 0.5)); });
      });
      ctx.restore();
    }
  });
})();
