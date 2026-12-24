// Kart altı not metinleri: node --test tests/tazelik.test.js
const test = require('node:test');
const assert = require('node:assert');
const { not } = require('../assets/tazelik.js');

const metin = (s, an) => not([].concat(s), new Date(an)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const H = { ad: '', kaynak: 'TCMB EVDS', son: '2026-12-18', siklik: 'haftalik', tur: 'resmi', sonraki: '2026-12-31', saat: '14:30', cekildi: '2026-12-24T21:00:00+00:00' };

test('resmî tarih', () => {
  const m = metin(H, '2026-12-25T06:00:00Z');
  assert.match(m, /KAYNAKLI Son gözlem: 18 Aralık 2026 · Sonraki güncelleme: 31 Aralık 2026, 14\.30 · Kaynak: TCMB EVDS/);
  assert.doesNotMatch(m, /Güncel değil/);
});
test('yayın saati geçti, veri gelmedi', () => {
  assert.match(metin(H, '2026-12-31T12:00:00Z'), /siteye henüz alınmadı.*Yeni veri bekleniyor/);
  assert.match(metin(H, '2027-01-02T12:00:00Z'), /siteye henüz alınmadı.*Güncel değil/);
});
test('tahmini ay açıkça işaretlenir', () => {
  const s = { ...H, son: '2026-12-01', siklik: 'aylik', tur: 'tahmini', sonraki: '2027-01', saat: undefined };
  assert.match(metin(s, '2026-12-25T06:00:00Z'), /Son gözlem: Aralık 2026 .*Ocak 2027 \(tahmini\)/);
  assert.match(metin(s, '2027-02-02T06:00:00Z'), /Güncel olmayabilir/);
});
test('Aralık tahmini yıl sonunda bozulmaz', () => {
  const s = { ...H, son: '2026-11-01', siklik: 'aylik', tur: 'tahmini', sonraki: '2026-12', saat: undefined };
  assert.doesNotMatch(metin(s, '2026-12-30T06:00:00Z'), /Güncel olmayabilir/);
  assert.match(metin(s, '2027-01-02T06:00:00Z'), /Güncel olmayabilir/);
});
test('çeyreklik ve takvimsiz seri', () => {
  const m = metin({ ...H, son: '2026-07-01', siklik: 'ceyreklik', tur: 'yok', sonraki: undefined }, '2026-12-25T06:00:00Z');
  assert.match(m, /2026 3\. çeyrek .*yayın tarihi resmî takvimde yok/);
});
test('çekim hatası son başarılı veriyi belirtir', () => {
  assert.match(metin({ ...H, hata: '2026-12-25T07:00:00+00:00' }, '2026-12-25T08:00:00Z'), /Son çekim başarısız, 25 Aralık 2026 tarihinde alınan son başarılı veri gösteriliyor/);
});
test('günlük seri uzun süre yenilenmezse', () => {
  const s = { ...H, son: '2026-12-23', siklik: 'gunluk', tur: 'gunluk', sonraki: '2026-12-25', saat: undefined };
  assert.match(metin(s, '2026-12-24T21:30:00Z'), /25 Aralık 2026 \(her iş günü\)/);
  assert.match(metin(s, '2027-01-05T09:00:00Z'), /Güncel değil/);
});
test('çok serili kartta her serinin kendi satırı olur', () => {
  const m = metin([{ ...H, ad: 'Kredi' }, { ...H, ad: 'TÜFE', son: '2026-11-01', siklik: 'aylik', tur: 'tahmini', sonraki: '2027-01' }], '2026-12-25T06:00:00Z');
  assert.match(m, /Kredi · Son gözlem: 18 Aralık 2026/);
  assert.match(m, /TÜFE · Son gözlem: Kasım 2026/);
});
