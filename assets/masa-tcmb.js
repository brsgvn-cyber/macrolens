/* =========================================================
   TCMB TON MONİTÖRÜ (demo, kural sürümü 2.0, 2027-01-01)
   Veri: data/tcmb_ton.json (her PPK karar metni için puan, dayandığı tam cümle, gerekçe ve karşılaştırılan metin),
   data/site.json (politika faizi, ortalama fonlama maliyeti, sonraki toplantı; her iş günü yenilenir).
   Faiz kararı puana girmez, yanında gösterilir. Tahmin, hedef veya seviye öngörüsü değildir.
   Yeni metin: tcmb_ton.json "metinler" listesinin sonuna satır eklenir. Eklenene kadar sayfa son metnin henüz puanlanmadığını yazar.
   ========================================================= */
const TON = { s: -1, sifir: new Set(), metinler: [], aofm: [], gozcu: null };
const TON_BASLIK = [['ileri', 'İleri yönlendirme'], ['enf', 'Enflasyon'], ['talep', 'Talep'], ['dis', 'Kur ve dış riskler']];
const TON_AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const tonKacis = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tonGun = t => { const [y, m, g] = t.split('-'); return `${+g} ${TON_AY[m - 1]} ${y}`; };
const tonSayi = (v, k = 2) => (v > 0 ? '+' : '') + v.toFixed(k).replace('.', ',');
const tonYuzde = v => '%' + String(+v.toFixed(2)).replace('.', ',');
const tonAd = v => v == null ? 'Puan yok' : v >= 1.5 ? 'Çok şahin' : v >= 0.5 ? 'Şahin' : v > -0.5 ? 'Dengeli' : v > -1.5 ? 'Güvercin' : 'Çok güvercin';
const tonUzunAd = v => tonAd(v) === 'Dengeli' && Math.abs(v) >= 0.15 ? `Dengeli ama ${v > 0 ? 'şahine' : 'güvercine'} yakın` : tonAd(v);
const tonRenk = v => v == null ? 'transparent' : v >= 0.5 ? 'var(--sahin)' : v > -0.5 ? 'var(--denge)' : 'var(--guv)';
const tonKarar = m => m.karar === 0 ? 'Sabit tutuldu' : `${String(Math.abs(m.karar)).replace('.', ',')} puan ${m.karar > 0 ? 'artırıldı' : 'indirildi'}`;
const tonMs = t => Date.parse(t + 'T00:00:00Z');
const tonPuan = v => String(+Math.abs(v).toFixed(2)).replace('.', ',') + ' puan';
const tonOnceki = i => TON.metinler.slice(0, i).reverse().find(q => q.tur !== 'ara' && q.iy != null);
/* Karar günü ve bir hafta sonrası ayrı okunur. Bir hafta = 7 takvim günü; o gün veri yoksa karardan sonraki en yakın önceki iş günü.
   Hedef gün henüz gelmediyse veya veri yoksa "bekleniyor" yazılır, tahmin konmaz. */
function tonFon(m, A) {
  if (!A.length) return { gun: null, hafta: null };
  const h = new Date(tonMs(m.t) + 7 * 864e5).toISOString().slice(0, 10), son = A[A.length - 1].t;
  const f = m.fon || {}, g = f.karar_gunu || A.find(x => x.t === m.t) || null;
  const w = f.hafta_sonra?.v != null ? f.hafta_sonra : son >= h ? A.filter(x => x.t > m.t && x.t <= h).pop() || null : null;
  return { gun: g, hafta: w };
}
const tonFonYaz = o => o ? `${tonYuzde(o.v)}${o.hacim_sifir || TON.sifir.has(o.t) ? '†' : ''}<br><small>${tonGun(o.t)}</small>` : 'Bekleniyor';
const tonKucuk = t => t.toLocaleLowerCase('tr');

function tonCiz(veri, site) {
  const kap = document.getElementById('tcmbTon'); if (!kap || !veri?.metinler?.length) return;
  const M = TON.metinler = veri.metinler, son = M[M.length - 1], T = site?.turkiye || {}, pf = T.politika_faizi || {};
  const A = (T.aofm?.seri || []).filter(x => x.t >= '2023-06-01' && x.v != null);
  TON.aofm = A; TON.sifir = new Set(veri.fonlama?.hacim_sifir || []); TON.taban = veri.baslangic_faizi;
  const fon = A[A.length - 1], faiz = pf.deger ?? son.faiz, eski = fon && pf.karar_tarihi > fon.t, fark = fon && !eski ? +(fon.v - faiz).toFixed(2) : null; /* karardan önceki fonlama yeni faizle karşılaştırılmaz */
  const puanli = [...M].reverse().find(m => m.iy != null), bekleyen = pf.karar_tarihi > son.t;
  const fonMetin = fark == null ? '' : Math.abs(fark) < 0.25 ? 'fonlama politika faizine yakın' : fark > 0 ? 'fonlama daha sıkı' : 'fonlama daha gevşek';
  const fonCumle = fark == null ? '' : Math.abs(fark) < 0.25 ? ' Bankaların TCMB’den borçlanma maliyeti politika faizine yakın.'
    : ` Bankaların TCMB’den borçlanma maliyeti ${tonYuzde(fon.v)}, politika faizi ${tonYuzde(faiz)}: arada ${tonPuan(fark)} fark var.`;
  const oper = fark != null && Math.abs(fark) >= 0.25 ? (veri.operasyon || []).filter(o => o.t <= fon.t && (!o.bitis || o.bitis >= fon.t)).pop() : null;
  const durus = puanli.durus, durusDegisti = M.filter((m, i) => i && m.durus.ad !== M[i - 1].durus.ad).pop();
  const sonraki = pf.sonraki_toplanti > (pf.karar_tarihi || son.t) ? pf.sonraki_toplanti : null;
  if (TON.s < 0 || TON.s >= M.length) TON.s = M.length - 1;
  kap.innerHTML = `
<section class="panel"><h2>Metin ${tonKucuk(tonAd(puanli.iy))}${fonMetin ? ', ' + fonMetin : ''} <span class="demo">DEMO</span></h2>
<p class="ozet">TCMB’nin ${tonGun(puanli.t)} metni bugünkü politikayı ${tonKucuk(tonKacis(durus.ad))} diye anlatıyor. Bundan sonrası için mesajı ${tonKucuk(tonUzunAd(puanli.iy))}.${fonCumle}</p>
${bekleyen ? `<p class="ozet"><b>${tonGun(pf.karar_tarihi)} metni henüz puanlanmadı.</b> Aşağıdaki ton ${tonGun(puanli.t)} metnine aittir.</p>` : ''}
<div class="kutular">
<div class="kutu"><span>İleri yön</span><b>${tonAd(puanli.iy)}, ${tonSayi(puanli.iy)}</b><small>${tonUzunAd(puanli.iy) === tonAd(puanli.iy) ? 'Ölçek -2 ile +2 arası' : tonUzunAd(puanli.iy)}</small></div>
<div class="kutu"><span>Mevcut duruş</span><b>${tonKacis(durus.ad)}</b><small>${tonKacis(durus.neden)}</small></div>
<div class="kutu"><span>Politika faizi</span><b>${tonYuzde(faiz)}${bekleyen ? '' : ', ' + (son.karar === 0 ? 'sabit' : son.karar > 0 ? 'artırıldı' : 'indirildi')}</b><small>${tonGun(pf.karar_tarihi || son.t)} kararı</small><small>Sonraki toplantı: ${sonraki ? tonGun(sonraki) : 'bekleniyor'}</small></div>
<div class="kutu"><span>Ortalama fonlama maliyeti</span><b>${fon ? tonYuzde(fon.v) : 'Bekleniyor'}</b><small>${fon ? tonGun(fon.t) + ' verisi' : 'Veri alınamadı'}</small></div>
<div class="kutu"><span>Aradaki fark</span><b>${fark == null ? 'Bekleniyor' : tonPuan(fark)}</b><small>${fark == null ? (eski ? 'Karardan sonraki fonlama verisi henüz gelmedi' : 'Veri alınamadı') : Math.abs(fark) < 0.25 ? 'Fonlama politika faizine yakın' : `Fonlama, politika faizinin ${fark > 0 ? 'üzerinde' : 'altında'}`}</small></div>
</div>
${oper ? `<p class="not"><b>Fark neden var?</b> ${tonKacis(oper.metin)} Bu, paranın hangi yoldan verildiğiyle ilgili bir uygulamadır. “${tonKacis(durus.ad)}” etiketi bu farktan değil, karar metninin kendi ifadesinden gelir. <a href="${tonKacis(oper.kaynak)}" target="_blank" rel="noopener">${tonKacis(oper.kaynak_ad)}</a></p>` : ''}
<p class="not"><b>Şahin</b>, faizi artırmaya veya yüksek tutmaya yatkın demektir. <b>Güvercin</b>, faizi indirmeye yatkın demektir. MacroLenz değerlendirmesidir, TCMB’nin görüşü değildir.${durusDegisti ? ` Duruş etiketi en son ${tonGun(durusDegisti.t)} metninde değişti: ${tonKacis(tonKucuk(durusDegisti.durus.neden))}.` : ''}</p></section>
<section class="panel"><h3>Metnin tonu ve gerçekleşen faizler</h3><p class="alt">Haziran 2023’ten beri ${M.length} karar metni. Çubuklar metnin <b>bundan sonrası</b> için verdiği mesajı gösterir. Bir çubuğa dokununca o metnin ayrıntısı aşağıda açılır.</p>
<div class="lej"><span><i style="background:var(--sahin)"></i>Şahin</span><span><i style="background:var(--denge)"></i>Dengeli (gri alan, -0,5 ile +0,5 arası)</span><span><i style="background:var(--guv)"></i>Güvercin</span><span><i style="border:2px solid var(--denge);border-radius:50%"></i>Ara toplantı, puansız</span></div>
<svg id="tonGraf" tabindex="0" role="img" aria-label="Üstte karar metinlerinin ileri yön puanı, altta politika faizi ve ortalama fonlama maliyeti. Ok tuşlarıyla metinler arasında gezilir. Bütün değerler bölümün sonundaki tabloda."></svg>
<div class="lej"><span><i class="cz" style="border-color:var(--text-primary)"></i>TCMB politika faizi (bir hafta vadeli repo)</span><span><i class="cz" style="border-color:var(--accent-gold)"></i>TCMB ortalama fonlama maliyeti (bankaların TCMB’den borçlanma faizi)</span></div>
<p class="not">Fonlama çizgisi her iş gününün verisidir. Çizginin kesildiği yerlerde uzun tatil vardır ya da TCMB o gün bankalara fonlama vermemiştir.</p></section>
<div class="iki">
<section class="panel"><div class="secim"><div><h3 id="tonTarih"></h3><p class="alt" id="tonOzet" aria-live="polite"></p></div><div><button id="tonOnce" type="button">Önceki</button><button id="tonSonra" type="button">Sonraki</button></div></div>
<table id="tonAlt"><thead><tr><th>Başlık</th><th>Puan</th><th>Dayandığı cümle ve gerekçe</th><th>Önceki metne göre</th></tr></thead><tbody></tbody></table>
<p class="not" id="tonKars"></p><p class="not" id="tonSinyal"></p>
<p class="not">Cümleler TCMB’nin karar metnindendir. <a id="tonKaynak" href="#" target="_blank" rel="noopener">Metnin kaynağını aç</a></p></section>
<section class="panel"><h3>Söylem ve eylem</h3><p class="alt">Metnin söylediği ile TCMB’nin yaptığı yan yana.</p>
<div class="kay"><table><thead><tr><th>Toplantı</th><th>Ton ve faiz</th><th>Fonlama, karar günü</th><th>Fonlama, bir hafta sonra*</th></tr></thead><tbody>${M.slice(-4).reverse().map(m => { const f = tonFon(m, A); return `<tr><td>${tonGun(m.t)}</td><td><b><i class="nk" style="background:${tonRenk(m.iy)}"></i>${tonAd(m.iy)}</b>${m.iy == null ? '' : ` (${tonSayi(m.iy)})`}<br>${tonYuzde(m.faiz)}<br><small>${tonKarar(m)}</small></td><td>${tonFonYaz(f.gun)}</td><td>${tonFonYaz(f.hafta)}</td></tr>`; }).join('')}</tbody></table></div>
<p class="not">*Karardan 7 takvim günü sonra. O gün veri yoksa ondan önceki en yakın iş günü kullanılır; hücrede verinin kendi tarihi yazar. Bu değer karar günü bilinmiyordu. † işareti, TCMB’nin o gün bankalara fonlama vermediğini gösterir.</p></section></div>
<section class="panel"><details><summary>Puanlar nasıl hesaplanıyor?</summary>
<p>Her başlık -2 ile +2 arasında tam sayı puan alır. Ağırlıklar: ileri yönlendirme %40, enflasyon %25, talep %20, kur ve dış riskler %15. Metinde geçmeyen başlığa “yok” yazılır ve ağırlığı diğerlerine dağıtılır. Metinde geçen ama yön vermeyen başlık 0 alır. İkisi aynı şey değildir.</p>
<p>Toplam önce iki haneye yuvarlanır, sonra adı konur: +1,5 ve üstü çok şahin, +0,5 ile +1,5 arası şahin, -0,5 ile +0,5 arası dengeli, -0,5 ile -1,5 arası güvercin, -1,5 ve altı çok güvercin. Sınırın kendisi (+0,5 veya -0,5) şahin ya da güvercin sayılır. Dengeli bir puan sıfırdan en az 0,15 uzaksa “şahine yakın” veya “güvercine yakın” denir.</p>
<p>İleri yönlendirmede beş şeye ayrı bakılır: koşulsuz faiz artırma sözü (+2, yakında biteceği söyleniyorsa +1), “enflasyon bozulursa artırırız” sözü (+1), açık indirim sinyali (-1 veya -2), adımların büyüklüğü ve zamanlaması için ihtiyat (tek başına 0), önceki metne göre eklenen veya çıkarılan yönlendirme (kaydedilir, tek başına 0). Aynı ifade iki başlıkta sayılmaz.</p>
<p>Faiz kararı, fonlama maliyeti ve mevcut duruş puana girmez. Enflasyon beklentileri ve gıda fiyatları da ayrı başlık değildir. Kural sürümü: ${tonKacis(veri.kural_surumu)}.</p></details>
${tonTestYaz(veri.test)}
<details><summary>Yapay zekâ okumasına ne kadar güvenilir?</summary>
<p>Metinleri yapay zekâ modeli okudu: ${tonKacis(veri.model)}. Okuma tarihi ${tonGun(veri.okuma_tarihi)}, o günkü kural sürümü ${tonKacis(veri.okuma_kurali)}. 34 metin, tarihi ve kararı gizlenerek üç kez ayrı okundu. 26 Aralık 2024 ve 20 Mart 2025 metinleri bir kez okundu.</p>
<p>Bugünkü puanlar 2.0 kuralıyla bu okumalardan yola çıkılarak düzeltildi. Düzeltme gizli yapılmadı: metinlerin tarihi biliniyordu. Ayrıca model, tarihi gizlense bile bilinen bir metni tanıyabilir. Üç okumanın birbirini tutması tutarlılığı gösterir, puanın doğru olduğunu kanıtlamaz. Bağımsız bir uzman denetimi yapılmadı.</p>
<p>Yedi toplantıda puanı piyasa yorumlarıyla da karşılaştırdık; altısı aynı yöndeydi, Temmuz 2026 değildi. “Aynı yön”, puanın işaretiyle yorumcuların çoğunun metni okuma biçiminin örtüşmesidir. Toplantıları biz seçtik ve 1.0 puanlarını kullandık; bu bir örnektir, kanıt değildir.</p></details>
<details><summary>Bütün metinler</summary><div class="kay"><table><thead><tr><th>Toplantı</th><th>İleri yön</th><th>Duruş</th><th>Karar</th><th>Fonlama, karar günü</th><th>Fonlama, bir hafta sonra</th><th>Üç okuma (kural 1.0)</th></tr></thead><tbody>${[...M].reverse().map(m => { const f = tonFon(m, A); return `<tr><td style="white-space:nowrap">${tonGun(m.t)}${m.tur === 'ara' ? '<br><small>Ara toplantı</small>' : ''}</td><td class="p">${m.iy == null ? 'Toplam yok' : tonSayi(m.iy) + ' ' + tonAd(m.iy)}</td><td>${tonKacis(m.durus.ad)}</td><td>${tonYuzde(m.faiz)}<br><small>${tonKarar(m)}</small></td><td>${tonFonYaz(f.gun)}</td><td>${tonFonYaz(f.hafta)}</td><td style="white-space:nowrap">${m.tur === 'ara' ? 'Toplam yok' : (m.okuma || []).map(o => tonSayi(tonTopla(o))).join(' / ') || 'Kayıt yok'}</td></tr>`; }).join('')}</tbody></table></div>
<p class="not">† O gün TCMB’nin bankalara verdiği toplam fonlama sıfırdı. Yazılan oran o gün verilmiş bir paranın maliyeti değildir.</p></details>
<p class="not">Son güncelleme: karar metinleri ${tonGun(veri.guncelleme)}, fonlama verisi ${fon ? tonGun(fon.t) : 'bekleniyor'}. Kaynaklar: TCMB PPK karar metinleri; fonlama maliyeti TCMB EVDS, TP.APIFON4 (yüzde, iş günü). Bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.</p></section>`;
  const el = id => document.getElementById(id);
  el('tonOnce').onclick = () => tonSec(TON.s - 1); el('tonSonra').onclick = () => tonSec(TON.s + 1);
  el('tonGraf').onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); tonSec(TON.s + k); } };
  TON.gozcu?.disconnect(); TON.gozcu = new ResizeObserver(tonGrafik); TON.gozcu.observe(el('tonGraf'));
  tonSec(TON.s);
}

function tonTopla(o) {
  const a = [40, 25, 20, 15]; let t = 0, w = 0; o.forEach((v, i) => { if (v != null) { t += v * a[i]; w += a[i]; } });
  const x = t * 100 / w; return Math.sign(x) * Math.round(Math.abs(x) + 1e-9) / 100;
}
function tonTestYaz(t) {
  if (!t) return '';
  const o = x => `${x.dogru} / ${x.n} (%${String(x.oran).replace('.', ',')})`, K = t.ton.tablo, Y = ['artış', 'sabit', 'indirim'];
  return `<details><summary>Ton, sonraki faiz kararını bildi mi?</summary>
<p><b>Kısa cevap: kolay yöntemden daha iyi bilmedi.</b> Aşağıdaki geçmişe dönük bir denemedir, canlı tahmin başarısı değildir. Hedef, bir sonraki olağan PPK kararının yönüdür. +0,5 ve üstü “artış”, -0,5 ve altı “indirim”, arası “sabit” sayıldı. Bu eşikler tahmin için kanıtlanmış değildir.</p>
<div class="kay"><table><thead><tr><th>Yöntem</th><th>Bütün dönem</th><th>Her adımda yalnız geçmişi bilen deneme</th></tr></thead><tbody>
<tr><td>Ton puanı</td><td>${o(t.ton)}</td><td>${o(t.yuruyen.ton)}</td></tr><tr><td>Hep “sabit” de</td><td>${o(t.sabit)}</td><td>${o(t.yuruyen.sabit)}</td></tr><tr><td>Son kararı tekrarla</td><td>${o(t.tekrar)}</td><td>${o(t.yuruyen.tekrar)}</td></tr></tbody></table></div>
<p>Ton puanının bütün dönemdeki tahminleri (satır gerçekleşen, sütun tahmin):</p>
<div class="kay"><table><thead><tr><th>Gerçekleşen</th>${Y.map(y => `<th>${y} dedi</th>`).join('')}<th>Doğru</th></tr></thead><tbody>${Y.map(a => `<tr><td>${a}</td>${Y.map(b => `<td>${K[a][b]}</td>`).join('')}<td>${t.ton.sinif[a][0]} / ${t.ton.sinif[a][1]}</td></tr>`).join('')}</tbody></table></div>
<p>Puanların sıralaması daha bilgili: indirimden önceki metinler genelde daha düşük puan almış. Bunu ölçen sayı (AUC; 0,5 rastgele, 1 kusursuz) ${String(t.auc.toFixed(2)).replace('.', ',')}. Ancak gözlem az ve indirimler art arda geldiği için bu sayı gelecekte aynı sonucu vereceğini göstermez. Ara toplantı hedefe katılınca ton yine ${t.herhangi.ton.dogru} / ${t.herhangi.ton.n} bildi.</p></details>`;
}

function tonGrafik() {
  const svg = document.getElementById('tonGraf'), M = TON.metinler, w = svg?.clientWidth; if (!w) return;
  const bit = Math.max(tonMs(M[M.length - 1].t), TON.aofm.length ? tonMs(TON.aofm[TON.aofm.length - 1].t) : 0) + 9 * 864e5, T0 = tonMs('2023-06-01');
  const L = 40, R = 8, A = 20, H1 = 210, B = H1 + 62, H2 = 120;
  const x = t => L + (tonMs(t) - T0) / (bit - T0) * (w - L - R), y = v => A + (2 - v) / 4 * (H1 - A), z = v => B + (55 - v) / 50 * H2;
  const araSifir = (a, b) => [...TON.sifir].some(s => s > a && s < b);
  const bw = Math.max(4, Math.min(12, (w - L - R) / 58));
  const cizgi = (v, f, e) => `<line x1="${L}" x2="${w - R}" y1="${f(v)}" y2="${f(v)}" stroke="var(--border-subtle)"/><text x="${L - 7}" y="${f(v) + 4}" text-anchor="end">${e}</text>`;
  let o = `<rect x="${L}" y="${y(0.5)}" width="${w - L - R}" height="${y(-0.5) - y(0.5)}" fill="var(--denge)" fill-opacity=".16"/>`;
  for (const v of [2, 1, 0, -1, -2]) o += cizgi(v, y, (v > 0 ? '+' : '') + v);
  o += `<text x="${L + (w - L - R) * 0.62}" y="${y(2) + 15}">Şahin: +0,5 ve üstü</text><text x="${L + 4}" y="${y(-2) - 7}">Güvercin: -0,5 ve altı</text>`;
  const sx = x(M[TON.s].t); o += `<line x1="${sx}" x2="${sx}" y1="${A}" y2="${B + H2}" stroke="var(--accent-gold)" stroke-width="1.5"/>`;
  M.forEach((m, i) => {
    const c = x(m.t);
    if (m.tur === 'ara' || m.iy == null) { o += `<circle cx="${c}" cy="${y(0)}" r="4" fill="var(--bg-panel)" stroke="var(--denge)" stroke-width="2"/>`; return; }
    const h = Math.max(3, Math.abs(y(m.iy) - y(0)));
    o += `<rect x="${c - bw / 2}" y="${m.iy >= 0 ? y(0) - h : y(0)}" width="${bw}" height="${h}" rx="2" fill="${tonRenk(m.iy)}" opacity="${i === TON.s ? 1 : 0.78}"><title>${tonGun(m.t)}: ${tonSayi(m.iy)}, ${tonAd(m.iy)}</title></rect>`;
  });
  o += `<text x="${L}" y="${B - 14}" style="font-weight:700;fill:var(--text-primary)">Gerçekleşen faizler, %</text>`;
  for (const v of [50, 30, 10]) o += cizgi(v, z, v);
  let p = `M${x('2023-06-01')},${z(TON.taban)}`; for (const m of M) p += `H${x(m.t)}V${z(m.faiz)}`;
  p += `H${TON.aofm.length ? x(TON.aofm[TON.aofm.length - 1].t) : w - R}`;
  if (TON.aofm.length) o += `<path d="${TON.aofm.filter(a => !TON.sifir.has(a.t)).map((a, i, q) => (i && tonMs(a.t) - tonMs(q[i - 1].t) <= 6 * 864e5 && !araSifir(q[i - 1].t, a.t) ? 'L' : 'M') + x(a.t).toFixed(1) + ',' + z(a.v).toFixed(1) + (i && q[i + 1] && araSifir(a.t, q[i + 1].t) && araSifir(q[i - 1].t, a.t) ? 'h1' : '')).join('')}" fill="none" stroke="var(--accent-gold)" stroke-width="2"/>`;
  o += `<path d="${p}" fill="none" stroke="var(--text-primary)" stroke-width="2"/>`;
  for (let yil = 2024; tonMs(yil + '-01-01') < bit; yil++) { const q = x(yil + '-01-01'); o += `<line x1="${q}" x2="${q}" y1="${B + H2}" y2="${B + H2 + 5}" stroke="var(--text-muted)"/>${q < w - 40 ? `<text x="${q + 4}" y="${B + H2 + 18}">${yil}</text>` : ''}`; }
  svg.setAttribute('height', B + H2 + 28); svg.innerHTML = o;
  svg.onclick = e => { const k = e.clientX - svg.getBoundingClientRect().left; let b = 0; M.forEach((m, i) => { if (Math.abs(x(m.t) - k) < Math.abs(x(M[b].t) - k)) b = i; }); tonSec(b); };
}

function tonSec(i) {
  const M = TON.metinler, el = id => document.getElementById(id);
  TON.s = Math.max(0, Math.min(M.length - 1, i));
  const m = M[TON.s], o = tonOnceki(TON.s), ara = m.tur === 'ara', atlanan = o ? M.slice(M.indexOf(o) + 1, TON.s).filter(q => q.tur === 'ara') : [];
  el('tonTarih').textContent = tonGun(m.t) + (ara ? ' (ara toplantı)' : '');
  el('tonOzet').textContent = `${m.iy != null ? `İleri yön ${tonSayi(m.iy)}, ${tonKucuk(tonAd(m.iy))}` : ara ? 'Ara toplantı, toplam puan verilmez' : 'Toplam puan yok'}. Politika faizi ${tonYuzde(m.faiz)}, ${tonKucuk(tonKarar(m))}.${m.ara_not ? ' ' + m.ara_not : ''}`;
  el('tonAlt').tBodies[0].innerHTML = TON_BASLIK.map(([k, b]) => {
    const v = m[k], e = o?.[k], w = m.kelime?.[k], f = w ? w.ad : v == null || e == null ? 'Karşılaştırılamıyor' : v > e ? 'Puan yükseldi' : v < e ? 'Puan düştü' : 'Puan aynı';
    return `<tr><td>${b}</td><td class="p"><i class="nk" style="background:${v == null ? 'transparent' : v > 0 ? 'var(--sahin)' : v < 0 ? 'var(--guv)' : 'var(--denge)'}"></i>${v == null ? 'Yok' : tonSayi(v, 0)}</td><td>${v == null ? 'Metinde geçmiyor' : `“${tonKacis(m.q[k].cumle)}”<br><small>${tonKacis(m.q[k].neden)}</small>`}</td><td>${tonKacis(f)}${w ? `<br><small>${tonKacis(w.neden)}</small>` : v != null && e != null && v !== e ? `<br><small>${tonSayi(e, 0)} idi</small>` : ''}</td></tr>`;
  }).join('');
  el('tonKars').textContent = o ? `Karşılaştırılan metin: ${tonGun(o.t)}, bir önceki olağan toplantı.${atlanan.length ? ` ${atlanan.map(q => tonGun(q.t)).join(', ')} ara toplantısı karşılaştırmaya alınmadı.` : ''}` : 'Karşılaştırılacak daha eski metin yok.';
  const g = m.sinyal || {}, var_ = x => x ? 'var' : 'yok';
  el('tonSinyal').textContent = `İleri yönlendirme sinyalleri: koşulsuz artırma sözü ${var_(g.A)}; “bozulursa artırırız” sözü ${var_(g.B)}; indirim sinyali ${var_(g.C)}; adımlar için ihtiyat ${var_(g.D)}.${g.eklenen?.length ? ` Önceki metne göre eklenen: ${g.eklenen.join(', ')}.` : ''}${g.cikan?.length ? ` Çıkarılan: ${g.cikan.join(', ')}.` : ''}`;
  el('tonKaynak').href = m.url; el('tonOnce').disabled = TON.s === 0; el('tonSonra').disabled = TON.s === M.length - 1;
  tonGrafik();
}
