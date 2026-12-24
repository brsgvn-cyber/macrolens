/* =========================================================
   KAYNAK KART KÖPRÜSÜ (Normal ve Terminal görünümü, 2026-12-17)
   Sitenin tek içerik sayfası kökteki index.html'dir; Normal görünüm (/) ve Terminal
   görünümü (/terminal) aynı sayfayı açar, yalnız tema (renk, yazı tipi, düzen) değişir.
   kaynak/ klasöründeki sayfalar (ana, turkiye, kurumsal) grafik kaynak modülleridir:
   kartların HTML'i, stilleri ve grafik kodu her açılışta oradan okunur, kod kopyalanmaz.
   YENİ GRAFİK: kaynak sayfaya kart olarak eklenir ve aşağıdaki YERLESIM'e bir satır yazılır
   (kart kimliği, masa, sütun genişliği). Satırı olmayan kart görünmez alanda kalır.
   Terminal temasında açık renkli kaynak grafik renkleri tuval düzeyinde koyu temaya,
   Normal temada terminalin koyu renkli kendi grafikleri açık temaya çevrilir.
   ========================================================= */
(function () {
  // Kart yerleşimi: kartı bulmak için kart içindeki bir eleman kimliği, hedef masa ve sütun genişliği.
  // Aynı sırayla eklenir. Masada olmayan kartlar görünmez bir alana konur (sayfa betiklerinin çalışması için).
  const YERLESIM = {
    'ana.html': [
      ['card-ozet', 'alm', 12, 'bas'], ['card-nabiz', 'alm', 12],
      ['tbl-mb', 'faiz', 12, 'bas'],
      ['tbl-emtia', 'corp', 12],
      ['card-metod-kaynak', 'metod', 6], ['card-metod-tanim', 'metod', 6],
      ['chartTrfaiz', 'faiz', 12], ['chartPrime', 'faiz', 6], ['chartEuro', 'faiz', 6],
      ['chartAofm', 'faiz', 6], ['chartPolTufe', 'faiz', 6], ['chartUst', 'faiz', 6], ['chartFed10', 'faiz', 6], ['chartTahvilTufe', 'faiz', 12],
      ['chartYab', 'fx', 12, 'bas'], ['chartCds', 'fx', 6, 'bas'], ['chartVix', 'fx', 6, 'bas'], ['chartRedk', 'fx', 12],
      ['chartRezervH', 'tcmb', 8], ['chartRezervIthalat', 'tcmb', 4], ['chartFyGsyh', 'macro', 12], ['chartBeklenti', 'macro', 6],
      ['chartM2', 'macro', 12],
      ['chartTurev', 'corp', 12]
    ],
    'turkiye.html': [['tbl-pka', 'macro', 12, 'once:chartBeklenti'], ['ch-yorunge', 'macro', 6, 'once:chartM2'], ['ch-reelkur', 'macro', 12], ['ch-navlun', 'macro', 12], ['ch-birimdeger', 'macro', 12], ['ch-kbgsyh', 'macro', 12],
      // TCMB Bilanço sekmesi (2026-12-19): akış bileşeni (KPI, diyagram, Δ1H/Δ1A/Δ1Y tablosu; 2026-12-20) ve iki grafik brüt rezerv grafiklerinden önce, net rezerv şelalesi sonda
      ['tbl-tcmb-akis', 'tcmb', 12, 'once:chartRezervH'], ['ch-tcmb-selale', 'tcmb', 6, 'once:chartRezervH'], ['ch-tcmb-ndv', 'tcmb', 6, 'once:chartRezervH'], ['ch-tcmb-nur', 'tcmb', 12]],
    'kurumsal.html': [['ch-npl', 'corp', 6, 'once:chartTurev'], ['ch-rk', 'corp', 6, 'once:chartTurev'], ['ch-fd', 'corp', 6, 'once:chartTurev'], ['ch-ml', 'corp', 6, 'once:chartTurev'], ['ch-mv', 'corp', 12, 'once:chartTurev']]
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

  async function sayfaYukle(sayfa) {
    const html = await (await fetch('/kaynak/' + sayfa, { cache: 'no-store' })).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const kapsam = 'kl-' + (sayfa === 'ana.html' ? 'index' : sayfa.replace('.html', ''));
    stilEkle([...doc.querySelectorAll('style')].map(s => s.textContent).join('\n'), kapsam);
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
      // 'bas': masanın başına (önceki 'bas' kartlarından sonra), diğerleri sona
      if (konum === 'bas') { k.classList.add('kl-bas'); hedef.insertBefore(k, hedef.querySelector(':scope > :not(.kl-bas)')); }
      else if (konum && konum.startsWith('once:')) { const ref = hedef.querySelector(`[data-klasik="${konum.slice(5)}"]`); hedef.insertBefore(k, ref || null); }
      else hedef.appendChild(k);
    }
    // Masada olmayan kartlar görünmez alana (betik bu elemanlara yazar)
    const s = sink();
    for (const kart of kartlar) if (!yerlesen.has(kart)) { const k = document.importNode(kart, true); k.classList.add(kapsam); s.appendChild(k); }
    const kod = [...doc.querySelectorAll('script:not([src])')].map(x => x.textContent).join('\n;\n');
    kimlikleriTamamla(kod, s);
    return kod;
  }

  window.klasikYukle = async function (src) {
    const sonuc = {};
    // Ana sayfa: grafik fonksiyonları sayfa verisiyle çağrılır (sayfanın kendi KPI ve tablo kısmı çalıştırılmaz)
    try {
      const kod = await sayfaYukle('ana.html');
      const f = new Function(kod + '\n;return { veri: (s, m, f, u, e) => { site = s; market = m; fred = f; abdEgri = u; enfl = e; }, render, renderCharts, EK, faizYuku, ustEgri, charts };');
      const A = f();
      if (src.enfl === undefined) { try { const r = await fetch('/api/enflasyon', { cache: 'no-store' }); src.enfl = r.ok ? await r.json() : null; } catch (e) { src.enfl = null; } }
      A.veri(src.site || null, src.market || null, src.fred || null, src.abd?.egriler?.length ? src.abd : null, src.enfl || null);
      const tr = src.site?.turkiye || {}, fd = src.fred?.data || {};
      // Tam çizim: özet, nabız göstergeleri, merkez bankası ve emtia tabloları, grafikler. Hata olursa grafikler tek tek çizilir.
      try { A.render(); } catch (e) {
        console.warn('[kaynak ana] render', e);
        for (const [ad, fn] of [['renderCharts', () => A.renderCharts(tr, fd)], ['EK', () => A.EK(tr)], ['faizYuku', () => A.faizYuku(tr)], ['ustEgri', () => src.abd?.egriler?.length && A.ustEgri(src.abd)]]) {
          try { fn(); } catch (e2) { console.warn('[kaynak ana]', ad, e2); }
        }
      }
      sonuc.index = A;
      // Geç gelen FRED verisi: kartlar (Fed/Prime/USD kredi, ECB/EUR kredi vb.) sayfa yenilenmeden çizilir
      sonuc.fredGeldi = fred => {
        A.veri(src.site || null, src.market || null, fred, src.abd?.egriler?.length ? src.abd : null, src.enfl || null);
        A.render();
      };
    } catch (e) { console.warn('[klasik index]', e); }
    // Türkiye Detay ve Kurumsal Radar: sayfa betikleri kendi verisini kendisi çeker ve çizer
    for (const sayfa of ['turkiye.html', 'kurumsal.html']) {
      try { const kod = await sayfaYukle(sayfa); new Function(kod)(); } catch (e) { console.warn('[klasik ' + sayfa + ']', e); }
    }
    document.querySelectorAll('.klasik.card').forEach(k => { if (k.hidden && !k.querySelector('canvas, table')) k.hidden = true; });
    return sonuc;
  };
})();
