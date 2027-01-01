/* =========================================================
   TCMB TON MONİTÖRÜ (demo, kural sürümü 2.0, 2027-01-01)
   Veri: data/tcmb_ton.json (her PPK karar metni için puan, dayandığı tam cümle, gerekçe ve karşılaştırılan metin),
   data/site.json (politika faizi, ortalama fonlama maliyeti, sonraki toplantı; her iş günü yenilenir).
   Faiz kararı puana girmez, yanında gösterilir. Tahmin, hedef veya seviye öngörüsü değildir.
   Yeni metin: tcmb_ton.json "metinler" listesinin sonuna satır eklenir. Eklenene kadar sayfa son metnin henüz puanlanmadığını yazar.
   ========================================================= */
const TON = { s: -1, sifir: new Set(), metinler: [], aofm: [], gozcu: null, bekle: 0 };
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
  clearTimeout(TON.bekle); if (kap.querySelector('.buyuk')) { TON.bekle = setTimeout(() => tonCiz(veri, site), 3000); return; } /* grafik büyükken kart yenilenmez, kapanınca yenilenir */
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
<div class="ikiz">
<section class="panel"><div class="bas"><h3>Metnin tonu</h3><button type="button" data-buyut-ac>Büyüt</button></div><p class="alt">Haziran 2023’ten beri ${M.length} karar metni. Çubuklar metnin <b>bundan sonrası</b> için verdiği mesajı gösterir.<span class="ekran"> Bir çubuğa basınca o metnin ayrıntısı aşağıda açılır.</span></p>
<div class="lej"><span><i style="background:var(--sahin)"></i>Şahin</span><span><i style="background:var(--denge)"></i>Dengeli (gri alan)</span><span><i style="background:var(--guv)"></i>Güvercin</span><span><i style="border:2px solid var(--denge);border-radius:50%"></i>Ara toplantı, puansız</span></div>
<div class="tongraf"><svg id="tonGraf" data-buyut tabindex="0" role="img" aria-label="Karar metinlerinin ileri yön puanı. Ok tuşlarıyla metinler arasında gezilir, Enter tuşuyla grafik büyür."></svg></div><p class="alt secili"></p></section>
<section class="panel"><div class="bas"><h3>Gerçekleşen faizler, %</h3><button type="button" data-buyut-ac>Büyüt</button></div><p class="alt">Politika faizi ve bankaların TCMB’den borçlanma faizi. Çizginin kesildiği günlerde uzun tatil vardır ya da TCMB bankalara fonlama vermemiştir.</p>
<div class="lej"><span><i class="cz" style="border-color:var(--text-primary)"></i>TCMB politika faizi</span><span><i class="cz" style="border-color:var(--accent-gold)"></i>TCMB ortalama fonlama maliyeti</span></div>
<div class="tongraf"><svg id="tonFaiz" data-buyut tabindex="0" role="img" aria-label="TCMB politika faizi ve ortalama fonlama maliyeti, Haziran 2023’ten bugüne. Enter tuşuyla grafik büyür."></svg></div><p class="alt secili"></p></section></div>
<div class="iki">
<section class="panel"><div class="secim"><div><h3 id="tonTarih"></h3><p class="alt" id="tonOzet" aria-live="polite"></p></div><div><button id="tonOnce" type="button">Önceki</button><button id="tonSonra" type="button">Sonraki</button></div></div>
<table id="tonAlt"><thead><tr><th>Başlık</th><th>Puan</th><th>Dayandığı cümle ve gerekçe</th><th>Önceki metne göre</th></tr></thead><tbody></tbody></table>
<p class="not" id="tonKars"></p><p class="not" id="tonSinyal"></p>
<p class="not">Kaynak: <a id="tonKaynak" href="#" target="_blank" rel="noopener">TCMB</a>. Puanlar MacroLenz değerlendirmesidir.</p></section>
<section class="panel"><h3>Söylem ve eylem</h3><p class="alt">Metnin söylediği ile TCMB’nin yaptığı yan yana.</p>
<div class="kay"><table><thead><tr><th>Toplantı</th><th>Ton ve faiz</th><th>Fonlama, karar günü</th><th>Fonlama, bir hafta sonra*</th></tr></thead><tbody>${M.slice(-4).reverse().map(m => { const f = tonFon(m, A); return `<tr><td>${tonGun(m.t)}</td><td><span class="ton-ad"><b><i class="nk" style="background:${tonRenk(m.iy)}"></i>${tonAd(m.iy)}</b>${m.iy == null ? '' : ` (${tonSayi(m.iy)})`}</span><br>${tonYuzde(m.faiz)}<br><small>${tonKarar(m)}</small></td><td>${tonFonYaz(f.gun)}</td><td>${tonFonYaz(f.hafta)}</td></tr>`; }).join('')}</tbody></table></div>
<p class="not">*Karardan 7 takvim günü sonra. O gün veri yoksa ondan önceki en yakın iş günü kullanılır; hücrede verinin kendi tarihi yazar. Bu değer karar günü bilinmiyordu. † işareti, TCMB’nin o gün bankalara fonlama vermediğini gösterir.</p></section></div>`;
  const el = id => document.getElementById(id);
  el('tonOnce').onclick = () => tonSec(TON.s - 1); el('tonSonra').onclick = () => tonSec(TON.s + 1);
  el('tonGraf').onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); tonSec(TON.s + k); } };
  TON.gozcu?.disconnect(); TON.gozcu = new ResizeObserver(tonGrafik); kap.querySelectorAll('.tongraf').forEach(x => TON.gozcu.observe(x));
  tonSec(TON.s);
}

/* İki grafik aynı zaman eksenini kullanır ve seçili metnin tarihi ikisinde de işaretlenir. Büyütme: assets/buyut.js */
function tonGrafik() {
  const M = TON.metinler, sonA = TON.aofm[TON.aofm.length - 1], T0 = tonMs('2023-06-01');
  const bit = Math.max(tonMs(M[M.length - 1].t), sonA ? tonMs(sonA.t) : 0) + 9 * 864e5;
  const kur = (id, ust, alt, ciz) => {
    const svg = document.getElementById(id), w = svg?.clientWidth; if (!w) return;
    const H = svg.closest('.buyuk') ? Math.max(260, svg.parentElement.clientHeight) : w < 420 ? 240 : 290, L = 36, R = 8, A = 14, B = H - 28;
    const x = t => L + (tonMs(t) - T0) / (bit - T0) * (w - L - R), y = v => A + (ust - v) / (ust - alt) * (B - A);
    const cizgi = (v, e) => `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border-subtle)"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${e}</text>`;
    const sx = x(M[TON.s].t), isaret = `<line x1="${sx}" x2="${sx}" y1="${A}" y2="${B}" stroke="var(--accent-gold)" stroke-width="1.5"/>`;
    let yillar = '';
    for (let yil = 2024; tonMs(yil + '-01-01') < bit; yil++) { const q = x(yil + '-01-01'); yillar += `<line x1="${q}" x2="${q}" y1="${B}" y2="${B + 5}" stroke="var(--text-muted)"/>${q < w - 40 ? `<text x="${q + 4}" y="${B + 18}">${yil}</text>` : ''}`; }
    svg.setAttribute('height', H); svg.innerHTML = ciz({ svg, w, L, R, x, y, cizgi, isaret }) + yillar;
  };
  kur('tonGraf', 2, -2, ({ svg, w, L, R, x, y, cizgi, isaret }) => {
    const bw = Math.max(4, Math.min(16, (w - L - R) / 58)), kutu = [];
    let o = `<rect x="${L}" y="${y(0.5)}" width="${w - L - R}" height="${y(-0.5) - y(0.5)}" fill="var(--denge)" fill-opacity=".16"/>`;
    for (const v of [2, 1, 0, -1, -2]) o += cizgi(v, (v > 0 ? '+' : '') + v);
    o += `<text x="${L + (w - L - R) * 0.62}" y="${y(2) + 15}">Şahin: +0,5 ve üstü</text><text x="${L + 4}" y="${y(-2) - 7}">Güvercin: -0,5 ve altı</text>` + isaret;
    M.forEach((m, i) => {
      const c = x(m.t);
      if (m.tur === 'ara' || m.iy == null) { kutu.push([c, y(0), y(0)]); o += `<circle cx="${c}" cy="${y(0)}" r="4" fill="var(--bg-panel)" stroke="var(--denge)" stroke-width="2"/>`; return; }
      const h = Math.max(3, Math.abs(y(m.iy) - y(0))), u = m.iy >= 0 ? y(0) - h : y(0); kutu.push([c, u, u + h]);
      o += `<rect class="cubuk" x="${c - bw / 2}" y="${u}" width="${bw}" height="${h}" rx="2" fill="${tonRenk(m.iy)}" opacity="${i === TON.s ? 1 : 0.78}"><title>${tonGun(m.t)}: ${tonSayi(m.iy)}, ${tonAd(m.iy)}</title></rect>`;
    });
    /* Çubuğa (çevresinde küçük bir payla) basmak metni seçer; grafiğin kalanına basmak grafiği büyütür */
    const bul = e => { const k = svg.getBoundingClientRect(), a = e.clientX - k.left, b = e.clientY - k.top; let s = -1, d = Math.max(bw / 2 + 2, 10);
      kutu.forEach(([c, u, t], i) => { const f = Math.abs(c - a); if (f <= d && b >= u - 14 && b <= t + 14) { d = f; s = i; } }); return s; };
    svg.onclick = e => { const i = bul(e); if (i >= 0) { e.stopPropagation(); tonSec(i); } };
    svg.onmousemove = e => { svg.style.cursor = bul(e) >= 0 ? 'pointer' : ''; };
    return o;
  });
  kur('tonFaiz', 55, 5, ({ w, R, x, y, cizgi, isaret }) => {
    const araSifir = (a, b) => [...TON.sifir].some(s => s > a && s < b);
    let o = ''; for (const v of [50, 40, 30, 20, 10]) o += cizgi(v, v);
    o += isaret;
    let p = `M${x('2023-06-01')},${y(TON.taban)}`; for (const m of M) p += `H${x(m.t)}V${y(m.faiz)}`;
    p += `H${sonA ? x(sonA.t) : w - R}`;
    if (sonA) o += `<path d="${TON.aofm.filter(a => !TON.sifir.has(a.t)).map((a, i, q) => (i && tonMs(a.t) - tonMs(q[i - 1].t) <= 6 * 864e5 && !araSifir(q[i - 1].t, a.t) ? 'L' : 'M') + x(a.t).toFixed(1) + ',' + y(a.v).toFixed(1) + (i && q[i + 1] && araSifir(a.t, q[i + 1].t) && araSifir(q[i - 1].t, a.t) ? 'h1' : '')).join('')}" fill="none" stroke="var(--accent-gold)" stroke-width="2"/>`;
    return o + `<path d="${p}" fill="none" stroke="var(--text-primary)" stroke-width="2"/>`;
  });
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
  const f = tonFon(m, TON.aofm).gun;
  document.querySelectorAll('#tcmbTon .secili').forEach((p, j) => { p.textContent = `Seçili metin: ${tonGun(m.t)}. ` + (j ? `Politika faizi ${tonYuzde(m.faiz)}${f ? `, karar günü fonlama ${tonYuzde(f.v)}` : ''}.` : m.iy == null ? 'Ara toplantı, puan yok.' : `${tonAd(m.iy)}, ${tonSayi(m.iy)}. Ayrıntısı sayfadaki tabloda.`); });
  tonGrafik();
}
