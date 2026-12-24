/* =========================================================
   PANEL KARTLARI (2026-12-24)
   Aynı kart tanımları iki yerde kullanılır: sitedeki Panel sekmesi (/#panel, /terminal#panel) ve
   başka sitelere gömülen tek kart (/widget?kart=net-rezerv&tema=acik). Grafikler düz SVG'dir, Chart.js gerekmez.
   YENİ KART: KARTLAR listesine bir satır eklenir. Kart yalnız gerçekleşmiş veriyi tarihiyle gösterir; tahmin veya hedef yazılmaz.
   GÖMME: "gomme" alanı olan kartlar başka sitelere verilebilir. Yalnız koşulları yeniden yayımlamaya açık kaynaklar
   (TCMB, merkez bankası takvimleri) işaretlenir. Yahoo Finance, worldgovernmentbonds.com, doviz.com ve
   Shanghai Shipping Exchange verisi içeren kartlar gömülmez. Asıl kapı sunucudadır: api/kart.js.
   ========================================================= */
(function () {
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sayi = (v, d = 1) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sifirMi = (v, d) => Math.abs(v) < 0.5 / 10 ** d;
  const isaret = (v, d) => sifirMi(v, d) ? '' : v > 0 ? '+' : '-';
  const fark = (v, d = 1) => isaret(v, d) + sayi(Math.abs(v), d);
  const yuzde = (v, d = 2) => (v < 0 ? '-' : '') + '%' + sayi(Math.abs(v), d);
  const yuzdeFark = (v, d = 1) => isaret(v, d) + '%' + sayi(Math.abs(v), d);
  const gunAy = t => { const [, m, g] = t.split('-').map(Number); return `${g} ${AY[m - 1]}`; };
  const tamTarih = t => `${gunAy(t)} ${t.slice(0, 4)}`;
  const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const gunOnce = (t, n) => new Date(Date.parse(t) - n * 864e5).toISOString().slice(0, 10);
  // iyi: +1 artış olumlu, -1 artış olumsuz, 0 renksiz
  const renk = (v, iyi, d = 1) => !iyi || sifirMi(v, d) ? '' : v * iyi > 0 ? 'kp-iyi' : 'kp-kotu';

  const buyuk = (deger, birim, tarih) => `<div class="kp-deger"><b>${deger}</b> <span>${birim}</span></div><div class="kp-tarih">${tarih}</div>`;
  const satirlar = liste => `<table class="kp-tablo">${liste.map(r => `<tr><td>${r[0]}</td><td class="${r[2] || ''}">${r[1]}</td></tr>`).join('')}</table>`;

  // Küçük seyir çizgisi: x ekseni gerçek tarihle orantılıdır, eksik dönem sıkıştırılmaz
  function cizgi(seri, aciklama) {
    const P = (seri || []).filter(p => p && p.v != null);
    if (P.length < 3) return '';
    const x = P.map(p => Date.parse(p.t)), y = P.map(p => p.v), x0 = x[0], xs = x[x.length - 1] - x0 || 1;
    const alt = Math.min(...y), ys = Math.max(...y) - alt || 1;
    const nokta = P.map((_, i) => `${((x[i] - x0) / xs * 100).toFixed(2)},${(38 - (y[i] - alt) / ys * 34).toFixed(2)}`).join(' ');
    return `<svg class="kp-cizgi" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${esc(aciklama)}"><polyline points="${nokta}"/></svg>` +
      `<div class="kp-cizgi-alt"><span>${esc(aciklama)}</span></div>`;
  }

  const anTarih = t => { if (!t) return ''; const z = new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Istanbul' }); return `${tamTarih(z.slice(0, 10))}, ${z.slice(11, 16).replace(':', '.')}`; };

  // CDS kartının alt bölümü: VIX (Baris, 2026-12-24)
  function vix(v) {
    const X = v.market?.items?.VIX; if (X?.price == null) return '';
    const S = (v.market.vix_history?.seri || []), b = S.length ? gunOnce(S[S.length - 1].t, 365) : '';
    return `<div class="kp-ek"><div class="kp-ek-ust"><span><b>VIX ${sayi(X.price, 2)}</b> puan</span><span class="kp-tarih">${anTarih(X.time)}</span></div>` +
      (X.week ? satirlar([['Bir hafta önceye göre', yuzdeFark(X.week.changePct), renk(X.week.changePct, -1)]]) : '') + cizgi(S.filter(p => p.t >= b), 'Son 1 yıl, günlük') + '</div>';
  }

  function riskometre(v) {
    const H = v.site?.turkiye?.hazine_ozeti; if (!H) return null;
    // Günlük Hazine Özeti'ndeki riskometre ile aynı hesap (kaynak/ana.html)
    const rm = [...(H.riskometre || [])];
    for (const [k, c] of Object.entries(H.istemci_riskometre || {})) {
      const d = v.market?.items?.[k]?.week?.changePct; if (d == null) continue;
      rm.push({ ad: c.ad, degisim: yuzdeFark(d, 1), yon_risk: Math.abs(d) < c.bant ? 0 : (d > 0 ? c.risk_yon : -c.risk_yon) });
    }
    return rm.length ? rm : null;
  }

  const KARTLAR = [
    { id: 'net-rezerv', ad: 'TCMB Net Rezerv', masa: 'tcmb', gomme: 350, kaynak: 'TCMB EVDS; net rezerv MacroLenz hesaplaması',
      ciz(v) {
        const T = v.site?.turkiye, N = T?.net_rezerv; if (N?.deger == null) return null;
        const D = T.tcmb_bilanco?.net_rezerv_degisim, ayni = D && D.son_tarih === N.tarih;
        const L = [['Swap hariç net rezerv', `${sayi(N.swap_haric)} milyar $`]];
        if (ayni) L.push([`Net rezerv, ${gunAy(D.onceki_tarih)} gününe göre`, `${fark(D.son - D.onceki)} milyar $`, renk(D.son - D.onceki, 1)],
          ['Swap hariç, aynı dönem', `${fark(D.son_swap_haric - D.onceki_swap_haric)} milyar $`, renk(D.son_swap_haric - D.onceki_swap_haric, 1)]);
        const B = (T.rezerv_haftalik?.toplam || []).slice(-53), s = B[B.length - 1];
        return buyuk(sayi(N.deger), 'milyar dolar', tamTarih(N.tarih)) + satirlar(L) +
          (s ? cizgi(B, `Brüt rezerv, son 1 yıl (${gunAy(s.t)}: ${sayi(s.v / 1000)} milyar $)`) : '');
      } },
    { id: 'cds', ad: 'Türkiye 5 Yıllık CDS ve VIX', masa: 'fx', kaynak: 'worldgovernmentbonds.com (CDS), Yahoo Finance (VIX)',
      ciz(v) {
        const T = v.site?.turkiye, C = T?.cds_5y; if (C?.deger == null) return null;
        const L = [];
        if (C.onceki != null) L.push(['Önceki güne göre', `${fark(C.deger - C.onceki)} baz puan`, renk(C.deger - C.onceki, -1)]);
        if (C.degisim_1_hafta != null) L.push(['Bir hafta önceye göre', `${fark(C.degisim_1_hafta)} baz puan`, renk(C.degisim_1_hafta, -1)]);
        return buyuk(sayi(C.deger), 'baz puan', tamTarih(C.tarih)) + satirlar(L) + cizgi((T.cds_5y_haftalik?.seri || []).slice(-53), 'Son 1 yıl, haftalık') + vix(v);
      } },
    { id: 'brent', ad: 'Brent Petrol', masa: 'corp', kaynak: 'Yahoo Finance',
      ciz(v) {
        const B = v.market?.items?.BRENT; if (B?.price == null) return null;
        const L = [];
        if (B.changePct != null) L.push(['Önceki kapanışa göre', yuzdeFark(B.changePct)]);
        if (B.week) L.push(['Bir hafta önceye göre', yuzdeFark(B.week.changePct)]);
        return buyuk(sayi(B.price, 2), 'dolar/varil', anTarih(B.time)) + satirlar(L) + cizgi(B.seri, 'Son 1 ay, günlük kapanış');
      } },
    { id: 'riskometre', ad: 'Riskometre', masa: 'alm', kaynak: 'Günlük Hazine Özeti; TCMB, worldgovernmentbonds.com, doviz.com, Yahoo Finance',
      ciz(v) {
        const rm = riskometre(v); if (!rm) return null;
        const say = k => rm.filter(r => r.yon_risk === k).length, YON = { 1: 'Risk arttı', 0: 'Yatay', '-1': 'Risk azaldı' }, S = { 1: 'kp-kotu', 0: '', '-1': 'kp-iyi' };
        return `<div class="kp-deger"><b>${say(1)}/${rm.length}</b> <span>göstergede risk arttı</span></div><div class="kp-tarih">Bir hafta önceye göre</div>` +
          `<div class="kp-bar" aria-hidden="true">${[1, 0, -1].map(k => `<i class="r${k}" style="flex:${say(k)}"></i>`).join('')}</div>` +
          `<table class="kp-tablo">${rm.map(r => `<tr><td>${esc(r.ad)}</td><td>${esc(r.degisim.replace('milyar dolar', 'milyar $').replace('baz puan', 'bp'))}</td><td class="${S[r.yon_risk]}">${YON[r.yon_risk]}</td></tr>`).join('')}</table>`;
      } },
    { id: 'takvim', ad: 'Yaklaşan Takvim', masa: 'faiz', gomme: 310, gommeAd: 'Merkez Bankası Takvimi', kaynak: 'Merkez bankalarının resmî toplantı takvimleri, MacroLenz Takvim', gommeKaynak: 'Merkez bankalarının resmî toplantı takvimleri',
      ciz(v) {
        const b = bugun(), L = [];
        for (const [ad, m] of Object.entries(v.site?.merkez_bankalari || {})) {
          const t = [m.sonraki_toplanti, ...(m.toplantilar || [])].filter(x => x && x >= b && x !== m.karar_tarihi).sort()[0];
          if (t) L.push({ t, ad: `${ad} faiz kararı` });
        }
        for (const o of v.site?.turkiye?.hazine_ozeti?.izlenecekler || []) if (o.tarih && o.tarih >= b && !/faiz kararı/i.test(o.metin)) L.push({ t: o.tarih, ad: o.metin });
        L.sort((a, c) => a.t.localeCompare(c.t));
        return L.length ? `<table class="kp-tablo kp-takvim">${L.slice(0, 7).map(o => `<tr><td>${o.t === b ? 'Bugün' : gunAy(o.t)}</td><td>${esc(o.ad)}</td></tr>`).join('')}</table>` : null;
      } },
    { id: 'navlun', ad: 'Çin Çıkışlı Konteyner Navlunu', masa: 'macro', kaynak: 'Shanghai Shipping Exchange (CCFI)',
      ciz(v) {
        const d = v.navlun, H = d?.haftalar, s = H?.[H.length - 1]; if (!s?.ccfi) return null;
        // Renkler sitedeki navlun kartıyla aynıdır (artış yeşil). Tam 7 ve 14 gün önceki kayıtlarla karşılaştırılır; kayıt yoksa sütun görünmez
        const S = [[7, '1 hafta'], [14, '2 hafta']].map(([n, ad]) => ({ ad, o: H.find(h => h.hafta === gunOnce(s.hafta, n)) })).filter(x => x.o?.ccfi);
        const h = (k, o) => o.ccfi[k] == null ? '<td></td>' : (x => `<td class="${renk(x, 1)}">${yuzdeFark(x)}</td>`)((s.ccfi[k] / o.ccfi[k] - 1) * 100);
        const R = d.rotalar.filter(r => s.ccfi[r.k] != null).sort((a, c) => s.ccfi[c.k] - s.ccfi[a.k]);
        return `<div class="kp-tarih">${tamTarih(s.hafta)} haftası, endeks puanı</div><table class="kp-tablo"><tr><th>Hat</th><th>Endeks</th>${S.map(x => `<th>${x.ad}</th>`).join('')}</tr>` +
          R.map(r => `<tr><td>${esc(r.ad)}</td><td>${sayi(s.ccfi[r.k], 0)}</td>${S.map(x => h(r.k, x.o)).join('')}</tr>`).join('') + '</table>';
      } },
    { id: 'faiz', ad: 'Politika Faizi ve Beklenti', masa: 'faiz', gomme: 290, kapali: true, kaynak: 'TCMB, TÜİK', gommeKaynak: 'TCMB, Piyasa Katılımcıları Anketi',
      ciz(v) {
        const T = v.site?.turkiye, P = T?.politika_faizi; if (P?.deger == null) return null;
        const L = [], A = T.aofm?.seri?.slice(-1)[0], E = T.tufe_yillik, B = T.tufe_beklenti_12ay;
        if (A) L.push([`Ortalama fonlama maliyeti (${gunAy(A.t)})`, yuzde(A.v)]);
        if (E?.deger != null) L.push([`Yıllık TÜFE (${esc(E.donem)})`, yuzde(E.deger)]);
        if (B?.deger != null) L.push([`12 ay sonrası TÜFE beklentisi (${AY[+B.tarih.slice(5, 7) - 1]} anketi)`, yuzde(B.deger)]);
        if (P.sonraki_toplanti && P.sonraki_toplanti >= bugun()) L.push(['Sonraki PPK toplantısı', tamTarih(P.sonraki_toplanti)]);
        return buyuk(yuzde(P.deger), 'politika faizi', `${tamTarih(P.karar_tarihi)} kararı`) + satirlar(L);
      } }
  ];
  const bul = id => KARTLAR.find(k => k.id === id);
  function govde(k, v) { try { return k.ciz(v) || '<p class="kp-bos">Veri şu anda alınamadı.</p>'; } catch (e) { console.warn('[kart]', k.id, e); return '<p class="kp-bos">Veri şu anda alınamadı.</p>'; } }

  /* ---------- Panel sekmesi: kart seçimi ve sırası bu tarayıcıda saklanır ---------- */
  const ANAHTAR = 'macrolenz.panel.v1';
  const varsayilan = () => KARTLAR.filter(k => !k.kapali).map(k => k.id);
  let secili = varsayilan(), duzen = false, gommeAcik = null, veri = null;
  function oku() { try { const s = JSON.parse(localStorage.getItem(ANAHTAR)); if (Array.isArray(s)) secili = [...new Set(s)].filter(bul); } catch (e) { /* kayıt yok */ } }
  function sakla() { try { localStorage.setItem(ANAHTAR, JSON.stringify(secili)); } catch (e) { /* tarayıcı saklamaya izin vermiyor */ } }
  const gommeKodu = (k, tema) => `<iframe src="https://www.macrolenzresearch.com/widget?kart=${k.id}&tema=${tema}" title="MacroLenz Research: ${k.gommeAd || k.ad}" width="100%" height="${k.gomme}" style="border:0;max-width:420px" loading="lazy"></iframe>`;

  function panelCiz() {
    const kok = document.getElementById('panelKartlar'); if (!kok) return;
    const dz = document.getElementById('panelDuzenle'), sc = document.getElementById('panelSecim');
    dz.textContent = duzen ? 'Bitti' : 'Kartları düzenle'; dz.setAttribute('aria-expanded', duzen);
    sc.hidden = !duzen;
    sc.innerHTML = KARTLAR.map(k => `<label><input type="checkbox" data-kp-sec="${k.id}"${secili.includes(k.id) ? ' checked' : ''}> ${k.ad}</label>`).join('') + '<button type="button" class="mini-btn" data-kp-sifirla>Başlangıç düzenine dön</button>';
    kok.innerHTML = secili.map((id, i) => {
      const k = bul(id), acik = gommeAcik?.id === id;
      const sira = duzen ? `<div class="kp-sira"><button type="button" class="mini-btn" data-kp-tasi="-1" data-id="${id}"${i ? '' : ' disabled'} aria-label="${k.ad}: öne taşı">Öne taşı</button><button type="button" class="mini-btn" data-kp-tasi="1" data-id="${id}"${i < secili.length - 1 ? '' : ' disabled'} aria-label="${k.ad}: arkaya taşı">Arkaya taşı</button></div>` : '';
      const gomme = acik ? `<div class="kp-gomme"><div class="kp-sira">${[['acik', 'Açık renk'], ['koyu', 'Koyu renk']].map(([t, ad]) => `<button type="button" class="mini-btn${gommeAcik.tema === t ? ' active' : ''}" data-kp-tema="${t}">${ad}</button>`).join('')}<button type="button" class="mini-btn" data-kp-kopya>Kodu kopyala</button></div><textarea readonly rows="4" aria-label="Gömme kodu">${esc(gommeKodu(k, gommeAcik.tema))}</textarea><p>Kodu sitenizin HTML alanına yapıştırın. Kart kendiliğinden güncellenir; kaynak ve MacroLenz bağlantısı kartta kalır.</p></div>` : '';
      return `<section class="panel kp" data-kart="${id}"><div class="kp-ust"><h2 class="panel-title">${k.ad}</h2><a href="#${k.masa}">Ayrıntı</a></div>${sira}<div class="kp-govde">${veri ? govde(k, veri) : '<p class="kp-bos">Veri yükleniyor</p>'}</div><div class="kp-alt"><span>Kaynak: ${k.kaynak}</span>${k.gomme ? `<button type="button" class="kp-link" data-kp-gomme="${id}" aria-expanded="${acik}">${acik ? 'Kapat' : 'Sitene ekle'}</button>` : ''}</div>${gomme}</section>`;
    }).join('') || '<section class="panel kp"><p class="kp-bos">Seçili kart yok. "Kartları düzenle" ile kart ekleyebilirsiniz.</p></section>';
  }

  function panelBagla() {
    const masa = document.getElementById('desk-panel'); if (!masa) return;
    oku(); panelCiz();
    // Yeniden çizimden sonra klavye odağı aynı düğmede kalır
    const ciz = sec => { panelCiz(); if (sec) { const e = masa.querySelector(sec); if (e) (e.disabled ? e.parentNode.querySelector('button:not(:disabled)') || e : e).focus({ preventScroll: true }); } };
    masa.addEventListener('change', e => {
      const id = e.target.dataset?.kpSec; if (!id) return;
      secili = e.target.checked ? [...secili, id] : secili.filter(x => x !== id);
      sakla(); ciz(`[data-kp-sec="${id}"]`);
    });
    masa.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (b.id === 'panelDuzenle') { duzen = !duzen; ciz('#panelDuzenle'); }
      else if ('kpSifirla' in d) { secili = varsayilan(); try { localStorage.removeItem(ANAHTAR); } catch (err) { /* kayıt yok */ } ciz('[data-kp-sifirla]'); }
      else if (d.kpTasi) {
        const i = secili.indexOf(d.id), j = i + +d.kpTasi;
        if (i < 0 || j < 0 || j >= secili.length) return;
        [secili[i], secili[j]] = [secili[j], secili[i]]; sakla(); ciz(`[data-kp-tasi="${d.kpTasi}"][data-id="${d.id}"]`);
      }
      else if (d.kpGomme) { gommeAcik = gommeAcik?.id === d.kpGomme ? null : { id: d.kpGomme, tema: 'acik' }; ciz(`[data-kp-gomme="${d.kpGomme}"]`); }
      else if (d.kpTema) { gommeAcik.tema = d.kpTema; ciz(`[data-kp-tema="${d.kpTema}"]`); }
      else if ('kpKopya' in d) {
        const t = b.closest('.kp-gomme').querySelector('textarea');
        try { await navigator.clipboard.writeText(t.value); b.textContent = 'Kopyalandı'; } catch (err) { t.focus(); t.select(); b.textContent = 'Seçildi, kopyalayın'; }
      }
    });
  }

  window.MLKartlar = { bul, govde, veriGeldi(v) { veri = v; panelCiz(); } };
  panelBagla();
})();
