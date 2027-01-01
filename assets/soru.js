/* =========================================================
   SORU-CEVAP BAŞLIKLARI (2026-12-27)
   Kartın başlığı bir soru, altındaki satır veriden hesaplanan cevabıdır. İkisi de grafiğin kendi verisinden üretilir ve onunla
   birlikte yenilenir; elle yazılmış rakam yoktur. Yalnız gerçekleşen veri anlatılır: tahmin, seviye beklentisi ve neden-sonuç yazılmaz.
   Veri cevaba yetmezse fonksiyon null döner ve kart eski başlığıyla kalır (cevapsız soru gösterilmez).
   YENİ BAŞLIK: buraya {soru, cevap} döndüren bir fonksiyon eklenir, kartın çiziminde SORU.yaz(kart, SORU.ad(veri)) çağrılır.
   Testler: node --test tests/soru.test.js
   ========================================================= */
(function () {
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const SIRA = { 1: 'birinci', 2: 'ikinci', 3: 'üçüncü', 4: 'dördüncü' };
  const sayi = (v, d = 1) => v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const yuv = (v, d = 1) => +v.toFixed(d);
  const yuzde = (v, d = 1) => (yuv(v, d) < 0 ? '-%' : '%') + sayi(Math.abs(yuv(v, d)), d);
  const dolu = (...v) => v.every(x => typeof x === 'number' && isFinite(x));
  const ay = t => `${AY[+t.slice(5, 7) - 1]} ${t.slice(0, 4)}`;
  // Yılın okunuşuna göre bulunma eki: 2025'te, 2026'da, 2027'de
  const yilda = y => { const n = +y, b = n % 10; return `${n}'${b ? ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'][b] : ['de', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da'][n % 100 / 10]}`; };
  const ayda = t => `${AY[+t.slice(5, 7) - 1]} ${yilda(t.slice(0, 4))}`;
  const ort = v => v.reduce((a, x) => a + x, 0) / v.length;

  const KOPMA = 10;   // puan
  const S = {
    // Reel politika faizi, yüzde (Baris, 2026-12-29): sitedeki tek hesap; scripts/likidite.py reel_faiz ile aynı bağıntı.
    // İki oranın farkı (puan) yalnız yardımcı bilgi olarak yazılır.
    reelOran: (faiz, enflasyon) => dolu(faiz, enflasyon) ? ((1 + faiz / 100) / (1 + enflasyon / 100) - 1) * 100 : null,
    // Tahvil ve anket makası (data tahvil_anket.seri): kopma, farkın ilk kez 10 puanı aştığı ay
    kopma: seri => seri.findIndex(x => dolu(x.tahvil, x.anket) && x.tahvil - x.anket > KOPMA),
    tahvil(d) {
      const i = S.kopma(d?.seri || []), son = d?.seri?.at(-1);
      if (i < 0 || !dolu(son.tahvil, son.anket)) return null;
      return { soru: 'Tahviller TCMB anketinden ne zaman koptu?', cevap: `${ayda(d.seri[i].t)}. Fark bugün ${sayi(son.tahvil - son.anket, 0)} puan.` };
    },
    // 12 ay önce beklenen ve gerçekleşen enflasyon (beklenti_gercek)
    enflasyon(d) {
      const son = d?.monthlyData?.at(-1), n = d?.ozet?.enflasyon?.seri;
      if (!son || !dolu(son.infActual, son.infExpected, n)) return null;
      const f = yuv(son.infActual) - yuv(son.infExpected);
      return { soru: 'Enflasyon beklentinin üstünde mi?', cevap: `${f > 0 ? 'Evet' + (n > 1 ? `, ${n} aydır` : '') : f < 0 ? 'Hayır' : 'Hayır, beklentiyle aynı'}. ${ayda(son.month)} ${yuzde(son.infActual)} oldu; bir yıl önceki beklenti ${yuzde(son.infExpected)} idi.` };
    },
    // Reel politika faizi: gerçekleşen enflasyona ve aynı ayın 12 ay sonrası beklentisine göre (beklenti_gercek, likidite.aylik)
    reelFaiz(d, aylik) {
      const son = d?.monthlyData?.at(-1);
      if (!son || !dolu(son.realActual)) return null;
      const rf = (aylik || []).find(o => o.a === son.month)?.rf, v = yuv(son.realActual);
      return { soru: v > 0 ? 'Reel faiz ne kadar yüksek?' : 'Reel faiz pozitif mi?',
        cevap: `${v > 0 ? '' : 'Hayır. '}${ayda(son.month)} ${yuzde(v)}.${dolu(rf) ? ` 12 ay sonrasının enflasyon beklentisiyle hesaplanınca ${yuzde(rf)}.` : ''}` };
    },
    // Kredi ve nominal GSYH büyümesi (likidite.ceyrek); yarım puandan küçük fark aynı hız sayılır
    kredi(ceyrek) {
      const q = (ceyrek || []).filter(o => dolu(o.kredi, o.gsyh)).at(-1); if (!q) return null;
      const f = yuv(yuv(q.kredi) - yuv(q.gsyh)), puan = `${sayi(Math.abs(f))} puan`;
      return { soru: 'Krediler ekonomiden hızlı mı büyüyor?',
        cevap: `${Math.abs(f) < 0.5 ? 'Hızları birbirine yakın' : f > 0 ? `Evet, ${puan}` : `Hayır, ${puan} yavaş`}. ${q.c.slice(0, 4)} ${SIRA[q.c.at(-1)]} çeyrekte krediler yıllık ${yuzde(q.kredi)}, nominal GSYH ${yuzde(q.gsyh)} büyüdü.` };
    },
    // Net asgari ücret ve Türk-İş açlık sınırı (gelir.json): son açlık sınırı ayında geçerli ücretle; o dönemin ücreti yoksa ikisinin de bulunduğu son dönem
    asgari(g) {
      if (!g?.donem?.length) return null;
      let t, a, u; const s = g.son_aclik;
      if (s && dolu(s.v)) { const i = g.donem.indexOf(`${s.ay.slice(0, 4)}-${+s.ay.slice(5) < 7 ? '01' : '07'}`); if (i >= 0 && dolu(g.asgari[i])) [t, a, u] = [s.ay, s.v, g.asgari[i]]; }
      if (!t) for (let i = g.donem.length - 1; i >= 0 && !t; i--) if (dolu(g.aclik[i], g.asgari[i])) [t, a, u] = [g.donem[i], g.aclik[i], g.asgari[i]];
      if (!t) return null;
      return { soru: 'Asgari ücret açlık sınırının üstünde mi?', cevap: `${u > a ? 'Evet' : 'Hayır'}. ${ayda(t)} açlık sınırı ${sayi(a, 0)} TL, net asgari ücret ${sayi(u, 0)} TL.` };
    },
    // Dış borç (site.json odemeler_dengesi.kpi.kvdb_rezerv): 12 ay içinde vadesi dolan pay çeyrek sonu, rezerv oranı son ay
    disBorc(k) {
      const p = k?.vade_payi; if (!p || !dolu(p.pay, k.deger)) return null;
      return { soru: 'Dış borç ne kadar sürede dönüyor?', cevap: `Vadesi bir yıl içinde dolan pay ${yuzde(p.pay, 0)}. Bu borç, brüt rezervin ${sayi(k.deger / 100)} katı.` };
    },
    // İşsizlik ve istihdam oranı (yorunge): aylık oynaklık nedeniyle son üç ayın ortalaması bir yıl öncesiyle karşılaştırılır; 0,2 puandan küçük değişim yatay
    istihdam(y) {
      const n = y?.length || 0; if (n < 15) return null;
      const once = `${+y[n - 1].t.slice(0, 4) - 1}${y[n - 1].t.slice(4)}`; if (y[n - 13].t !== once) return null;
      const fark = k => yuv(ort(y.slice(-3).map(o => o[k])) - ort(y.slice(-15, -12).map(o => o[k]))), dy = fark('y'), dx = fark('x');
      if (!dolu(dx, dy)) return null;
      const yon = v => Math.abs(v) < 0.2 ? 0 : Math.sign(v), i = yon(dy), e = yon(dx), p = v => `${sayi(Math.abs(v))} puan`;
      const fiil = (v, s) => s ? `${p(v)} ${s > 0 ? 'arttı' : 'düştü'}` : 'yatay kaldı';
      return { soru: `${i < 0 ? 'İşsizlik düşerken istihdam' : i > 0 ? 'İşsizlik artarken istihdam' : 'İstihdam'} oranı artıyor mu?`,
        cevap: `${e > 0 ? 'Evet' : 'Hayır'}. Son bir yılda ${i && i === e ? `ikisi de ${i > 0 ? 'arttı' : 'düştü'}: işsizlik oranı ${p(dy)}, istihdam oranı ${p(dx)}` : `işsizlik oranı ${fiil(dy, i)}, istihdam oranı ${fiil(dx, e)}`}.` };
    },
    // Bütçe açığı ve işsizlik (butce_issizlik): iki serinin korelasyonu, 2020 öncesi ve sonrası. Artı değer açık ile işsizliğin birlikte büyüdüğünü gösterir
    butceIliski(d) {
      const r = (d || []).filter(o => dolu(o.b, o.u)), kor = s => {
        if (s.length < 36) return null;
        const mb = ort(s.map(o => -o.b)), mu = ort(s.map(o => o.u)), top = f => s.reduce((a, o) => a + f(-o.b - mb, o.u - mu), 0);
        return top((x, y) => x * y) / Math.sqrt(top(x => x * x) * top((x, y) => y * y));
      };
      return { once: kor(r.filter(o => o.t < '2020')), sonra: kor(r.filter(o => o.t >= '2020')) };
    },
    butceIssizlik(d) {
      const { once, sonra } = S.butceIliski(d); if (!dolu(once, sonra)) return null;
      const duzey = k => k >= 0.7 ? 2 : k >= 0.3 ? 1 : 0, o = duzey(once), n = duzey(sonra), SOZ = ['hayır', 'kısmen evet', 'çoğunlukla evet'];
      return { soru: 'İşsizlik artınca bütçe açığı da büyüyor mu?', cevap: o === n ? (o ? `${o > 1 ? 'Çoğunlukla' : 'Kısmen'} evet, 2020 öncesinde de sonrasında da.` : 'Veride belirgin bir birliktelik yok.')
        : `2020 öncesinde ${SOZ[o]}. ${n ? `2020 sonrasında ${SOZ[n]}.` : '2020 sonrasında bu birliktelik görülmüyor.'}` };
    },
    // Hanehalkının bankalara borcu (konut_kart.borc): son 52 haftadaki artışın türlere dağılımı
    hanehalki(b) {
      const TUR = { kart: ['kredi kartı', 'kredi kartına'], ihtiyac: ['ihtiyaç kredisi', 'ihtiyaç kredisine'], konut: ['konut kredisi', 'konut kredisine'], tasit: ['taşıt kredisi', 'taşıt kredisine'] };
      if (!b?.toplam || !dolu(...b.toplam)) return null;
      const artis = b.toplam[1] - b.toplam[0]; if (artis <= 0) return null;
      const s = Object.keys(TUR).filter(k => b[k] && dolu(...b[k])).map(k => [k, 100 * (b[k][1] - b[k][0]) / artis]).sort((x, y) => y[1] - x[1]);
      if (s.length < 4) return null;
      return { soru: 'Hanehalkı borcu nereye gidiyor?', cevap: `En çok ${TUR[s[0][0]][1]}. Son 52 haftadaki artışın dağılımı: ${s.filter(x => x[1] >= 1).map(([k, v]) => `${TUR[k][0]} ${yuzde(v, 0)}`).join(', ')}.` };
    },

    // Başlığa soruyu, altına cevabı yazar; kartın eski adı alt başlığın başına taşınır. s null ise kart eski hâline döner
    yaz(kap, s) {
      const bas = kap?.querySelector('.panel-title, .card-title'); if (!bas) return;
      const ad = bas.dataset.ad ??= bas.textContent.trim(), alt = kap.querySelector('.panel-subtitle, .card-sub');
      let c = bas.nextElementSibling; if (!c?.classList.contains('soru-cevap')) { c = document.createElement('div'); c.className = 'soru-cevap'; bas.after(c); }
      bas.textContent = s ? s.soru : ad; c.textContent = s ? s.cevap : ''; c.hidden = !s;
      alt?.querySelector('.soru-ad')?.remove();
      if (s && alt && ad !== s.soru) { const b = document.createElement('b'); b.className = 'soru-ad'; b.textContent = ad + '. '; alt.prepend(b); }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = S; else window.SORU = S;
})();
