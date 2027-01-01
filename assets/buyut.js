/* Grafiğe tıklanınca kartı ekranı kaplayacak biçimde büyütür (Baris, 2026-12-29). Bütün masalarda, iki görünümde aynıdır;
   yeni grafik için ayrıca bir şey yazılmaz. Kart taşınmaz, yalnız ekrana sabitlenir: dönem düğmeleri, bilgi kutucuğu ve
   veri güncellemesi büyükken de çalışır. Kapatma: Kapat düğmesi, Esc veya kartın dışı.
   Bilerek indirme düğmesi yoktur: site veri dağıtıcısı değildir, veriyi isteyen kaynakçadaki kaynağa gider. */
(function () {
  let acik = null;
  // Grafik: canvas veya data-buyut işaretli svg (TCMB Ton Monitörü). data-buyut-ac düğmesi kendi kartındaki grafiği büyütür
  const grafBul = t => t instanceof HTMLCanvasElement ? t : t.closest?.('svg[data-buyut]') || t.closest?.('[data-buyut-ac]')?.closest('.panel')?.querySelector('svg[data-buyut]');
  const kartBul = t => t.closest('.workspace .panel, .workspace .klasik.card');
  // Gösterge adına tıklamak seriyi açıp kapatır; büyütme sayılmaz
  function gostergede(tuval, e) {
    const l = window.Chart?.getChart?.(tuval)?.legend; if (!l?.options?.display) return false;
    const k = tuval.getBoundingClientRect(), x = e.clientX - k.left, y = e.clientY - k.top;
    return (l.legendHitBoxes || []).some(h => x >= h.left && x <= h.left + h.width && y >= h.top && y <= h.top + h.height);
  }
  function ac(tuval) {
    const kart = kartBul(tuval); if (!kart || acik) return;
    const kutu = tuval.closest('.chart-wrap') || tuval.parentElement;
    // Kartın yerini aynı boyda boş bir kutu tutar; sayfa kaymaz, komşu kartlar oynamaz
    const yer = document.createElement('div'); yer.className = kart.className.replace(/\b(panel|klasik|card)\b/g, '').trim();
    yer.style.cssText = `height:${kart.offsetHeight}px;grid-column:${getComputedStyle(kart).gridColumn};`; yer.setAttribute('aria-hidden', 'true');
    const perde = document.createElement('div'); perde.className = 'buyuk-perde'; perde.addEventListener('click', kapat);
    const dugme = document.createElement('button'); dugme.type = 'button'; dugme.className = 'buyuk-kapat'; dugme.textContent = 'Kapat'; dugme.addEventListener('click', kapat);
    const eski = ['role', 'aria-modal', 'aria-label'].map(a => [a, kart.getAttribute(a)]);
    acik = { kart, kutu, yer, perde, dugme, tuval, eski, y: scrollY, tasma: document.body.style.overflow, bosluk: document.body.style.paddingRight };
    const cubuk = innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.overflowAnchor = 'none';   // tarayıcı, kart yerine dönerken sayfayı kaydırmasın
    document.body.style.overflow = 'hidden'; if (cubuk > 0) document.body.style.paddingRight = cubuk + 'px';
    kart.before(yer); document.body.append(perde); kart.append(dugme);
    kart.classList.add('buyuk'); kutu.classList.add('buyuk-grafik');
    kart.setAttribute('role', 'dialog'); kart.setAttribute('aria-modal', 'true');
    kart.setAttribute('aria-label', kart.querySelector('.panel-title, .card-title, h2, h3')?.textContent.trim() || 'Büyütülmüş grafik');
    dugme.focus({ preventScroll: true });
// Kartta birden çok grafik varsa tıklanan görünür olsun
    const uzak = kutu.getBoundingClientRect().top - kart.getBoundingClientRect().top;
    if (uzak > kart.clientHeight * 0.4) kart.scrollTop = uzak - 110;
  }
  function kapat(e) {
    if (!acik) return; const a = acik; acik = null; a.don = !/state|hash/.test(e?.type || '');
    a.yer.remove(); a.kart.classList.remove('buyuk'); a.kutu.classList.remove('buyuk-grafik'); a.kart.scrollTop = 0;
    a.eski.forEach(([k, v]) => v === null ? a.kart.removeAttribute(k) : a.kart.setAttribute(k, v));
    a.perde.remove(); a.dugme.remove();
    document.body.style.overflow = a.tasma; document.body.style.paddingRight = a.bosluk;
    a.tuval.focus({ preventScroll: true });
    if (a.don) scrollTo(0, a.y);
    setTimeout(() => { if (!acik) document.documentElement.style.overflowAnchor = ''; }, 600);
  }
  document.addEventListener('click', e => { const g = !acik && grafBul(e.target); if (g && kartBul(g) && !gostergede(g, e)) ac(g); });
  document.addEventListener('keydown', e => {
    if (!acik) { if (e.key === 'Enter' && e.target.matches?.('canvas, svg[data-buyut]') && kartBul(e.target)) { e.preventDefault(); ac(e.target); } return; }
    if (e.key === 'Escape') { e.preventDefault(); kapat(); return; }
    if (e.key !== 'Tab') return;
    const o = [...acik.kart.querySelectorAll('button, a[href], input, select, summary, canvas[tabindex], svg[tabindex]')].filter(x => x.getClientRects().length || x === acik.dugme);
    const ilk = o[0], son = o[o.length - 1], d = document.activeElement;
    if (!acik.kart.contains(d) || (e.shiftKey ? d === ilk : d === son)) { e.preventDefault(); (e.shiftKey ? son : ilk).focus(); }
  });
  window.addEventListener('hashchange', kapat); window.addEventListener('popstate', kapat); window.addEventListener('beforeprint', kapat);
})();
