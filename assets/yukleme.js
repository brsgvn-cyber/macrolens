/* Yükleme altyapısı (2026-12-25): ortak veri katmanı ve görünen grafiğin çizilmesi. Normal ve Terminal görünümü birlikte kullanır.

   1) VERI: her adres sayfa ömrü boyunca bir kez çekilir, isteyen herkese aynı sonuç verilir.
      Yanıt gelmezse arka planda yeniden denenir; yavaş veya bozuk kaynak başka hiçbir şeyi bekletmez.
      Son başarılı yanıt tarayıcıda saklanır (Cache API). Kaynak gecikir veya hata verirse bu kayıt, kayıt tarihiyle gösterilir.
      Tarayıcı önbelleği 'no-cache' ile kullanılır: her açılışta sunucuya sorulur, veri değişmediyse yeniden indirilmez.
   2) GRAFIK: new Chart(...) çağrısı, tuval ekrana yaklaşana kadar bekletilir. Kapalı masadaki veya ekranın çok altındaki
      grafik için iş yapılmaz; verisi eksiltilmez, ekrana yaklaşınca aynı ayarla çizilir. */
(function () {
  const KASA = 'macrolens-veri-v1';
  const YAVAS = 5000;                       // bu süreden sonra kayıtlı veri gösterilir
  const DENEME = [[0, 12000], [1000, 25000], [5000, 45000], [60000, 45000]];   // [bekleme, zaman sınırı] ms
  const uyu = ms => new Promise(z => setTimeout(z, ms));
  const erken = window.ERKEN || {};         // index.html başındaki erken istekler

  async function metinAl(url, ms) {
    const ctl = new AbortController(); let t;
    const sinir = new Promise((_, r) => { t = setTimeout(() => { ctl.abort(); r(new Error(url + ' zaman aşımı')); }, ms); });
    const istek = erken[url] || fetch(url, { cache: 'no-cache', signal: ctl.signal }); delete erken[url];
    const oku = (async () => { const r = await istek; if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return r.text(); })();
    oku.catch(() => {});
    try { return await Promise.race([oku, sinir]); } finally { clearTimeout(t); }
  }
  async function sakla(url, metin) {
    try { await (await caches.open(KASA)).put(url, new Response(metin, { headers: { 'content-type': 'application/json', 'x-alinma': new Date().toISOString() } })); } catch (e) {}
  }
  async function kayitOku(url) {
    try { const r = await (await caches.open(KASA)).match(url); return r ? { veri: JSON.parse(await r.text()), alinma: r.headers.get('x-alinma') } : null; } catch (e) { return null; }
  }

  // durum: 'bekliyor' | 'kayit' (saklanan son başarılı veri gösteriliyor) | 'geldi' | 'hata' (veri de kayıt da yok)
  const D = new Map();
  function calistir(url, k) {
    const bildir = () => k.dinleyen.forEach(f => { try { f(k); } catch (e) { console.warn('[veri]', url, e); } });
    const kayda = async () => {
      if (k.durum !== 'bekliyor') return;
      const x = await kayitOku(url);
      if (k.durum === 'bekliyor' && x) { Object.assign(k, x, { durum: 'kayit' }); bildir(); }
    };
    k.calisiyor = true; k.bildir = bildir;
    const t = setTimeout(kayda, YAVAS);
    (async () => {
      for (let n = 0; n < DENEME.length; n++) {
        await uyu(DENEME[n][0]);
        try {
          const metin = await metinAl(url, DENEME[n][1]), veri = JSON.parse(metin);
          const tam = !k.tam || k.tam(veri);
          if (tam || k.durum !== 'geldi') { Object.assign(k, { veri, durum: 'geldi', alinma: null }); bildir(); }
          if (tam) { setTimeout(() => sakla(url, metin), 1500); break; }
        } catch (e) {
          await kayda();
          // İki deneme de sonuçsuzsa kaynak alınamadı sayılır; denemeler arka planda sürer ve veri gelirse yine çizilir
          if (n >= 1 && k.durum === 'bekliyor') { k.durum = 'hata'; k.hata = e; bildir(); }
        }
      }
      clearTimeout(t); k.calisiyor = false;
    })();
  }
  window.VERI = {
    // geldi(kayıt): veri her değiştiğinde (kayıtlı veri, güncel veri) ve alınamadığında çağrılır. tam(veri): false ise yanıt eksiktir, yeniden istenir
    iste(url, geldi, tam) {
      let k = D.get(url);
      if (!k) { k = { url, durum: 'bekliyor', veri: undefined, dinleyen: [], tam }; D.set(url, k); if (geldi) k.dinleyen.push(geldi); calistir(url, k); return k; }
      if (geldi) { k.dinleyen.push(geldi); if (k.durum !== 'bekliyor') geldi(k); }
      return k;
    },
    durum: url => D.get(url) || null,
    yeniden(url) { const k = D.get(url); if (!k || k.calisiyor) return; if (k.durum === 'hata') k.durum = 'bekliyor'; k.bildir(); calistir(url, k); },
    // Kaynak sayfaların (kaynak/*.html) fetch(...).then(r => r.json()) çağrıları için: ilk kullanılabilir veri
    json: url => new Promise((tamam, ret) => { let bitti = false; window.VERI.iste(url, k => {
      if (bitti || k.durum === 'bekliyor') return; bitti = true; k.veri !== undefined ? tamam(k.veri) : ret(k.hata || new Error(url)); }); })
  };

  /* ---------- Betik modülleri: masa ilk açıldığında bir kez yüklenir ---------- */
  const moduller = new Map();
  window.modulYukle = function (yol) {
    if (!moduller.has(yol)) moduller.set(yol, (async () => {
      for (let n = 0; ; n++) {
        try { await new Promise((z, r) => { const s = document.createElement('script'); s.src = yol; s.onload = z; s.onerror = () => { s.remove(); r(new Error(yol + ' yüklenemedi')); }; document.head.appendChild(s); }); return; }
        catch (e) { if (n >= 2) { moduller.delete(yol); throw e; } await uyu(1000 * (n + 1)); }
      }
    })());
    return moduller.get(yol);
  };

  /* ---------- Görünen grafiğin çizilmesi ---------- */
  const Asil = window.Chart, tutucular = new Map(), cizilmis = new WeakSet();
  class Tutucu {
    constructor(tuval, ayar) { this.canvas = tuval; this.ayar = ayar; this.gercek = null; }
    ciz() {
      if (this.gercek || tutucular.get(this.canvas) !== this) return;
      goz.unobserve(this.canvas);
      try { Asil.getChart(this.canvas)?.destroy(); this.gercek = new Asil(this.canvas, this.ayar); cizilmis.add(this.canvas); } catch (e) { console.warn('[grafik]', this.canvas.id, e); }
    }
    get data() { return (this.gercek || this.ayar).data; }
    get options() { return (this.gercek || this.ayar).options; }
    isDatasetVisible(i) { return this.gercek ? this.gercek.isDatasetVisible(i) : !this.ayar.data.datasets[i]?.hidden; }
    update(...a) { this.gercek?.update(...a); }
    resize(...a) { this.gercek?.resize(...a); }
    destroy() { if (tutucular.get(this.canvas) === this) { tutucular.delete(this.canvas); goz.unobserve(this.canvas); } this.gercek?.destroy(); this.gercek = null; }
  }
  const goz = new IntersectionObserver(g => g.forEach(x => { if (x.isIntersecting) tutucular.get(x.target)?.ciz(); }), { rootMargin: '600px 0px' });
  window.Chart = new Proxy(Asil, { construct(_, [tuval, ayar]) {
    if (!(tuval instanceof HTMLCanvasElement)) return new Asil(tuval, ayar);
    tutucular.get(tuval)?.destroy();
    const t = new Tutucu(tuval, ayar); tutucular.set(tuval, t);
    if (!tuval.hasAttribute('tabindex')) tuval.tabIndex = 0;   // klavyeyle büyütme: Enter (assets/buyut.js)
    // Ekranda duran grafik yenilenirken (dönem düğmesi, geç gelen veri) boş kare görünmesin diye hemen çizilir
    if (cizilmis.has(tuval) && tuval.offsetParent) t.ciz(); else goz.observe(tuval);
    return t;
  } });
  window.GRAFIKLER = () => [...tutucular.values()].filter(t => t.canvas.isConnected);
  // Yazdırma ve PDF'e kaydetme: açık masadaki grafiklerin tümü çizilir
  window.addEventListener('beforeprint', () => window.GRAFIKLER().forEach(t => { if (t.canvas.offsetParent) t.ciz(); }));
})();
