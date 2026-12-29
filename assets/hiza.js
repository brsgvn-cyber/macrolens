/* Yan yana duran kartların hizası (Baris, 2026-12-27: grafikler dikeyde ve yatayda hep hizalı olmalı).
   Izgara kart kenarlarını zaten eşitler; başlık ve açıklama uzunlukları farklı olduğunda grafikler
   ayrı yüksekliklerde başlıyordu. Aynı satırdaki kartlarda:
     1. panel başlığı bölümleri eşit yükseklik alır (alt çizgileri aynı hizada),
     2. ilk grafik veya tablo aynı yükseklikte başlar,
     3. ilk grafikler aynı yükseklikte olur, böylece alt eksenleri de aynı hizada biter,
     4. komşusundan kısa kalan kartta altta boşluk oluşuyorsa kartın son grafiği o boşluğu doldurur
        (Baris, 2026-12-27). Yalnız tablo olan kart olduğu gibi kalır.
   Tek sütunlu düzende (telefon) hiçbir ek boşluk kalmaz. Yeni kart için ayrıca bir şey yazılmaz. */
(function () {
  const GOVDE = '.chart-wrap, .table-wrap';
  const govde = k => [...k.querySelectorAll(GOVDE)].find(e => e.offsetParent);
  const bas = k => k.classList.contains('panel') ? k.querySelector(':scope > .panel-header') : null;

  // Betiğin verdiği değerleri kaldırır; kartın kendi satır içi yüksekliği geri gelir.
  function sifirla(kart) {
    kart.querySelectorAll('[data-hiza]').forEach(e => {
      e.style.minHeight = ''; e.style.marginTop = '';
      if (e.dataset.hiza !== '-') e.style.height = e.dataset.hiza;
      delete e.dataset.hiza;
    });
  }
  const isaretle = (e, yukseklik) => {
    if (e.dataset.hiza === undefined || yukseklik !== undefined) e.dataset.hiza = yukseklik ?? '-';
  };

  const BOSLUK = 30; // px; bundan küçük boşlukta alt eksenlerin aynı hizada kalması yeğlenir
  function doldur(kart) {
    const grafik = [...kart.querySelectorAll('.chart-wrap')].filter(e => e.offsetParent).pop();
    if (!grafik) return;
    const c = getComputedStyle(kart), dip = kart.getBoundingClientRect().bottom - parseFloat(c.paddingBottom) - parseFloat(c.borderBottomWidth);
    const son = Math.max(...[...kart.children].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(e).marginBottom) || 0)));
    const bos = Math.floor(dip - son);
    if (bos < BOSLUK) return;
    if (grafik.dataset.hiza === undefined || grafik.dataset.hiza === '-') isaretle(grafik, grafik.style.height);
    grafik.style.height = grafik.offsetHeight + bos + 'px';
  }

  function satirlar(izgara) {
    const s = new Map();
    for (const k of izgara.children) {
      if (!k.offsetParent) continue;
      const y = Math.round(k.getBoundingClientRect().top);
      s.set(y, [...(s.get(y) || []), k]);
    }
    return [...s.values()].filter(a => a.length > 1);
  }

  function hizala(izgara) {
    if (!izgara.offsetParent || izgara.querySelector('.buyuk')) return;   // büyütülmüş kart kapanınca yeniden hizalanır
    [...izgara.children].forEach(sifirla);
    for (const kartlar of satirlar(izgara)) {
      const basliklar = kartlar.map(bas).filter(Boolean);
      const enBas = Math.max(0, ...basliklar.map(b => b.offsetHeight));
      basliklar.filter(b => b.offsetHeight < enBas).forEach(b => { isaretle(b); b.style.minHeight = enBas + 'px'; });

      const g = kartlar.map(govde).filter(Boolean);
      if (g.length < 2) { kartlar.forEach(doldur); continue; }
      // İkinci tur: üstteki yazının alt boşluğu eklenen boşlukla iç içe geçtiyse kalan fark kapanır.
      for (let tur = 0; tur < 2; tur++) {
        const ust = g.map(e => e.getBoundingClientRect().top), enUst = Math.max(...ust);
        g.forEach((e, i) => {
          if (enUst - ust[i] < 0.5) return;
          const m = parseFloat(getComputedStyle(e).marginTop) || 0;
          isaretle(e); e.style.marginTop = m + enUst - ust[i] + 'px';
        });
      }
      const grafik = g.filter(e => e.matches('.chart-wrap'));
      const enBoy = Math.max(0, ...grafik.map(e => e.offsetHeight));
      grafik.filter(e => e.offsetHeight < enBoy).forEach(e => { isaretle(e, e.style.height); e.style.height = enBoy + 'px'; });
      kartlar.forEach(doldur);
    }
  }

  let bekleyen = 0;
  const iste = () => { bekleyen ||= requestAnimationFrame(() => { bekleyen = 0; document.querySelectorAll('.grid-12').forEach(hizala); }); };
  const boyut = new ResizeObserver(iste), izlenen = new WeakSet();
  // Kart komşusuna göre uzadığı için yazı değişimi kartın boyunda görünmez; iç bölümler de izlenir.
  function izle() {
    document.querySelectorAll('.grid-12 > *, .grid-12 > * > *').forEach(e => {
      if (!izlenen.has(e)) { izlenen.add(e); boyut.observe(e); }
    });
  }
  function basla() {
    izle();
    new MutationObserver(() => { izle(); iste(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', basla); else basla();
})();
