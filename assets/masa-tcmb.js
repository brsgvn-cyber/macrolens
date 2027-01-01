/* =========================================================
   TCMB TON MONİTÖRÜ (demo, 2027-01-01)
   Veri: data/tcmb_ton.json (her PPK karar metni için puan ve dayandığı ifade; karardan sonra elle eklenir),
   data/site.json (politika faizi, ortalama fonlama maliyeti, sonraki toplantı; her iş günü yenilenir).
   Faiz kararı puana girmez, yanında gösterilir. Tahmin, hedef veya seviye öngörüsü değildir.
   Yeni metin: tcmb_ton.json "metinler" listesinin sonuna satır eklenir. Eklenene kadar sayfa son metnin henüz puanlanmadığını yazar.
   ========================================================= */
const TON = { s: -1, metinler: [], aofm: [], gozcu: null };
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
const tonKucuk = t => t.toLocaleLowerCase('tr');

function tonCiz(veri, site) {
  const kap = document.getElementById('tcmbTon'); if (!kap || !veri?.metinler?.length) return;
  const M = TON.metinler = veri.metinler, son = M[M.length - 1], T = site?.turkiye || {}, pf = T.politika_faizi || {};
  const A = (T.aofm?.seri || []).filter(x => x.t >= '2023-06-01' && x.v != null);
  TON.aofm = A.filter((x, i) => i % 3 === 0 || i === A.length - 1); TON.taban = veri.baslangic_faizi;
  const fon = A[A.length - 1], faiz = pf.deger ?? son.faiz, fark = fon ? fon.v - faiz : null;
  const puanli = [...M].reverse().find(m => m.iy != null), bekleyen = pf.karar_tarihi > son.t;
  const fonMetin = fark == null ? '' : Math.abs(fark) < 0.25 ? 'fonlama politika faizine yakın' : fark > 0 ? 'fonlama daha sıkı' : 'fonlama daha gevşek';
  const fonCumle = fark == null ? '' : Math.abs(fark) < 0.25 ? ' Bankaların TCMB’den borçlanma maliyeti politika faizine yakın.'
    : ` Bankaların TCMB’den borçlanma maliyeti, politika faizinin ${String(+Math.abs(fark).toFixed(2)).replace('.', ',')} puan ${fark > 0 ? 'üzerinde' : 'altında'}.`;
  const haftaSonra = m => { const g = new Date(tonMs(m.t) + 7 * 864e5).toISOString().slice(0, 10), o = A.filter(x => x.t <= g).pop(); return o && o.t >= m.t ? tonYuzde(o.v) : '-'; };
  if (TON.s < 0 || TON.s >= M.length) TON.s = M.length - 1;
  kap.innerHTML = `
<section class="panel"><h2>Metin ${tonKucuk(tonAd(puanli.iy))}${fonMetin ? ', ' + fonMetin : ''} <span class="demo">DEMO</span></h2>
<p class="ozet">TCMB’nin ${tonGun(puanli.t)} metni bugünkü politikayı ${tonKucuk(tonKacis(veri.durus.ad))} diye anlatıyor. Bundan sonrası için mesajı ${tonKucuk(tonUzunAd(puanli.iy))}.${fonCumle}</p>
${bekleyen ? `<p class="ozet"><b>${tonGun(pf.karar_tarihi)} metni henüz puanlanmadı.</b> Aşağıdaki ton ${tonGun(puanli.t)} metnine aittir.</p>` : ''}
<div class="kutular">
<div class="kutu"><span>İleri yön</span><b>${tonAd(puanli.iy)}, ${tonSayi(puanli.iy)}</b><small>${tonUzunAd(puanli.iy)}</small></div>
<div class="kutu"><span>Mevcut duruş</span><b>${tonKacis(veri.durus.ad)}</b><small>${tonKacis(veri.durus.aciklama)}</small></div>
<div class="kutu"><span>Politika faizi</span><b>${tonYuzde(faiz)}${bekleyen ? '' : ', ' + (son.karar === 0 ? 'sabit' : son.karar > 0 ? 'artırıldı' : 'indirildi')}</b><small>${tonGun(pf.karar_tarihi || son.t)} kararı</small>${pf.sonraki_toplanti ? `<small>Sonraki toplantı: ${tonGun(pf.sonraki_toplanti)}</small>` : ''}</div>
<div class="kutu"><span>Ortalama fonlama maliyeti</span><b>${fon ? tonYuzde(fon.v) : '-'}</b><small>${fon ? tonGun(fon.t) : 'Veri bekleniyor'}</small></div>
</div>
<p class="not"><b>Şahin</b>, faizi artırmaya veya yüksek tutmaya yatkın demektir. <b>Güvercin</b>, faizi indirmeye yatkın demektir. MacroLenz değerlendirmesidir, TCMB’nin görüşü değildir.</p></section>
<section class="panel"><h3>Metnin tonu ve gerçekleşen faizler</h3><p class="alt">Haziran 2023’ten beri ${M.length} karar metni. Çubuklar metnin <b>bundan sonrası</b> için verdiği mesajı gösterir. Bir çubuğa dokununca o metnin ayrıntısı aşağıda açılır.</p>
<div class="lej"><span><i style="background:var(--sahin)"></i>Şahin</span><span><i style="background:var(--denge)"></i>Dengeli (gri alan, -0,5 ile +0,5 arası)</span><span><i style="background:var(--guv)"></i>Güvercin</span><span><i style="border:2px solid var(--denge);border-radius:50%"></i>Ara toplantı, puansız</span></div>
<svg id="tonGraf" tabindex="0" role="img" aria-label="Üstte karar metinlerinin ileri yön puanı, altta politika faizi ve ortalama fonlama maliyeti. Ok tuşlarıyla metinler arasında gezilir. Bütün değerler bölümün sonundaki tabloda."></svg>
<div class="lej"><span><i class="cz" style="border-color:var(--text-primary)"></i>TCMB politika faizi (bir hafta vadeli repo)</span><span><i class="cz" style="border-color:var(--accent-gold)"></i>TCMB ortalama fonlama maliyeti (bankaların TCMB’den borçlanma faizi)</span></div></section>
<div class="iki">
<section class="panel"><div class="secim"><div><h3 id="tonTarih"></h3><p class="alt" id="tonOzet" aria-live="polite"></p></div><div><button id="tonOnce" type="button">Önceki</button><button id="tonSonra" type="button">Sonraki</button></div></div>
<table id="tonAlt"><thead><tr><th>Başlık</th><th>Puan</th><th>Dayandığı ifade</th><th>Önceki metne göre</th></tr></thead><tbody></tbody></table>
<p class="not">Alıntılar TCMB’nin karar metnindendir. <a id="tonKaynak" href="#" target="_blank" rel="noopener">Metnin kaynağını aç</a></p></section>
<section class="panel"><h3>Söylem ve eylem</h3><p class="alt">Metnin söylediği ile TCMB’nin yaptığı yan yana.</p>
<div class="kay"><table><thead><tr><th>Toplantı</th><th>Ton</th><th>Faiz</th><th>Fonlama*</th></tr></thead><tbody>${M.slice(-4).reverse().map(m => `<tr><td>${tonGun(m.t)}</td><td class="p"><i class="nk" style="background:${tonRenk(m.iy)}"></i>${tonAd(m.iy)}${m.iy == null ? '' : ` (${tonSayi(m.iy)})`}</td><td>${tonYuzde(m.faiz)}<br><small>${tonKarar(m)}</small></td><td>${haftaSonra(m)}</td></tr>`).join('')}</tbody></table></div>
<p class="not">*Karardan bir hafta sonraki ortalama fonlama maliyeti. TCMB 27 Kasım 2026’da haftalık repo ihalelerine ara verdi; maliyet 3 Aralık 2026’da %39’a çıktı.</p></section></div>
<section class="panel"><details><summary>Puanlar nasıl hesaplanıyor?</summary>
<p>Her başlık -2 ile +2 arasında puan alır. Ağırlıklar: ileri yönlendirme %40, enflasyon %25, talep %20, kur ve dış riskler %15. Metinde geçmeyen başlığın ağırlığı diğerlerine dağıtılır.</p>
<p>Faiz kararı puana girmez. +0,5 ve üzeri şahin, -0,5 ve altı güvercin sayılır; arası dengelidir.</p>
<p>Puanları yapay zekâ modeli verir. Tarihi ve kararı gizlenmiş 34 metin üç kez ayrı okundu, ortadaki puan alındı. 26 Aralık 2024 ve 20 Mart 2025 metinleri bir kez okundu. Okumaların tutarlı olması puanların doğru olduğunu kanıtlamaz.</p></details>
<details><summary>Bütün metinler</summary><div class="kay"><table><thead><tr><th>Toplantı</th><th>İleri yön</th><th>Karar</th><th>Faiz</th></tr></thead><tbody>${[...M].reverse().map(m => `<tr><td style="white-space:nowrap">${tonGun(m.t)}</td><td class="p">${m.iy == null ? 'Puan yok' : tonSayi(m.iy) + ' ' + tonAd(m.iy)}</td><td>${tonKarar(m)}</td><td>${tonYuzde(m.faiz)}</td></tr>`).join('')}</tbody></table></div></details>
<p class="not">Kaynaklar: TCMB PPK karar metinleri (26 Aralık 2024 metni Alomaliye aktarımından); fonlama maliyeti TCMB EVDS, TP.APIFON4. Bilgilendirme amaçlıdır, yatırım tavsiyesi değildir.</p></section>`;
  const el = id => document.getElementById(id);
  el('tonOnce').onclick = () => tonSec(TON.s - 1); el('tonSonra').onclick = () => tonSec(TON.s + 1);
  el('tonGraf').onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); tonSec(TON.s + k); } };
  TON.gozcu?.disconnect(); TON.gozcu = new ResizeObserver(tonGrafik); TON.gozcu.observe(el('tonGraf'));
  tonSec(TON.s);
}

function tonGrafik() {
  const svg = document.getElementById('tonGraf'), M = TON.metinler, w = svg?.clientWidth; if (!w) return;
  const bit = Math.max(tonMs(M[M.length - 1].t), TON.aofm.length ? tonMs(TON.aofm[TON.aofm.length - 1].t) : 0) + 9 * 864e5, T0 = tonMs('2023-06-01');
  const L = 40, R = 8, A = 20, H1 = 210, B = H1 + 62, H2 = 120;
  const x = t => L + (tonMs(t) - T0) / (bit - T0) * (w - L - R), y = v => A + (2 - v) / 4 * (H1 - A), z = v => B + (55 - v) / 50 * H2;
  const bw = Math.max(4, Math.min(12, (w - L - R) / 58));
  const cizgi = (v, f, e) => `<line x1="${L}" x2="${w - R}" y1="${f(v)}" y2="${f(v)}" stroke="var(--border-subtle)"/><text x="${L - 7}" y="${f(v) + 4}" text-anchor="end">${e}</text>`;
  let o = `<rect x="${L}" y="${y(0.5)}" width="${w - L - R}" height="${y(-0.5) - y(0.5)}" fill="var(--denge)" fill-opacity=".16"/>`;
  for (const v of [2, 1, 0, -1, -2]) o += cizgi(v, y, (v > 0 ? '+' : '') + v);
  o += `<text x="${L + (w - L - R) * 0.62}" y="${y(2) + 15}">Şahin: +0,5 ve üstü</text><text x="${L + 4}" y="${y(-2) - 7}">Güvercin: -0,5 ve altı</text>`;
  const sx = x(M[TON.s].t); o += `<line x1="${sx}" x2="${sx}" y1="${A}" y2="${B + H2}" stroke="var(--accent-gold)" stroke-width="1.5"/>`;
  M.forEach((m, i) => {
    const c = x(m.t);
    if (m.iy == null) { o += `<circle cx="${c}" cy="${y(0)}" r="4" fill="var(--bg-panel)" stroke="var(--denge)" stroke-width="2"/>`; return; }
    const h = Math.max(3, Math.abs(y(m.iy) - y(0)));
    o += `<rect x="${c - bw / 2}" y="${m.iy >= 0 ? y(0) - h : y(0)}" width="${bw}" height="${h}" rx="2" fill="${tonRenk(m.iy)}" opacity="${i === TON.s ? 1 : 0.78}"><title>${tonGun(m.t)}: ${tonSayi(m.iy)}, ${tonAd(m.iy)}</title></rect>`;
  });
  o += `<text x="${L}" y="${B - 14}" style="font-weight:700;fill:var(--text-primary)">Gerçekleşen faizler, %</text>`;
  for (const v of [50, 30, 10]) o += cizgi(v, z, v);
  let p = `M${x('2023-06-01')},${z(TON.taban)}`; for (const m of M) p += `H${x(m.t)}V${z(m.faiz)}`;
  p += `H${TON.aofm.length ? x(TON.aofm[TON.aofm.length - 1].t) : w - R}`;
  if (TON.aofm.length) o += `<path d="${TON.aofm.map((a, i) => (i ? 'L' : 'M') + x(a.t).toFixed(1) + ',' + z(a.v).toFixed(1)).join('')}" fill="none" stroke="var(--accent-gold)" stroke-width="2"/>`;
  o += `<path d="${p}" fill="none" stroke="var(--text-primary)" stroke-width="2"/>`;
  for (let yil = 2024; tonMs(yil + '-01-01') < bit; yil++) { const q = x(yil + '-01-01'); o += `<line x1="${q}" x2="${q}" y1="${B + H2}" y2="${B + H2 + 5}" stroke="var(--text-muted)"/>${q < w - 40 ? `<text x="${q + 4}" y="${B + H2 + 18}">${yil}</text>` : ''}`; }
  svg.setAttribute('height', B + H2 + 28); svg.innerHTML = o;
  svg.onclick = e => { const k = e.clientX - svg.getBoundingClientRect().left; let b = 0; M.forEach((m, i) => { if (Math.abs(x(m.t) - k) < Math.abs(x(M[b].t) - k)) b = i; }); tonSec(b); };
}

function tonSec(i) {
  const M = TON.metinler, el = id => document.getElementById(id);
  TON.s = Math.max(0, Math.min(M.length - 1, i));
  const m = M[TON.s], o = M.slice(0, TON.s).reverse().find(q => q.iy != null);
  el('tonTarih').textContent = tonGun(m.t) + (m.iy == null ? ' (ara toplantı)' : '');
  el('tonOzet').textContent = `${m.iy == null ? 'Kısa metin, toplam puan verilmedi' : `İleri yön ${tonSayi(m.iy)}, ${tonKucuk(tonAd(m.iy))}`}. Politika faizi ${tonYuzde(m.faiz)}, ${tonKucuk(tonKarar(m))}.`;
  el('tonAlt').tBodies[0].innerHTML = TON_BASLIK.map(([k, b]) => {
    const v = m[k], e = o?.[k], f = m.not?.[k] || (v == null || e == null ? 'Karşılaştırılamıyor' : v > e ? 'Sertleşti' : v < e ? 'Yumuşadı' : 'Puan aynı');
    return `<tr><td>${b}</td><td class="p"><i class="nk" style="background:${v == null ? 'transparent' : v > 0 ? 'var(--sahin)' : v < 0 ? 'var(--guv)' : 'var(--denge)'}"></i>${v == null ? 'Yok' : tonSayi(v, 0)}</td><td>${v == null ? 'Metinde geçmiyor' : '“' + tonKacis(m.q[k]) + '”'}</td><td>${tonKacis(f)}</td></tr>`;
  }).join('');
  el('tonKaynak').href = m.url; el('tonOnce').disabled = TON.s === 0; el('tonSonra').disabled = TON.s === M.length - 1;
  tonGrafik();
}
