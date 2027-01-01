// Soru-cevap başlıkları: node --test tests/soru.test.js
const test = require('node:test');
const assert = require('node:assert');
const S = require('../assets/soru.js');

const seri = (...v) => v.map(([t, tahvil, anket]) => ({ t, tahvil, anket }));
test('tahvil: kopma ayı ilk 10 puan aşımıdır, sonraki aşımlar tarihi değiştirmez', () => {
  const d = { seri: seri(['2025-02-28', 27, 19], ['2025-03-31', 33.1, 18.9], ['2025-12-31', 28, 19.2], ['2026-03-31', 35.8, 18.9]) };
  assert.equal(S.tahvil(d).cevap, "Mart 2025'te. Fark bugün 17 puan.");
  assert.equal(S.tahvil({ seri: seri(['2025-02-28', 27, 19]) }), null);
});
const bg = (e, n, r) => ({ monthlyData: [{ month: '2026-11', ...e, realActual: r }], ozet: { enflasyon: { seri: n } } });
test('enflasyon: beklentinin üstünde ve altında', () => {
  assert.equal(S.enflasyon(bg({ infActual: 30.08, infExpected: 23.49 }, 74)).cevap, "Evet, 74 aydır. Kasım 2026'da %30,1 oldu; bir yıl önceki beklenti %23,5 idi.");
  assert.match(S.enflasyon(bg({ infActual: 20, infExpected: 23.49 }, 0)).cevap, /^Hayır\. /);
  assert.equal(S.enflasyon(bg({ infActual: null, infExpected: 1 }, 0)), null);
});
test('reel faiz: pozitif, negatif, beklentili oran yoksa yazılmaz', () => {
  assert.equal(S.reelFaiz(bg({}, 0, 4.551), [{ a: '2026-11', rf: 9.642 }]).cevap, "Kasım 2026'da %4,6. 12 ay sonrasının enflasyon beklentisiyle hesaplanınca %9,6.");
  const n = S.reelFaiz(bg({}, 0, -13.5), []);
  assert.equal(n.soru, 'Reel faiz pozitif mi?'); assert.equal(n.cevap, "Hayır. Kasım 2026'da -%13,5.");
});
test('kredi: hızlı, yavaş, yakın', () => {
  const k = (kredi, gsyh) => S.kredi([{ c: '2026-Ç3', kredi, gsyh }]).cevap;
  assert.equal(k(35.271, 32.809), 'Evet, 2,5 puan. 2026 üçüncü çeyrekte krediler yıllık %35,3, nominal GSYH %32,8 büyüdü.');
  assert.match(k(30, 32), /^Hayır, 2,0 puan yavaş\./); assert.match(k(30.2, 30), /^Hızları birbirine yakın\./);
});
test('asgari ücret: son açlık sınırı ayında geçerli ücret, yeni dönemin ücreti yoksa ortak son dönem', () => {
  const g = { donem: ['2026-01', '2026-07'], aclik: [31223.88, 36939.87], asgari: [28075.5, 28075.5], son_aclik: { ay: '2026-11', v: 39507.96 } };
  assert.equal(S.asgari(g).cevap, "Hayır. Kasım 2026'da açlık sınırı 39.508 TL, net asgari ücret 28.076 TL.");
  assert.match(S.asgari({ ...g, son_aclik: { ay: '2027-01', v: 41000 } }).cevap, /Temmuz 2026'da açlık sınırı 36\.940 TL/);
  assert.match(S.asgari({ donem: ['2024-01'], aclik: [15048.89], asgari: [17002.12] }).cevap, /^Evet\. Ocak 2024'te/);
});
test('dış borç: pay yoksa soru gösterilmez', () => {
  assert.equal(S.disBorc({ deger: 149.5, vade_payi: { pay: 43.7 } }).cevap, 'Vadesi bir yıl içinde dolan pay %44. Bu borç, brüt rezervin 1,5 katı.');
  assert.equal(S.disBorc({ deger: 149.5 }), null);
});
test('istihdam: soru işsizliğin yönüne göre kurulur', () => {
  const y = (y0, y1, x0, x1) => Array.from({ length: 15 }, (_, i) => { const t = new Date(Date.UTC(2025, 7 + i, 1)); return { t: t.toISOString().slice(0, 7), x: i < 3 ? x0 : x1, y: i < 3 ? y0 : y1 }; });
  const d = S.istihdam(y(8.5, 8.2, 49, 48.4));
  assert.equal(d.soru, 'İşsizlik düşerken istihdam oranı artıyor mu?');
  assert.equal(d.cevap, 'Hayır. Son bir yılda ikisi de düştü: işsizlik oranı 0,3 puan, istihdam oranı 0,6 puan.');
  assert.match(S.istihdam(y(8.5, 8.2, 48, 49)).cevap, /^Evet\. .*işsizlik oranı 0,3 puan düştü, istihdam oranı 1,0 puan arttı/);
  assert.equal(S.istihdam(y(8.5, 8.4, 48, 48.1)).soru, 'İstihdam oranı artıyor mu?');
  assert.match(S.istihdam(y(8, 9, 48, 48.1)).soru, /^İşsizlik artarken/);
  assert.equal(S.istihdam(y(8, 9, 48, 48).slice(3)), null);
});
test('hanehalkı: paylar artıştan, borç azaldıysa soru yok', () => {
  const b = { toplam: [5473.8, 7175.4], konut: [668.7, 873.1], tasit: [50, 43.4], ihtiyac: [2111.2, 2734.8], kart: [2644, 3524] };
  assert.equal(S.hanehalki(b).cevap, 'En çok kredi kartına. Son 52 haftadaki artışın dağılımı: kredi kartı %52, ihtiyaç kredisi %37, konut kredisi %12.');
  assert.equal(S.hanehalki({ ...b, toplam: [7000, 6900] }), null); assert.equal(S.hanehalki(undefined), null);
});
test('reel faiz: tek yöntem (Fisher), veri yoksa boş', () => {
  assert.equal(S.reelOran(36, 24.11).toFixed(2), '9.58'); assert.equal(S.reelOran(36, 30.08).toFixed(2), '4.55');
  assert.equal(S.reelOran(null, 24), null); assert.equal(S.reelOran(36, undefined), null);
});
test('bütçe ve işsizlik: cevap 2020 öncesi ve sonrası korelasyona göre kurulur, kısa seride soru yok', () => {
  const s = (yon1, yon2) => Array.from({ length: 96 }, (_, i) => { const u = 9 + Math.sin(i / 5); return { t: `${2016 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`, u, b: -2 - (i < 48 ? yon1 : yon2) * (u - 9) }; });
  assert.ok(Math.abs(S.butceIliski(s(1, -1)).once - 1) < 1e-9); assert.ok(Math.abs(S.butceIliski(s(1, -1)).sonra + 1) < 1e-9);
  assert.match(S.butceIssizlik(s(1, -1)).cevap, /^2020 öncesinde çoğunlukla evet\. 2020 sonrasında bu birliktelik görülmüyor/);
  assert.match(S.butceIssizlik(s(1, 1)).cevap, /^Çoğunlukla evet/);
  assert.match(S.butceIssizlik(s(-1, -1)).cevap, /belirgin bir birliktelik yok/);
  assert.equal(S.butceIssizlik(s(1, 1).slice(0, 50)), null); assert.equal(S.butceIssizlik(undefined), null);
});
