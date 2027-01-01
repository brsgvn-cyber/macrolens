/* =========================================================
   KAYNAK KART KÖPRÜSÜ (Normal ve Terminal görünümü, 2026-12-17)
   Sitenin tek içerik sayfası kökteki index.html'dir; Normal görünüm (/) ve Terminal
   görünümü (/terminal) aynı sayfayı açar, yalnız tema (renk, yazı tipi, düzen) değişir.
   kaynak/ klasöründeki sayfalar (ozet, ana, turkiye, kurumsal) grafik kaynak modülleridir:
   kartların HTML'i, stilleri ve grafik kodu oradan okunur, kod kopyalanmaz. Sayfa, kartının bulunduğu masa ilk
   açıldığında bir kez okunur (assets/cekirdek.js MASA); ilk açılışta yalnız ozet.html gelir (2026-12-25).
   YENİ GRAFİK: kaynak sayfaya kart olarak eklenir ve aşağıdaki YERLESIM'e bir satır yazılır
   (kart kimliği, masa, sütun genişliği). Satırı olmayan kart görünmez alanda kalır.
   Terminal temasında açık renkli kaynak grafik renkleri tuval düzeyinde koyu temaya,
   Normal temada terminalin koyu renkli kendi grafikleri açık temaya çevrilir.
   ========================================================= */
(function () {
  // Kart yerleşimi: kartı bulmak için kart içindeki bir eleman kimliği, hedef masa ve sütun genişliği.
  // Aynı sırayla eklenir. Masada olmayan kartlar görünmez bir alana konur (sayfa betiklerinin çalışması için).
  const YERLESIM = {
    'ozet.html': [['card-ozet', 'alm', 12, 'bas'], ['card-nabiz', 'alm', 12]],
    'ana.html': [
      ['tbl-mb', 'faiz', 12, 'bas'],
      ['card-metod-kaynak', 'metod', 6], ['card-metod-tanim', 'metod', 6],
      ['chartTrfaiz', 'faiz', 12], ['chartPrime', 'faiz', 6], ['chartEuro', 'faiz', 6],
      ['chartPolTufe', 'faiz', 12], ['chartUst', 'faiz', 6], ['chartFed10', 'faiz', 6], ['chartTahvilTufe', 'faiz', 12],
      ['chartCds', 'fx', 6, 'bas'], ['chartVix', 'fx', 6, 'bas'], ['chartRedk', 'fx', 12], ['chartYab', 'fx', 12],
      ['chartRezervH', 'tcmb', 8], ['chartRezervIthalat', 'tcmb', 4], ['chartFyGsyh', 'macro', 12], ['chartBeklenti', 'macro', 6],
      ['chartM2', 'macro', 12],
      ['chartTurev', 'corp', 12]
    ],
    'turkiye.html': [['tbl-pka', 'macro', 12, 'once:chartBeklenti'], ['ch-bg-enf', 'macro', 12, 'once:chartBeklenti'], ['ch-anket-tahvil', 'macro', 12, 'once:chartBeklenti'], ['ch-yorunge', 'macro', 6, 'once:chartM2'], ['ch-butceissizlik', 'macro', 12, 'once:chartM2'], ['ch-tahvilanket', 'macro', 12, 'once:chartM2'], ['ch-konutkart', 'macro', 12, 'once:chartM2'], ['ch-reelkur', 'macro', 12], ['ch-navlun', 'macro', 12], ['ch-birimdeger', 'macro', 12],
      // TCMB Bilanço sekmesi (2026-12-19): akış bileşeni (KPI, diyagram, Δ1H/Δ1A/Δ1Y tablosu; 2026-12-20) ve iki grafik brüt rezerv grafiklerinden önce, net rezerv şelalesi sonda
      ['tbl-tcmb-akis', 'tcmb', 12, 'once:chartRezervH'], ['ch-tcmb-selale', 'tcmb', 6, 'once:chartRezervH'], ['ch-tcmb-ndv', 'tcmb', 6, 'once:chartRezervH'], ['ch-tcmb-nur', 'tcmb', 12]],
    'kurumsal.html': [['ch-npl', 'corp', 6, 'once:chartTurev'], ['ch-rk', 'corp', 6, 'once:chartTurev'], ['ch-fd', 'corp', 6, 'once:chartTurev'], ['ch-ml', 'corp', 6, 'once:chartTurev'], ['ch-mv', 'corp', 12]]
  };

  /* ---------- Renk çevirisi: klasik (açık zemin) renkler koyu zemine ---------- */
  const RENK = {
    '#0b1c3f': '#e9edf5', '#1a2e57': '#7fa7d9', '#5e6678': '#a9b3c7', '#eeebe3': 'rgba(28,49,96,0.75)', '#e4e1d8': '#1c3160',
    '#b0413e': '#d9605a', '#b3403a': '#d9605a', '#2e7d5b': '#4caf82', '#8c7330': '#e3cb82', '#fff': '#0b1c3f', '#ffffff': '#0b1c3f',
    '#fafaf7': '#12264d', '#1b2333': '#f1f3f8', '#9aa0ae': '#8a96b0',
    'rgba(11,28,63,0.12)': 'rgba(233,237,245,0.10)', 'rgba(11,28,63,0.75)': 'rgba(233,237,245,0.70)', 'rgba(11,28,63,0.08)': 'rgba(233,237,245,0.07)',
    'rgba(94,102,120,0.10)': 'rgba(169,179,199,0.12)', 'rgba(94,102,120,0.35)': 'rgba(169,179,199,0.40)'
  };
  // Aynı tonun saydam sürümleri: lacivert açık renge, beyaz ve krem zemin lacivert zemine (saydamlık korunur)
  const SAYDAM = { '11,28,63': '233,237,245', '250,250,247': '11,28,63', '255,255,255': '11,28,63', '26,46,87': '127,167,217' };
  const cevir = v => {
    if (typeof v !== 'string') return v;
    const k = v.replace(/\s+/g, '').toLowerCase();
    if (RENK[k]) return RENK[k];
    const m = k.match(/^rgba\((\d+,\d+,\d+),([\d.]+)\)$/);
    if (m && SAYDAM[m[1]] && !(m[1] === '255,255,255' && +m[2] < 0.1)) return `rgba(${SAYDAM[m[1]]},${m[2]})`;
    return v;
  };
  /* ---------- Normal tema: terminalin koyu renkli kendi grafikleri açık zemine ---------- */
  const NORMAL = document.documentElement.classList.contains('tema-normal');
  const ACIK = {
    '#c9a84c': '#A8892F', '#e3cb82': '#8C7330', '#7fa7d9': '#2F5D9E', '#4caf82': '#2E7D5B', '#d9605a': '#B0413E',
    '#7a86a0': '#5E6678', '#9c8fd9': '#6A5AAE', '#f1f3f8': '#0B1C3F', '#e9edf5': '#0B1C3F', '#a9b3c7': '#4A5368',
    '#c5cfe3': '#1A2E57', '#0b1c3f': '#FFFFFF', '#12264d': '#F4F2EC', '#060d1e': '#FFFFFF',
    'rgba(28,49,96,0.75)': 'rgba(11,28,63,0.10)', 'rgba(28,49,96,0.6)': 'rgba(11,28,63,0.10)', 'rgba(6,13,30,0.85)': 'rgba(255,255,255,0.94)'
  };
  const ACIK_SAYDAM = { '217,96,90': '176,65,62', '76,175,130': '46,125,91', '201,168,76': '168,137,47', '127,167,217': '47,93,158', '169,179,199': '94,102,120', '233,237,245': '11,28,63', '156,143,217': '106,90,174' };
  const acikCevir = v => {
    if (typeof v !== 'string') return v;
    const k = v.replace(/\s+/g, '').toLowerCase();
    if (ACIK[k]) return ACIK[k];
    const m = k.match(/^rgba\((\d+,\d+,\d+),([\d.]+)\)$/);
    if (m && ACIK_SAYDAM[m[1]]) return `rgba(${ACIK_SAYDAM[m[1]]},${m[2]})`;
    return v;
  };
  window.temaRenk = v => NORMAL ? acikCevir(v) : v;   // HTML içinde üretilen renkler için
  const C2D = CanvasRenderingContext2D.prototype;
  const tuvalBelleği = new WeakMap();
  const klasikTuval = c => {
    if (!c || !c.isConnected) return false;
    let v = tuvalBelleği.get(c); if (v === undefined) { v = !!(c.closest && c.closest('.klasik, #klasikSink')); tuvalBelleği.set(c, v); }
    return v;
  };
  // Bilgi kutucuğu (koyu gri zemin, beyaz yazı #FEFEFE) iki temada da aynı kalır; bu renkler eşlemelerde yoktur
  for (const ozellik of ['fillStyle', 'strokeStyle']) {
    const d = Object.getOwnPropertyDescriptor(C2D, ozellik);
    // Terminal temasında yalnız kaynak kartlardaki tuvaller koyuya, Normal temada yalnız terminalin kendi tuvalleri açığa çevrilir
    if (d && d.set) Object.defineProperty(C2D, ozellik, { configurable: true, enumerable: d.enumerable, get: d.get, set(v) {
      const kl = klasikTuval(this.canvas);
      d.set.call(this, NORMAL ? (kl ? v : acikCevir(v)) : (kl ? cevir(v) : v));
    } });
  }
  // Normal temada tüm grafik yazıları Times New Roman (boyut ve kalınlık korunur)
  if (NORMAL) {
    const f = Object.getOwnPropertyDescriptor(C2D, 'font');
    if (f && f.set) Object.defineProperty(C2D, 'font', { configurable: true, enumerable: f.enumerable, get: f.get, set(v) {
      f.set.call(this, typeof v === 'string' ? v.replace(/(\d+(?:\.\d+)?px)(\s*\/\s*[\d.]+\w*)?\s+.+$/, '$1 "Times New Roman", Times, serif') : v);
    } });
  }

  /* ---------- Stil: klasik sayfanın kart stilleri sayfa sınıfı altında, koyu değişkenlerle ---------- */
  const DISLA = /^(:root|html|body|\*|header|footer|main|a)(\b|$|:)|\.(hero|nav|logo|head-|bolum|foot|yasal|refresh|sec-|summary|guncel)/;
  function stilEkle(css, kapsam) {
    let sheet; try { sheet = new CSSStyleSheet(); sheet.replaceSync(css); } catch (e) { return; }
    const out = [];
    const isle = (kurallar, sar) => {
      for (const r of kurallar) {
        if (r.type === 1) {
          const sec = r.selectorText.split(',').map(s => s.trim()).filter(s => !DISLA.test(s)).map(s => `.${kapsam} ${s}, .${kapsam}${s.startsWith('.card') ? s : '.__yok'}`);
          if (!sec.length) continue;
          // CSSOM renkleri rgb(...) olarak verir; önce onaltılık karşılığına çevrilip eşlenir
          const hex = m => { const x = m.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/); return x ? '#' + x.slice(1).map(n => (+n).toString(16).padStart(2, '0')).join('') : m; };
          let govde = r.style.cssText.replace(/#[0-9a-fA-F]{3,6}\b|rgba?\([^)]*\)/g, m => { const h = hex(m), c = NORMAL ? h : cevir(h); return c === h ? m : c; });
          out.push(sar(`${sec.join(', ')} { ${govde} }`));
        } else if (r.type === 4) {
          isle(r.cssRules, x => sar(`@media ${r.conditionText || r.media.mediaText} { ${x} }`));
        }
      }
    };
    isle(sheet.cssRules, x => x);
    const st = document.createElement('style'); st.textContent = out.join('\n'); document.head.appendChild(st);
  }

  /* ---------- Yardımcılar ---------- */
  const sink = () => { let s = document.getElementById('klasikSink'); if (!s) { s = document.createElement('div'); s.id = 'klasikSink'; s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;left:-99999px;top:0;width:900px;height:0;overflow:hidden;'; document.body.appendChild(s); } return s; };
  function kimlikleriTamamla(kod, kok) {
    // Betiğin aradığı ama taşınmamış elemanlar (sayfa başlığı, güncellik satırı vb.) görünmez alanda boş eleman olarak oluşturulur
    const ids = new Set([...kod.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]));
    for (const id of ids) if (!document.getElementById(id)) { const d = document.createElement('div'); d.id = id; kok.appendChild(d); }
  }

  /* ---------- Kaynak sayfaların okunması: her dosya bir kez, hata olursa yeniden denenir ---------- */
  const metinler = new Map(), erken = window.ERKEN || {};
  function metin(url) {
    if (!metinler.has(url)) metinler.set(url, (async () => {
      for (let n = 0; ; n++) {
        try {
          const istek = erken[url] || fetch(url, { cache: 'no-cache' }); delete erken[url];
          const r = await istek; if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return await r.text();
        } catch (e) { if (n >= 2) { metinler.delete(url); throw e; } await new Promise(z => setTimeout(z, 1000 * (n + 1))); }
      }
    })());
    return metinler.get(url);
  }
  const stilli = new Set();
  const kapsamAdi = sayfa => 'kl-' + (sayfa === 'ana.html' || sayfa === 'ozet.html' ? 'index' : sayfa.replace('.html', ''));

  // Sayfayı okur, stilini ekler, kartlarını masalara koyar ve betiğini metin olarak döndürür. Kart zaten yerindeyse yenisiyle değiştirilir.
  async function sayfaKur(sayfa) {
    const doc = new DOMParser().parseFromString(await metin('/kaynak/' + sayfa), 'text/html');
    const yerel = (sec, oz) => [...doc.querySelectorAll(sec)].map(x => x.getAttribute(oz));
    const [stiller, betikler] = await Promise.all([Promise.all(yerel('link[rel="stylesheet"][href^="/kaynak/"]', 'href').map(metin)), Promise.all(yerel('script[src^="/kaynak/"]', 'src').map(metin))]);
    const kapsam = kapsamAdi(sayfa);
    if (!stilli.has(kapsam)) { stilli.add(kapsam); stilEkle([...stiller, ...[...doc.querySelectorAll('style')].map(s => s.textContent)].join('\n'), kapsam); }
    // Bu sayfanın kartları ana.html kartlarına göre sıralanır; önce onların yerleşmesi beklenir
    for (const o of ONCE[sayfa] || []) await window.klasikSayfa(o);
    const kartlar = [...doc.querySelectorAll('main .card')];
    const yerlesen = new Set();
    for (const [anahtar, masa, col, konum] of YERLESIM[sayfa]) {
      const el = doc.getElementById(anahtar); const kart = el && el.closest('.card');
      const hedef = document.querySelector(`#desk-${masa} .grid-12`);
      if (!kart || !hedef || yerlesen.has(kart)) continue;
      yerlesen.add(kart);
      const k = document.importNode(kart, true);
      k.classList.add('klasik', kapsam, 'col-' + col);
      k.dataset.klasik = anahtar;
      if (konum === 'bas') k.classList.add('kl-bas');
      const eski = hedef.querySelector(`:scope > [data-klasik="${anahtar}"]`);
      // 'bas': masanın başına (önceki 'bas' kartlarından sonra), diğerleri sona
      if (eski) eski.replaceWith(k);
      else if (konum === 'bas') hedef.insertBefore(k, hedef.querySelector(':scope > :not(.kl-bas)'));
      else if (konum && konum.startsWith('once:')) { const ref = hedef.querySelector(`[data-klasik="${konum.slice(5)}"]`); hedef.insertBefore(k, ref || null); }
      else hedef.appendChild(k);
    }
    // Masada olmayan kartlar görünmez alana (betik bu elemanlara yazar)
    const s = sink();
    s.querySelectorAll(`[data-sayfa="${sayfa}"]`).forEach(x => x.remove());
    for (const kart of kartlar) if (!yerlesen.has(kart)) { const k = document.importNode(kart, true); k.classList.add(kapsam); k.dataset.sayfa = sayfa; s.appendChild(k); }
    const kod = [...betikler, ...[...doc.querySelectorAll('script:not([src])')].map(x => x.textContent)].join('\n;\n');
    kimlikleriTamamla(kod, s);
    return kod;
  }

  /* ---------- Kaynak sayfaların verisi: ortak veri katmanından (assets/yukleme.js) ---------- */
  const ONCE = { 'turkiye.html': ['ana.html'], 'kurumsal.html': ['ana.html'] };
  // Yalnız belirli bir masada kullanılan veriler o masa açılana kadar istenmez; null: kartı masalarda yok, hiç istenmez
  const MASA_VERISI = { '/api/fed10y': 'faiz', '/data/makro_seriler.json': 'macro', '/data/gelir.json': 'macro', '/data/reelkur_ticaret.json': 'macro', '/data/navlun.json': 'macro', '/data/tuik.json': 'macro', '/data/carry.json': null };
  const acik = new Set(), bekleyen = [];
  const masaAcilinca = m => acik.has(m) ? Promise.resolve() : new Promise(z => bekleyen.push([m, z]));
  window.klasikMasa = m => { acik.add(m); bekleyen.filter(x => x[0] === m).forEach(x => x[1]()); };
  const verilen = {};   // sayfa -> { adres: betiğe verilen veri }; aynı kaynağın yenisi gelirse sayfa yeniden kurulur
  const sayfaFetch = sayfa => async url => {
    const m = MASA_VERISI[url];
    if (m === null) throw new Error(url + ': kartı masalarda yok');
    if (m) await masaAcilinca(m);
    const kayit = verilen[sayfa] = verilen[sayfa] || {}; kayit[url] = undefined;
    let v; try { v = kayit[url] = await VERI.json(url); } finally { kayit['bitti:' + url] = true; }
    return { ok: true, json: async () => v };
  };

  const A = {};   // veriyi cekirdek.js'ten alan sayfalar: ozet.html, ana.html
  const sayfalar = new Map();
  const veriVer = (a, src) => a.veri(src.site || null, src.market || null, src.fred || null, src.abd?.egriler?.length ? src.abd : null, src.enfl || null, bekliyor('abd'));
  const ciz = (sayfa, src, k) => { const a = A[sayfa]; veriVer(a, src); try { a.render(a.cizildi ? k : undefined); a.cizildi = true; } catch (e) { console.warn('[kaynak ' + sayfa + ']', e); } };

  // Sayfayı bir kez yükler. Türkiye verisi (site.json) henüz gelmediyse kartlar yerleşir, çizim veri gelince yapılır.
  window.klasikSayfa = function (sayfa) {
    if (!sayfalar.has(sayfa)) {
      const p = (async () => {
        const kod = await sayfaKur(sayfa), f = sayfaFetch(sayfa);
        if (sayfa === 'ozet.html' || sayfa === 'ana.html') {
          const bek = sayfa === 'ana.html' ? 'abdBekliyor = b;' : '';
          A[sayfa] = new Function('fetch', kod + `\n;return { veri: (s, m, f, u, e, b) => { site = s; market = m; fred = f; abdEgri = u; enfl = e; ${bek} }, render };`)(f);
          if (!bekliyor('site')) ciz(sayfa, SRC);
        } else new Function('fetch', kod)(f);
        damgalarSonra();
      })();
      sayfalar.set(sayfa, p); p.catch(() => sayfalar.delete(sayfa));
    }
    return sayfalar.get(sayfa);
  };
  // Yeni veri geldiğinde (cekirdek.js): yalnız o kaynağa bağlı kartlar yenilenir
  window.klasikVeri = function (ad, src) {
    if (A['ozet.html'] && !bekliyor('site') && (ad === 'site' || ad === 'market')) ciz('ozet.html', src, ad);
    if (A['ana.html'] && !bekliyor('site') && ['site', 'market', 'fred', 'abd', 'enfl'].includes(ad)) ciz('ana.html', src, ad);
    for (const [sayfa, v] of Object.entries(verilen)) {
      const url = KAYNAK[ad];
      // Kayıtlı veriyle çizilmişken güncel veri gelirse (veya alınamayan kaynak sonradan gelirse) sayfanın kartları yeniden kurulur
      if (url in v && src[ad] !== undefined && v[url] !== src[ad] && v['bitti:' + url]) { delete verilen[sayfa]; sayfalar.delete(sayfa); window.klasikSayfa(sayfa).catch(e => console.warn('[kaynak ' + sayfa + ']', e)); }
    }
  };
})();
