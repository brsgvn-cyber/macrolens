/* Kart altı veri notları (2026-12-24): son gözlem, sonraki güncelleme ve kaynak.
   Veri site.json "tazelik" bölümünden gelir (scripts/tazelik.py). Bölüm yoksa hiçbir şey yazılmaz.
   Kart kimliği canvas ya da tablo kimliğidir; "@ad" ise index.html'deki data-panel / data-stamp adıdır.
   Tarih kuralları: "resmi" TCMB Veri Yayımlama Takvimi veya PPK takvimindendir, "tahmini" açıkça belirtilir,
   takvimi bilinmeyen seriye tarih yazılmaz. Yayın saati geçtiği halde yeni gözlem gelmediyse not bunu söyler. */
(function (kok) {
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const SAAT = 3600e3;
  const kacis = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const tarih = t => { const [y, a, g] = t.split('-').map(Number); return g ? `${g} ${AY[a - 1]} ${y}` : `${AY[a - 1]} ${y}`; };
  const gozlem = (t, siklik) => {
    if (siklik === 'aylik') return tarih(t.slice(0, 7));
    if (siklik === 'ceyreklik') return `${t.slice(0, 4)} ${Math.ceil(+t.slice(5, 7) / 3)}. çeyrek`;
    return tarih(t);
  };
  const isGunuFarki = (t, simdi) => {   // t'den bugüne geçen hafta içi gün sayısı
    let n = 0; const d = new Date(`${t}T12:00:00Z`);
    for (let i = 0; i < 400; i++) { d.setUTCDate(d.getUTCDate() + 1); if (d > simdi) break; if (d.getUTCDay() % 6) n++; }
    return n;
  };

  // Tek satırın sonraki güncelleme metni ve gecikme durumu
  function sonraki(s, simdi) {
    if (s.tur === 'gunluk') {
      if (s.son && isGunuFarki(s.son, simdi) > 5) return { metin: 'yeni gözlem bekleniyor', eski: 'Güncel değil' };
      const bugun = new Date(+simdi + 3 * SAAT).toISOString().slice(0, 10);
      return { metin: s.sonraki >= bugun ? `${tarih(s.sonraki)} (her iş günü)` : 'her iş günü' };
    }
    if (s.tur === 'resmi') {
      const an = new Date(`${s.sonraki}T${s.saat || '23:59'}:00+03:00`), gec = simdi - an;
      const m = tarih(s.sonraki) + (s.saat ? `, ${s.saat.replace(':', '.')}` : '');
      if (gec <= 0) return { metin: m };
      return { metin: `${m} yayını siteye henüz alınmadı`, eski: gec > 24 * SAAT ? 'Güncel değil' : 'Yeni veri bekleniyor' };
    }
    if (s.tur === 'tahmini') {
      const [y, a, g] = s.sonraki.split('-').map(Number);
      const son = Date.UTC(g ? y : a === 12 ? y + 1 : y, g ? a - 1 : a % 12, g ? g + 2 : 1);
      return simdi < son ? { metin: `${tarih(s.sonraki)} (tahmini)` } : { metin: `${tarih(s.sonraki)} için tahmin edilen yayın siteye henüz alınmadı`, eski: 'Güncel olmayabilir' };
    }
    if (!s.son) return { metin: s.siklik === 'gunluk' ? 'kaynaktan canlı alınır' : 'kaynağın yayınıyla' };
    return { metin: 'yayın tarihi resmî takvimde yok' };
  }

  function satir(s, simdi, tek) {
    const n = sonraki(s, simdi), p = [];
    if (s.son) p.push(`Son gözlem: <b>${gozlem(s.son, s.siklik)}</b>`);
    p.push(`Sonraki güncelleme: <b>${kacis(n.metin)}</b>`, `Kaynak: ${kacis(s.kaynak)}`);
    const uyari = [];
    if (n.eski) uyari.push(n.eski);
    if (s.hata) uyari.push(`Son çekim başarısız, ${s.cekildi ? tarih(new Date(Date.parse(s.cekildi) + 3 * SAAT).toISOString().slice(0, 10)) + ' tarihinde alınan ' : ''}son başarılı veri gösteriliyor`);
    return { html: (tek || !s.ad ? '' : `${kacis(s.ad)} · `) + p.join(' · ') + (uyari.length ? ` · <span class="tz-uyari">${uyari.map(kacis).join('. ')}</span>` : ''), eski: uyari.length > 0 };
  }

  function not(satirlar, simdi) {
    const r = satirlar.map(s => satir(s, simdi, satirlar.length === 1));
    return '<span class="tag kaynak">KAYNAKLI</span>' + (r.length === 1 ? r[0].html : r.map(x => `<span class="tz-satir">${x.html}</span>`).join(''));
  }

  function kapsayici(kart) {
    if (kart[0] !== '@') return document.getElementById(kart)?.closest('.card, .panel');
    const ad = kart.slice(1);
    return document.querySelector(`[data-panel="${ad}"]`) || document.querySelector(`[data-stamp="${ad}"]`)?.closest('.panel');
  }

  kok.tazelikCiz = function (t, simdi = new Date()) {
    if (!t || !t.kartlar) return;
    const gruplar = new Map();
    for (const [kart, satirlar] of Object.entries(t.kartlar)) {
      const k = kapsayici(kart); if (!k) continue;
      const g = gruplar.get(k) || []; gruplar.set(k, g);
      for (const s of satirlar) if (!g.some(x => x.ad === s.ad && x.kaynak === s.kaynak)) g.push(s);
    }
    for (const [k, satirlar] of gruplar) {
      let el = [...k.children].find(x => x.classList.contains('tazelik'));
      if (!el) { el = document.createElement('div'); el.className = 'tazelik'; k.appendChild(el); }
      try { el.innerHTML = not(satirlar, simdi); } catch (e) { el.remove(); console.warn('[tazelik]', e); }
    }
  };
  if (typeof module !== 'undefined') module.exports = { not, sonraki, gozlem };
})(typeof window === 'undefined' ? globalThis : window);
