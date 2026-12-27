/* =========================================================
   LİKİDİTE ve FİNANSAL KOŞULLAR (2026-12-27)
   Veri ve bütün hesaplar scripts/likidite.py'den gelir (makro_seriler.json "likidite"); burada yalnız gösterilir.
   Eksik gözlem çizilmez ve tabloda "veri yok" yazar. Yüklenen CDS dosyası yalnız bu tarayıcıda, ayrı çizgi olarak durur.
   ========================================================= */
let LK = null, lkAy = 12, lkReel = false, lkCdssiz = false, lkKapali = {}, lkDosya = null;
const LK_DONEM = [[3, '3 ay'], [6, '6 ay'], [12, '12 ay'], [24, '24 ay'], [36, '36 ay'], [60, '5 yıl']];
const LK_KATKI = [['reel_faiz', 'Beklenen reel faiz'], ['marj', 'Ticari kredi marjı'], ['reel_kredi', 'Reel kredi büyümesi'], ['oynaklik', 'Kur oynaklığı'], ['cds', '5 yıllık CDS']];
const EVDS_URL = 'https://evds3.tcmb.gov.tr';
const lkUzunAy = a => `${AY_UZUN[+a.slice(5, 7) - 1]} ${a.slice(0, 4)}`;
const lkTarih = t => !t ? '-' : /Ç/.test(t) ? t.replace('-Ç', ' ') + '. çeyrek' : t.length === 7 ? lkUzunAy(t) : tarihTR(t);
const lkIz = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* ---------- Kaynak listesi: ad, kurum, seri kodu, birim, sıklık, dönüşüm, son gözlem anahtarı ---------- */
const LK_KAYNAK = [
  ['Para arzı M1, M2, M3', 'TCMB', 'TP.HPBITABLO1.2, .11, .18', 'bin TL', 'Haftalık', 'Ayın son gözlemi; reel seri TÜFE ile son TÜFE ayının fiyatlarına getirilir', 'm'],
  ['Bankacılık sektörü kredileri', 'TCMB, BDDK verisi', 'TP.HPBITABLO2.24, .28, .33, .34, .36, .37; Haziran 2024 öncesi TP.KREDI arşiv tablosu', 'bin TL', 'Haftalık', 'TL ve yabancı para kredi toplamı, ayın son gözlemi', 'kredi'],
  ['Mevduat (bankalar hariç)', 'TCMB, BDDK verisi', 'TP.HPBITABLO2.2, .16; Haziran 2024 öncesi TP.MEVDUAT.I114', 'bin TL', 'Haftalık', 'Ayın son gözlemi. İki tablo arasında %0,2 ile %0,4 kapsam farkı vardır', 'mevduat'],
  ['TL ticari kredi ve toplam TL mevduat faizi', 'TCMB', 'TP.KTF18, TP.TRY.MT06', 'yıllık %', 'Haftalık', 'Yeni açılan işlemlerin faizi, aylık ortalama', 'faiz'],
  ['TCMB net fonlaması, AOFM, bankalar serbest mevduatı', 'TCMB', 'TP.APIFON3, TP.APIFON4, TP.PPIBSM', 'milyon TL, %', 'Her iş günü', 'Aylık ortalama', 'fonlama'],
  ['Politika faizi', 'TCMB', 'Para Politikası Kurulu kararları', '%', 'Karar oldukça', 'Gün ağırlıklı aylık ortalama', null],
  ['TÜFE', 'TÜİK, EVDS üzerinden', 'TP.GENENDEKS.T1', 'endeks', 'Aylık', 'Yıllık değişim', 'tufe'],
  ['12 ay sonrası TÜFE beklentisi', 'TCMB Piyasa Katılımcıları Anketi', 'TP.PKAUO.S01.E.U', '%', 'Aylık', 'Yok', 'beklenti'],
  ['USD/TL (alış)', 'TCMB', 'TP.DK.USD.A.YTL', 'TL', 'Her iş günü', 'Günlük logaritmik değişimin ay içi standart sapması', 'kur'],
  ['Brüt rezervler', 'TCMB', 'TP.AB.TOPLAM, TP.AB.C1, TP.AB.C2', 'milyon $', 'Haftalık', 'Ayın son gözlemi', 'brut'],
  ['Net ve swap hariç net rezerv', 'MacroLenz hesabı, TCMB verisiyle', 'TP.AB.A02, .A11, .A14, TP.SWAPTEKTAR', 'milyar $', 'Her iş günü', 'Aşağıdaki yöntem notu', 'net'],
  ['Nominal GSYH', 'TÜİK, EVDS üzerinden', 'TP.GSYIH20.BY.B1GQ', 'bin TL', 'Üç aylık', 'Aynı çeyreğe göre yıllık değişim; oran için son 4 çeyrek toplamı', 'gsyh'],
  ['Kredi/GSYH, trend ve kredi açığı', 'BIS, EVDS üzerinden', 'TP.BISKREDIGSYIH.QTR1, .QTR2, .QTR3', '%, puan', 'Üç aylık', 'Yok; BIS serisi olduğu gibi gösterilir', 'bis'],
  ['Türkiye 5 yıllık CDS', 'worldgovernmentbonds.com (üçüncü taraf)', '-', 'bp', 'Haftalık seri, güncel ay her iş günü', 'Ayın son gözlemi', 'cds', 'https://www.worldgovernmentbonds.com/cds-historical-data/turkey/5-year/']
];

/* ---------- Tablo ve CSV sütunları ---------- */
const lkQ = (a, k) => { const c = LK.ceyrek.find(x => x.c === `${a.slice(0, 4)}-Ç${Math.ceil(+a.slice(5, 7) / 3)}`); return c ? c[k] : null; };
const LK_SUTUN = [
  ['M2 yıllık, %', o => o.m2_y, 1], ['Reel M2 yıllık, %', o => o.m2_r, 1], ['Nominal kredi, %', o => o.kr_y, 1], ['Reel kredi, %', o => o.kr_r, 1],
  ['Politika faizi, %', o => o.pol, 2], ['Beklenen reel faiz, %', o => o.rf, 1], ['Ticari kredi marjı, puan', o => o.marj, 1], ['Kur oynaklığı, günlük %', o => o.oyn, 2],
  ['FKE', o => o.fke, 2], ['Likidite Endeksi', o => o.lik, 2], ['CDS, bp', o => o.cds, 0], ['Brüt rezerv, mlr $', o => o.brut, 1], ['Swap hariç net, mlr $', o => o.sh, 1],
  ['Nominal GSYH, %', o => lkQ(o.a, 'gsyh'), 1, 1], ['Kredi eksi GSYH, puan', o => lkQ(o.a, 'fark'), 1, 1], ['Kredi/GSYH, %', o => lkQ(o.a, 'oran'), 1, 1]
];

/* ---------- İskelet ---------- */
function lkKart(id, kol, baslik, alt, not, { ust = '', sinif = '' } = {}) {
  return `<div class="panel col-${kol}"><div class="panel-header"><div><div class="panel-title">${baslik}</div><div class="panel-subtitle" id="${id}Alt">${alt}</div></div><div class="lk-secim">${ust}</div></div>
    <div id="${id}Olcu"></div><div class="chart-wrap ${sinif}"><canvas id="${id}" role="img" aria-label="${baslik}"></canvas></div><div class="panel-note" id="${id}Not">${not}</div></div>`;
}
const lkBtn = (is, ad, ek = '') => `<button class="mini-btn" type="button" data-is="${is}" ${ek}>${ad}</button>`;
function lkKur() {
  const R = LK.model.referans.map(lkUzunAy), W = LK.model, y = v => pct(Math.abs(v) * 100, 0);
  const grid = h => `<div class="grid-12">${h}</div>`, bas = t => `<div class="lk-baslik">${t}</div>`;
  $('lkDonem').innerHTML = LK_DONEM.map(([n, ad]) => lkBtn('donem', ad, `data-n="${n}"`)).join('');
  $('lkKap').innerHTML = `<div class="bop-kpi" id="lkKpi"></div>`
    + grid(lkKart('lkFke', 12, 'Finansal Sıkılık Endeksi (FKE)', '', `Artı değer (kırmızı) ${R[0]} ile ${R[1]} arasındaki 24 aylık ortalamadan daha sıkı, eksi değer (yeşil) daha gevşek koşulları gösterir. CDS endekse dahildir. MacroLenz modelidir, TCMB'nin resmî endeksi değildir. Ağırlıklar örnek model tercihidir.`,
      { ust: lkBtn('cdssiz', 'CDS hariç modeli de göster'), sinif: 'lk-uzun' }))
    + grid(`<div class="panel col-12"><div class="panel-header"><div><div class="panel-title">Ekonomik Durum Paneli</div><div class="panel-subtitle">Her satır, altında yazan göstergelerden hesaplanır. Yatay sayılan değişim: endekslerde 0,25 standart sapma, CDS'te 10 bp, rezervde 2 milyar doların altı</div></div></div><div class="lk-durum" id="lkDurum"></div></div>`)
    + grid(lkKart('lkKatki', 12, 'FKE bileşenlerinin katkısı', 'Standart sapma; beş katkının toplamı endeksi verir', 'Artı katkı sıkılaştırır, eksi katkı gevşetir. Reel kredi büyümesi ters işaretlidir: kredi yavaşladıkça endeks yükselir.'))
    + grid(lkKart('lkIki', 7, 'Finansal sıkılık ve likidite hangi düzeyde?', 'Sıfır çizgisi, iki endeksin de 24 aylık ortalamasıdır', 'FKE\'de sıfırın üstü sıkı, altı gevşektir. Likidite Endeksi\'nde sıfırın üstü bol, altı düşük likiditedir. Bir çizginin diğerinin üstünde olması sıkılık göstermez. Likidite Endeksi reel M2 ve reel kredi büyümesinin eşit ağırlıklı ortalamasıdır. Piyasadaki toplam likiditenin doğrudan ölçümü değildir; bankacılık likiditesi ayrı grafiktedir.',
      { ust: lkBtn('iki', 'FKE', 'data-n="0"') + lkBtn('iki', 'Likidite', 'data-n="1"'), sinif: 'lk-uzun' })
      + lkKart('lkMatris', 5, 'Koşullar ve likidite ne yöne gidiyor?', '', '', { sinif: 'lk-uzun' }))
    + bas('Para ve kredi')
    + grid(lkKart('lkPara', 6, 'Para arzı', '', 'M1 vadesiz mevduat ve dolaşımdaki parayı, M2 vadeli mevduatı da, M3 ayrıca repo ve para piyasası fonlarını içerir.', { ust: lkBtn('reel', 'Nominal', 'data-n="0"') + lkBtn('reel', 'Reel', 'data-n="1"') })
      + lkKart('lkReelM2', 6, 'M2 büyümesi', 'Yıllık değişim, %', 'Reel büyüme = (1 + nominal büyüme) / (1 + yıllık TÜFE) eksi 1. Sıfırın altında para arzı fiyatlardan yavaş büyür.'))
    + grid(lkKart('lkKredi', 6, 'Kredi büyümesi', 'Yıllık değişim, %; TL ve yabancı para toplamı', 'Kur etkisiz seri, yabancı para krediyi iki tarihte de bir yıl önceki USD/TL ile çevirir. Kredinin tamamı dolar sayılır, euro kısmı ayrıştırılmaz.')
      + lkKart('lkKm', 6, 'Kredi/mevduat oranı', 'Aynı tarihli toplam kredi ve bankalar dışı mevduat, %', 'Oranın yükselmesi kredinin mevduattan hızlı büyüdüğünü gösterir. Haziran 2024\'te kaynak tablo değişmiştir; kapsam farkı %0,4\'ün altındadır.'))
    + grid(lkKart('lkFon', 6, 'TCMB net fonlaması ve bankaların serbest mevduatı', 'Aylık ortalama, milyar TL', 'Eksi net fonlama, TCMB\'nin piyasadan likidite çektiğini gösterir. Tutar tek başına gevşeme veya sıkılaşma olarak okunmaz: rezerv işlemleri ve Hazine hesabı da etkiler.')
      + lkKart('lkFaiz', 6, 'Politika faizi, AOFM ve beklenen reel faiz', 'Aylık ortalama, %', 'Beklenen reel faiz = (1 + politika faizi) / (1 + 12 ay sonrası TÜFE beklentisi) eksi 1. Politika faizi bir haftalık, beklenti 12 aylıktır; vade farkı düzeltilmemiştir.'))
    + bas('Risk primi ve rezervler')
    + grid(lkKart('lkCds', 6, 'Türkiye 5 yıllık CDS', 'Baz puan (bp); yükseliş risk priminin arttığını gösterir', 'Kaynak: worldgovernmentbonds.com. FKE\'nin beş bileşeninden biridir.',
      { ust: `<label class="mini-btn">CSV yükle<input type="file" id="lkCdsDosya" accept=".csv,text/csv"></label>` + lkBtn('dosyasil', 'Dosyayı kaldır', 'hidden id="lkDosyaSil"') })
      + lkKart('lkRez', 6, 'TCMB rezervleri', 'Ay sonu, milyar dolar', 'Brüt toplam döviz ve altından oluşur. Net ve swap hariç net rezerv MacroLenz hesabıdır, resmî seri değildir. Rezerv artışı TL likiditesinin arttığı anlamına gelmez.'))
    + grid(lkKart('lkRezD', 6, 'Swap hariç net rezervde aylık değişim', 'Milyar dolar', 'Son çubuk içinde bulunulan ayın bugüne kadarki değişimidir.')
      + lkKart('lkBuyume', 6, 'Kredi ve nominal GSYH büyümesi', 'Aynı çeyrek, yıllık %; çubuk farkı puan olarak gösterir', 'Fark, iki büyüme hızının arasıdır. BIS kredi açığıyla aynı şey değildir.'))
    + grid(lkKart('lkOran', 6, 'Kredi/GSYH', 'Çeyrek sonu kredi / son 4 çeyrek nominal GSYH, %', 'BIS oranı yalnız banka kredisini değil, finans dışı özel sektörün bütün borcunu kapsar; bu yüzden daha yüksektir.')
      + lkKart('lkAcik', 6, 'BIS kredi açığı', 'Kredi/GSYH oranının uzun dönem trendinden farkı, puan', 'BIS hesabıdır ve olduğu gibi gösterilir. Eksi değer oranın trendin altında olduğunu anlatır.'))
    + bas('Otomatik yorum')
    + grid(`<div class="panel col-12 lk-yorum" id="lkYorum"></div>`)
    + grid(`<div class="panel col-12"><div class="panel-header"><div><div class="panel-title">Veri tablosu</div><div class="panel-subtitle" id="lkTabloAlt"></div></div><div class="lk-secim">${lkBtn('csv', 'CSV indir')}</div></div><div class="table-wrap"><table class="desk-table" id="lkTablo"></table></div><div class="panel-note">Üç aylık göstergeler o çeyreğin aylarında aynı değerle yazılır. Son satır tamamlanmamış aydır; o ayın TÜFE'si yayımlanmadan reel büyüme ve endeksler hesaplanmaz.</div></div>`)
    + grid(`<div class="panel col-12 bop-metod"><div class="panel-title">Yöntem ve kaynaklar</div>
      <details><summary>Finansal Sıkılık Endeksi nasıl hesaplanır?</summary>
        <p>Beklenen reel faiz (${y(W.fke.reel_faiz)}), ticari kredi marjı (${y(W.fke.marj)}), reel kredi büyümesi (${y(W.fke.reel_kredi)}, ters işaretli), kur oynaklığı (${y(W.fke.oynaklik)}) ve Türkiye 5 yıllık CDS (${y(W.fke.cds)}, aylık ortalama) ayrı ayrı standartlaştırılır: değerden referans dönemi ortalaması çıkarılır, standart sapmaya bölünür. Ağırlıklı toplam aynı dönemde yeniden standartlaştırılır.</p>
        <p>Referans dönemi ${R[0]} ile ${R[1]} arasındaki 24 aydır ve sabittir; yeni veri geldikçe geçmiş değerler kaymaz. Endeks bugünü yalnız bu 24 ayla karşılaştırır. Reel faiz pozitif olsa bile bu dönemin ortalamasının altındaysa katkısı gevşetici görünür. Bütün bileşenlerin 24 ayı eksiksizdir. Pencereden önceki aylar bu ölçeğe uymadığı için endeksler daha geriye gösterilmez.</p>
        <p>Ticari kredi marjı, TL ticari kredi faizi eksi toplam TL mevduat faizidir. Kur oynaklığı günlük logaritmik USD/TL değişiminin ay içi standart sapmasıdır, yıllıklandırılmaz. Bir bileşen eksikse o ay endeks hesaplanmaz, ağırlıklar kalanlara dağıtılmaz.</p>
        <p>CDS hariç model karşılaştırma için ayrı düğmededir. Ağırlıkları ${y(W.fke_cdssiz.reel_faiz)}, ${y(W.fke_cdssiz.marj)}, ${y(W.fke_cdssiz.reel_kredi)} ve ${y(W.fke_cdssiz.oynaklik)} olur; ana modelde bu dört ağırlık aynı oranda küçültülüp CDS'e yer açılmıştır.</p></details>
      <details><summary>Net ve swap hariç net rezerv nasıl hesaplanır?</summary>
        <p>TCMB analitik bilançosunda dış varlıklardan dış yükümlülükler ve bankaların döviz ve altın mevduatı çıkarılır, USD/TL ile dolara çevrilir. Düzey, 13 Kasım 2026 tarihli referans rezerv değerine göre ayarlanır ve bu ayar geçmişe sabit uygulanır.</p>
        <p>Swap hariç seri, yurt içi bankalarla yapılan swap stokundaki değişimi izler; yabancı merkez bankalarıyla yapılan swapların tutarı referans günündeki gibi sabit sayılır. Swaplar yalnız bir kez düşülür. Resmî aylık döviz likiditesi tablosuyla karşılaştırmada yön aynıdır, düzey farkı çoğu ayda 1 ile 8 milyar dolar arasındadır. Geçmiş değerler bu nedenle yaklaşıktır.</p></details>
      <details><summary>Güncelleme ve eksik veri</summary>
        <p>Seriler her sabah ve iş günü içinde EVDS'ten kendiliğinden yenilenir. Alınamayan veri uydurulmaz: son geçerli kayıt kalır ve sayfanın üstünde uyarı çıkar. Kurumlar geçmişi düzeltirse bütün hesaplar yeni veriyle tekrar yapılır; net rezervin aylık geçmişi sabit kayıttan gelir.</p>
        <p>Bu sayfa bilgi amaçlıdır; tahmin veya yatırım tavsiyesi içermez.</p></details>
      <details><summary>Kaynaklar ve son gözlemler</summary><div class="table-wrap"><table class="desk-table" id="lkKaynak"></table></div></details></div>`);
  $('lkCdsDosya').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) f.text().then(lkCdsYukle); });
}

/* ---------- Grafik yardımcıları ---------- */
const lkDilim = () => LK.aylik.slice(-lkAy);
const lkCeyrekSay = () => Math.max(5, Math.ceil(lkAy / 3));
const lkCizgi = (ad, veri, ek = {}) => ({ type: 'line', label: ad, data: veri, borderColor: C.gold, borderWidth: 2, tension: 0, spanGaps: false, ...ek });
const lkCubuk = (ad, veri, ek = {}) => ({ type: 'bar', label: ad, data: veri, backgroundColor: C.grey, barPercentage: 0.75, ...ek });
const LK_ISARET = { fill: { target: 'origin', above: 'rgba(217,96,90,0.28)', below: 'rgba(76,175,130,0.28)' } };
const LK_ISARET_TERS = { fill: { target: 'origin', above: 'rgba(76,175,130,0.22)', below: 'rgba(217,96,90,0.22)' } };
function lkGrafik(id, etiket, seri, bicim, { eksen = bicim, y = {}, ipucu, sifir = false, bolge = null } = {}) {
  const sifirCiz = { id: 'lkSifir', beforeDatasetsDraw(ch) { const v = ch.scales.y; if (!sifir || v.min > 0 || v.max < 0) return; const p = v.getPixelForValue(0), a = ch.chartArea; ch.ctx.save(); ch.ctx.strokeStyle = 'rgba(169,179,199,0.8)'; ch.ctx.lineWidth = 1; ch.ctx.beginPath(); ch.ctx.moveTo(a.left, p); ch.ctx.lineTo(a.right, p); ch.ctx.stroke(); ch.ctx.restore(); },
    // bolge: [sıfırın üstünün adı, altının adı]; çizginin üstüne yazılır ki işaretin anlamı açık olsun
    afterDatasetsDraw(ch) { const v = ch.scales.y; if (!bolge || v.min >= 0 || v.max <= 0) return; const p = v.getPixelForValue(0), c = ch.ctx; c.save(); c.font = `bold 13px ${Chart.defaults.font.family}`; c.textAlign = 'right';
      c.fillStyle = C.red; c.textBaseline = 'bottom'; c.fillText(bolge[0], ch.chartArea.right - 8, p - 8); c.fillStyle = C.green; c.textBaseline = 'bottom'; c.fillText(bolge[1], ch.chartArea.right - 8, ch.chartArea.bottom - 8); c.restore(); } };
  ciz(id, { type: seri.some(d => d.type === 'bar') ? 'bar' : 'line', data: { labels: etiket, datasets: seri }, plugins: [sifirCiz], options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => c.parsed.y == null ? null : `${c.dataset.label}: ${(c.dataset.bicim || bicim)(c.parsed.y)}`, ...(ipucu ? { footer: t => ipucu(t[0].dataIndex) } : {}) } } },
    scales: { x: { stacked: !!y.stacked, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 13 } }, y: { ...y, ticks: { callback: v => eksen(v) } } } } });
}
const lkYon = v => v == null || !+v.toFixed(3) ? '' : `<i class="lk-yon ${v > 0 ? 'yukari' : 'asagi'}" role="img" aria-label="${v > 0 ? 'arttı' : 'azaldı'}"></i>`;
function lkMini(d) {
  const x = d.filter(v => v != null); if (x.length < 2) return '';
  const lo = Math.min(...x), hi = Math.max(...x), s = v => 21 - (v - lo) / (hi - lo || 1) * 18, n = d.length - 1; let yol = '', yeni = true;
  d.forEach((v, i) => { if (v == null) { yeni = true; return; } yol += `${yeni ? 'M' : 'L'}${(2 + i / n * 80).toFixed(1)} ${s(v).toFixed(1)}`; yeni = false; });
  return `<svg class="lk-mini" viewBox="0 0 84 24" aria-hidden="true">${lo < 0 && hi > 0 ? `<line x1="2" x2="82" y1="${s(0)}" y2="${s(0)}"/>` : ''}<path d="${yol}"/></svg>`;
}

/* ---------- Bölümler ---------- */
function lkKpiler() {
  const A = LK.aylik, G = LK.gun, S = LK.son, son = k => { let i = A.length - 1; while (i > 0 && A[i][k] == null) i--; return i; };
  const ay = (k, bicim, fark, ad, not, donem) => { const i = son(k), f = A[i - 1]?.[k] == null ? null : A[i][k] - A[i - 1][k];
    return { ad, d: bicim(A[i][k]), f, ft: f == null ? 'Önceki dönem yok' : `${fark(f)}, ${donem ? 'önceki ay sonuna' : 'önceki aya'} göre`, mini: A.slice(Math.max(0, i - 11), i + 1).map(o => o[k]), not, donem: donem || lkUzunAy(A[i].a) }; };
  const puan = v => sNum(v, 1) + ' puan', q = LK.ceyrek, qs = q.at(-1), qo = q.at(-2);
  const K = [
    { ...ay('lik', v => sNum(v, 2), v => sNum(v, 2), 'Likidite Endeksi', 'Sıfırın üstü 24 aylık ortalamadan bol likidite'), k: 'MacroLenz modeli' },
    { ...ay('fke', v => sNum(v, 2), v => sNum(v, 2), 'Finansal Sıkılık Endeksi', 'Sıfırın üstü 24 aylık ortalamadan sıkı koşullar'), k: 'MacroLenz modeli' },
    { ...ay('m2_r', v => pct(v, 1), puan, 'Reel M2 büyümesi, yıllık', 'Eksi değer paranın fiyatlardan yavaş büyüdüğünü gösterir'), k: 'TCMB, TÜİK' },
    { ...ay('kr_r', v => pct(v, 1), puan, 'Reel kredi büyümesi, yıllık', 'TÜFE\'den arındırılmış toplam kredi'), k: 'TCMB, BDDK, TÜİK' },
    { ad: 'Politika faizi', d: pct(G.pol, 2), f: G.pol_onceki == null ? null : G.pol - G.pol_onceki, ft: G.pol_onceki == null ? '' : `${sNum(G.pol - G.pol_onceki, 2)} puan, önceki faize göre`, mini: A.slice(-12).map(o => o.pol), donem: `${tarihTR(G.pol_t)} tarihinden beri`, k: 'TCMB', not: `AOFM ${pct(G.aofm, 2)}` },
    { ...ay('rf', v => pct(v, 1), puan, 'Beklenen reel faiz', 'Politika faizi, 12 aylık enflasyon beklentisine göre'), k: 'TCMB' },
    { ...ay('cds', v => num(v, 0) + ' bp', v => sNum(v, 0) + ' bp', 'Türkiye 5 yıllık CDS', 'Yükseliş risk priminin arttığını gösterir', tarihTR(S.cds)), k: 'worldgovernmentbonds.com' },
    { ...ay('sh', v => num(v, 1) + ' mlr $', v => sNum(v, 1) + ' mlr $', 'Swap hariç net rezerv', 'Ödünç dövizden arındırılmış rezerv', tarihTR(S.net)), k: 'TCMB verisi, MacroLenz hesabı' },
    { ad: 'Kredi eksi nominal GSYH büyümesi', d: sNum(qs.fark, 1) + ' puan', f: qs.fark - qo.fark, ft: `${sNum(qs.fark - qo.fark, 1)} puan, önceki çeyreğe göre`, mini: q.slice(-8).map(o => o.fark), donem: lkTarih(qs.c), k: 'TCMB, BDDK, TÜİK', not: `Kredi ${pct(qs.kredi, 1)}, GSYH ${pct(qs.gsyh, 1)}` }
  ];
  $('lkKpi').innerHTML = K.map(o => `<div class="kpi-card"><div class="kpi-label"><span>${o.ad}</span></div><div class="kpi-value mono"><span>${o.d}</span>${lkMini(o.mini)}</div>
    <div class="kpi-sub"><span class="mono">${lkYon(o.f)}${o.ft}</span></div><div class="kpi-sub"><span>${o.not}</span></div><div class="kpi-date">${o.donem} · Kaynak: ${o.k}</div></div>`).join('');
}

// Düzey (24 aylık ortalamaya göre) ile yön (3 aylık değişim) ayrı kavramlardır; yazılar ikisini hep ayrı söyler
const lkDuzey = (v, ust, alt) => Math.abs(v) < LK.model.yatay ? 'ortalamaya yakın' : v > 0 ? ust : alt;
const lkSiki = v => Math.abs(v) < LK.model.yatay ? 'yatay' : v > 0 ? 'sıkılaştı' : 'gevşedi';
function lkDuzeyYon(fke, f3) {
  const d = lkDuzey(fke, 'sıkı', 'gevşek'), y = lkSiki(f3), once = lkDuzey(fke - f3, 'sıkı', 'gevşek');
  if (d === 'ortalamaya yakın') return `Koşullar son üç ayda ${y === 'yatay' ? 'yatay kaldı' : y}; düzeyi 24 aylık ortalamaya yakın.`;
  const ters = (y === 'sıkılaştı') === (d === 'gevşek') && y !== 'yatay';
  return `Koşullar son üç ayda ${y === 'yatay' ? 'yatay kaldı' : y}${ters ? ' ama' : ' ve'} 24 aylık ortalamaya göre ${once === d ? 'hâlâ ' : ''}${d}.`;
}

function lkEndeksler() {
  // FKE ve katkı grafiği referans dönemi kadar, en az 24 ay gösterilir; ikili grafik seçilen döneme uyar
  const E = LK.aylik.filter(o => o.fke != null), D = E.slice(-Math.max(24, lkAy)), I = E.slice(-lkAy), L = D.map(o => ayEt(o.a)), Y = LK.yon, z = v => sNum(v, 2), son = LK.aylik.find(o => o.a === Y.ay);
  const onceki = (o, k, n) => LK.aylik[LK.aylik.indexOf(o) - n]?.[k];
  $('lkFkeAlt').textContent = `Son ${D.length} ay, standart sapma · son tam ay ${lkUzunAy(Y.ay)}`;
  $('lkFkeOlcu').innerHTML = `<div class="lk-olcu"><span>Düzey: <b>${z(son.fke)}, ${lkDuzey(son.fke, 'sıkı', 'gevşek')}</b></span><span>Önceki aya göre: <b>${z(Y.fke1)}</b></span><span>3 aylık değişim: <b>${z(Y.fke3)}, ${lkSiki(Y.fke3)}</b></span><span>12 aylık değişim: <b>${z(Y.fke12)}</b></span></div>`;
  const s = [lkCizgi('FKE', D.map(o => o.fke), LK_ISARET)];
  if (lkCdssiz) s.push(lkCizgi('CDS hariç model', D.map(o => o.fke_cdssiz)));
  lkGrafik('lkFke', L, s, z, { eksen: v => num(v, 1), sifir: true, bolge: ['Sıkı bölge', 'Gevşek bölge'], y: { suggestedMax: 0.4, suggestedMin: -0.4 }, ipucu: i => { const o = D[i], a = onceki(o, 'fke', 1), b = onceki(o, 'fke', 3); return [a == null ? '' : `Önceki aya göre: ${z(o.fke - a)}`, b == null ? '' : `3 aylık değişim: ${z(o.fke - b)}`].filter(Boolean); } });
  lkGrafik('lkKatki', L, LK_KATKI.map(([k, ad]) => lkCubuk(ad, D.map(o => o.katki[k]), { stack: 'k' })), z, { eksen: v => num(v, 1), y: { stacked: true }, ipucu: i => `FKE: ${z(D[i].fke)}` });
  const iki = [lkCizgi('Finansal Sıkılık Endeksi', I.map(o => o.fke)), lkCizgi('Likidite Endeksi', I.map(o => o.lik))].filter((_, i) => !lkKapali[i]);
  lkGrafik('lkIki', I.map(o => ayEt(o.a)), iki, z, { eksen: v => num(v, 1), sifir: true });
  $('lkIkiOlcu').innerHTML = `<div class="lk-olcu"><span>${lkUzunAy(Y.ay)}, FKE: <b>${z(son.fke)}, ${lkDuzey(son.fke, 'sıkı', 'gevşek')}</b></span><span>Likidite Endeksi: <b>${z(son.lik)}, ${lkDuzey(son.lik, 'ortalamanın üstünde', 'ortalamanın altında')}</b></span></div>`;
  $('lkDurum').innerHTML = LK.durum.map(d => `<div class="${d.ton > 0 ? 'arti' : d.ton < 0 ? 'eksi' : ''}"><span>${lkIz(d.ad)}</span><b>${lkIz(d.sonuc)}</b><span>${lkIz(d.neden)}</span><span>${lkTarih(d.donem)}</span></div>`).join('');
  lkBolgeler();
}

// Dört bölge: yatay eksen koşulların, dikey eksen likiditenin 3 aylık değişimi. Çizgi son 12 ayı dolaşır, son ayın bölgesi her zaman işaretlidir
const LK_BOLGE = { likidite_artiyor_siki: ['Likidite artıyor', 'koşullar sıkılaşıyor', 0, 0], likidite_artiyor_gevsek: ['Likidite artıyor', 'koşullar gevşiyor', 1, 0],
  likidite_azaliyor_siki: ['Likidite azalıyor', 'koşullar sıkılaşıyor', 0, 1], likidite_azaliyor_gevsek: ['Likidite azalıyor', 'koşullar gevşiyor', 1, 1] };
function lkBolgeler() {
  const A = LK.aylik, z = v => sNum(v, 2), Y = LK.yon, B = LK_BOLGE[Y.matris], son0 = A.find(o => o.a === Y.ay);
  const P = A.map((o, i) => ({ a: o.a, x: o.fke == null || A[i - 3]?.fke == null ? null : o.fke - A[i - 3].fke, y: o.lik == null || A[i - 3]?.lik == null ? null : o.lik - A[i - 3].lik })).filter(o => o.x != null && o.y != null).slice(-12);
  $('lkMatrisAlt').textContent = 'Her nokta üç ay öncesine göre değişimdir, düzeyi göstermez; dolu daire son aydır';
  if (!B || !P.length) { $('lkMatrisNot').textContent = 'Veri eksik olduğu için bölge belirlenemedi.'; return; }
  const zayif = [[Y.fke3, 'FKE'], [Y.lik3, 'Likidite Endeksi']].filter(([v]) => Math.abs(v) < LK.model.yatay).map(x => x[1]);
  $('lkMatrisOlcu').innerHTML = `<div class="lk-olcu"><span>Yön, son 3 ay: <b>${B[0]}, ${B[1]}</b></span><span>Düzey, ${lkUzunAy(Y.ay)}: <b>FKE ${z(son0.fke)}, ${lkDuzey(son0.fke, 'sıkı', 'gevşek')}</b></span></div>`;
  $('lkMatrisNot').textContent = `${lkDuzeyYon(son0.fke, Y.fke3)} 3 aylık değişim: FKE ${z(Y.fke3)}, Likidite Endeksi ${z(Y.lik3)}. ${zayif.length ? `${zayif.join(' ve ')} için değişim ${num(LK.model.yatay, 2)} standart sapmanın altında; nokta merkeze yakın, bölge işareti zayıf okunmalıdır.` : `İkisi de ${num(LK.model.yatay, 2)} eşiğinin üzerindedir.`}`;
  const sinir = (k, pay) => Math.ceil(Math.max(0.5, ...P.map(o => Math.abs(o[k]))) * pay * 5) / 5, mx = sinir('x', 1.25), my = sinir('y', 1.4)   /* köşedeki bölge adlarına yer */;
  const zeminRenk = getComputedStyle($('lkMatris').closest('.panel')).backgroundColor;
  const zemin = { id: 'lkBolge', beforeDatasetsDraw(ch) {
    const { ctx: c, chartArea: a, scales: { x, y } } = ch, x0 = x.getPixelForValue(0), y0 = y.getPixelForValue(0), F = Chart.defaults.font.family;
    c.save();
    for (const [k, [s1, s2, sag, alt]] of Object.entries(LK_BOLGE)) {
      const on = k === Y.matris, l = sag ? x0 : a.left, r = sag ? a.right : x0, u = alt ? y0 : a.top, d = alt ? a.bottom : y0;
      if (on) { c.fillStyle = 'rgba(201,168,76,0.18)'; c.fillRect(l, u, r - l, d - u); }
      c.fillStyle = on ? '#E9EDF5' : '#7A86A0'; c.font = `${on ? 'bold ' : ''}11px ${F}`; c.textAlign = sag ? 'right' : 'left'; c.textBaseline = 'top';
      const tx = sag ? r - 6 : l + 6, ty = alt ? d - 32 : u + 6; c.fillText(s1, tx, ty); c.fillText(s2, tx, ty + 13);
    }
    c.strokeStyle = 'rgba(169,179,199,0.8)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, a.top); c.lineTo(x0, a.bottom); c.moveTo(a.left, y0); c.lineTo(a.right, y0); c.stroke(); c.restore();
  }, afterDatasetsDraw(ch) {
    // Yol: her parçanın ortasında ilerleme yönünü gösteren ">" işareti; çok kısa parçada işaret konmaz
    const c = ch.ctx, m = ch.getDatasetMeta(0).data, dolu = [], cakis = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3], yol = [];
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    for (let i = 1; i < m.length; i++) {
      const p = m[i - 1], q = m[i], boy = Math.hypot(q.x - p.x, q.y - p.y);
      for (let t = 0; t <= 1; t += 4 / Math.max(boy, 4)) yol.push([p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t]);
      if (boy < 16) continue;
      const u = boy < 30 ? 4.5 : 6.5; c.save(); c.translate((p.x + q.x) / 2, (p.y + q.y) / 2); c.rotate(Math.atan2(q.y - p.y, q.x - p.x));
      c.strokeStyle = '#A9B3C7'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-u / 2, -u); c.lineTo(u / 2, 0); c.lineTo(-u / 2, u); c.stroke(); c.restore();
    }
    // Ay adı üç ayda bir ve son ayda yazılır; çizginin üstüne en az binen yer seçilir, diğer aylar ipucunda durur
    const A = ch.chartArea; for (const x of [A.left, A.right - 105]) for (const y of [A.top, A.bottom - 36]) dolu.push([x, y, x + 105, y + 36]);   // köşelerdeki bölge adları
    c.textBaseline = 'middle'; c.textAlign = 'left';
    for (const i of [P.length - 1, ...P.keys()].filter((i, n) => !n || i % 3 === 0 && i !== P.length - 1)) {
      const son = i === P.length - 1, t = ayEt(P[i].a), n = m[i], b = son ? 12 : 7; c.font = `bold ${son ? 12 : 11}px ${Chart.defaults.font.family}`; const w = c.measureText(t).width;
      const yer = [[b, 0], [-b - w, 0], [-w / 2, -b - 8], [-w / 2, b + 8], [b, -b - 5], [b, b + 5], [-b - w, -b - 5], [-b - w, b + 5]].map(([dx, dy]) => [n.x + dx - 2, n.y + dy - 7, n.x + dx + w + 2, n.y + dy + 7])
        .filter(k => k[0] >= ch.chartArea.left && k[2] <= ch.chartArea.right && !dolu.some(q => cakis(k, q))).map(k => [yol.filter(([x, y]) => x > k[0] && x < k[2] && y > k[1] && y < k[3]).length, k]).sort((x, y) => x[0] - y[0])[0];
      if (!yer) continue;
      const k = yer[1], x = k[0] + 2, y = k[1] + 7; dolu.push(k);
      c.strokeStyle = zeminRenk; c.lineWidth = 3; c.strokeText(t, x, y); c.fillStyle = son ? '#E9EDF5' : '#A9B3C7'; c.fillText(t, x, y);
    }
    c.restore();
  } };
  const son = P.length - 1, nk = i => i === son ? C.gold : C.grey;
  ciz('lkMatris', { type: 'scatter', data: { datasets: [{ label: 'Son 12 ay', data: P, showLine: true, tension: 0, borderColor: C.grey, borderWidth: 1.6, pointRadius: P.map((_, i) => i === son ? 7 : 0), pointHitRadius: 12, pointHoverRadius: 7, pointBackgroundColor: P.map((_, i) => nk(i)), pointBorderColor: P.map((_, i) => nk(i)) }] },
    plugins: [zemin], options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { title: t => lkUzunAy(P[t[0].dataIndex].a), label: t => [`FKE, 3 aylık değişim: ${z(t.raw.x)}`, `Likidite Endeksi, 3 aylık değişim: ${z(t.raw.y)}`] } } },
      scales: { x: { reverse: true, min: -mx, max: mx, grid: { display: false }, title: { display: true, text: 'FKE, 3 aylık değişim (solda sıkılaşma, sağda gevşeme)' }, ticks: { callback: v => sNum(v, 1), maxTicksLimit: 7 } },
        y: { min: -my, max: my, grid: { display: false }, title: { display: true, text: 'Likidite Endeksi, 3 aylık değişim' }, ticks: { callback: v => sNum(v, 1), maxTicksLimit: 7 } } } } });
}

function lkParaKredi() {
  const D = lkDilim(), L = D.map(o => ayEt(o.a)), s = lkReel ? 'r' : '', p1 = v => pct(v, 1), trn = v => num(v, 1) + ' trn TL', tam = LK.aylik.filter(o => o.m2_r != null).slice(-lkAy), LT = tam.map(o => ayEt(o.a));
  $('lkParaAlt').textContent = lkReel ? `Trilyon TL, ${lkUzunAy(LK.son.tufe)} fiyatlarıyla` : 'Trilyon TL, cari fiyatlarla';
  const P = lkReel ? tam : D;
  lkGrafik('lkPara', P.map(o => ayEt(o.a)), ['m1', 'm2', 'm3'].map(k => lkCizgi(k.toUpperCase(), P.map(o => o[k + s]))), trn, { eksen: v => num(v, 0) });
  lkGrafik('lkReelM2', LT, [lkCizgi('Reel M2', tam.map(o => o.m2_r), LK_ISARET_TERS), lkCizgi('Nominal M2', tam.map(o => o.m2_y))], p1, { eksen: v => pct(v, 0), sifir: true, ipucu: i => `Yıllık TÜFE: ${p1(tam[i].tufe)}` });
  lkGrafik('lkKredi', LT, [lkCizgi('Reel kredi', tam.map(o => o.kr_r)), lkCizgi('Nominal kredi', tam.map(o => o.kr_y)), lkCizgi('Kur etkisinden arındırılmış', tam.map(o => o.kr_fx))], p1, { eksen: v => pct(v, 0), sifir: true });
  lkGrafik('lkKm', L, [lkCizgi('Kredi/mevduat', D.map(o => o.km))], p1, { eksen: v => pct(v, 0) });
  const mt = v => num(v, 0) + ' mlr TL';
  $('lkFonOlcu').innerHTML = `<div class="lk-olcu"><span>${tarihTR(LK.son.fonlama)} net fonlama: <b>${mt(LK.gun.fon)}</b></span><span>Serbest mevduat: <b>${mt(LK.gun.srb)}</b></span></div>`;
  lkGrafik('lkFon', L, [lkCubuk('TCMB net fonlaması', D.map(o => o.fon)), lkCizgi('Bankalar serbest mevduatı', D.map(o => o.srb))], mt, { eksen: v => num(v, 0) });
  lkGrafik('lkFaiz', L, [lkCizgi('Politika faizi', D.map(o => o.pol)), lkCizgi('AOFM', D.map(o => o.aofm)), lkCizgi('Beklenen reel faiz', D.map(o => o.rf))], v => pct(v, 2), { eksen: v => pct(v, 0), sifir: true });
}

function lkRiskRezerv() {
  const D = lkDilim(), L = D.map(o => ayEt(o.a)), bp = v => num(v, 0) + ' bp', $m = v => num(v, 1) + ' mlr $';
  const bas = new Date(LK.son.cds); bas.setMonth(bas.getMonth() - lkAy); const b0 = bas.toISOString().slice(0, 10), h = LK.cds.filter(x => x[0] >= b0);
  const s12 = new Date(LK.son.cds); s12.setMonth(s12.getMonth() - 12); const y = LK.cds.filter(x => x[0] >= s12.toISOString().slice(0, 10)), son = LK.cds.at(-1);
  const geri = n => { const t = new Date(son[0]); t.setMonth(t.getMonth() - n); const k = t.toISOString().slice(0, 10); return LK.cds.filter(x => x[0] <= k).at(-1); };
  const uc = f => y.reduce((a, x) => f(x[1], a[1]) ? x : a), hi = uc((a, c) => a > c), lo = uc((a, c) => a < c), f = n => sNum(son[1] - geri(n)[1], 0) + ' bp';
  $('lkCdsOlcu').innerHTML = `<div class="lk-olcu"><span>${tarihTR(son[0])}: <b>${bp(son[1])}</b></span><span>1 ayda: <b>${f(1)}</b></span><span>3 ayda: <b>${f(3)}</b></span><span>12 ayın en yükseği: <b>${bp(hi[1])}</b> (${ayEt(hi[0])})</span><span>En düşüğü: <b>${bp(lo[1])}</b> (${ayEt(lo[0])})</span></div>`;
  const hafta = h.map(x => x[0]), ds = [lkCizgi('5 yıllık CDS', h.map(x => x[1]))];
  // Yüklenen dosya: her haftalık noktaya, ondan önceki 7 gün içindeki son gözlem yazılır
  if (lkDosya) ds.push(lkCizgi('Yüklediğiniz dosya (kullanıcı verisi)', hafta.map(t => { const x = lkDosya.filter(q => q[0] <= t).at(-1); return x && new Date(t) - new Date(x[0]) < 7 * 864e5 ? x[1] : null; }), { spanGaps: true }));
  $('lkDosyaSil').hidden = !lkDosya;
  lkGrafik('lkCds', hafta.map(tarihTR), ds, bp, { eksen: v => num(v, 0) });
  lkGrafik('lkRez', L, [['Brüt toplam', 'brut'], ['Brüt döviz', 'doviz'], ['Net', 'net'], ['Swap hariç net', 'sh']].map(([ad, k]) => lkCizgi(ad, D.map(o => o[k]))), $m, { eksen: v => num(v, 0), sifir: true, ipucu: i => D[i].altin == null ? '' : `Brüt altın: ${$m(D[i].altin)}` });
  lkGrafik('lkRezD', L, [lkCubuk('Aylık değişim', D.map(o => { const a = LK.aylik[LK.aylik.indexOf(o) - 1]; return a?.sh == null || o.sh == null ? null : +(o.sh - a.sh).toFixed(2); }))], v => sNum(v, 1) + ' mlr $', { eksen: v => num(v, 0) });
}

function lkGsyh() {
  const n = lkCeyrekSay(), Q = LK.ceyrek.slice(-n), et = c => `${c.slice(2, 4)} Ç${c.at(-1)}`, p1 = v => pct(v, 1), pu = v => sNum(v, 1) + ' puan';
  $('lkBuyumeAlt').textContent = `Aynı çeyrek, yıllık %; çubuk farkı puan olarak gösterir. Son gözlem ${lkTarih(LK.son.gsyh)}`;
  SORU.yaz($('lkBuyume').closest('.panel'), SORU.kredi(LK.ceyrek));
  lkGrafik('lkBuyume', Q.map(o => et(o.c)), [lkCubuk('Fark, puan', Q.map(o => o.fark), { bicim: pu }), lkCizgi('Kredi büyümesi', Q.map(o => o.kredi)), lkCizgi('Nominal GSYH büyümesi', Q.map(o => o.gsyh))], p1, { eksen: v => num(v, 0) });
  lkGrafik('lkOran', Q.map(o => et(o.c)), [lkCizgi('Banka kredisi/GSYH', Q.map(o => o.oran)), lkCizgi('BIS toplam kredi/GSYH', Q.map(o => o.bis?.oran)), lkCizgi('BIS uzun dönem trendi', Q.map(o => o.bis?.trend))], p1, { eksen: v => pct(v, 0) });
  const B = LK.bis.slice(-n);
  $('lkAcikAlt').textContent = `Kredi/GSYH oranının uzun dönem trendinden farkı, puan. Son gözlem ${lkTarih(LK.son.bis)}`;
  lkGrafik('lkAcik', B.map(o => et(o.c)), [lkCubuk('Kredi açığı', B.map(o => o.acik))], pu, { eksen: v => num(v, 0) });
}

function lkTablo() {
  const D = lkDilim(), h = (v, o, ad) => v == null ? `<td class="num yok">${/^(FKE|Likidite Endeksi)$/.test(ad) && o.a < LK.model.referans[0] ? 'kapsam dışı' : 'veri yok'}</td>` : null;
  $('lkTabloAlt').textContent = `Son ${lkAy} ay; dönem üstteki düğmelerle değişir`;
  $('lkTablo').innerHTML = `<thead><tr><th>Ay</th>${LK_SUTUN.map(s => `<th class="num">${s[0]}</th>`).join('')}</tr></thead><tbody>` + D.map(o => `<tr><td>${ayEt(o.a)}</td>${LK_SUTUN.map(([ad, f, d, q]) => h(f(o), o, ad) || `<td class="num"${q ? ` title="${o.a.slice(0, 4)} ${Math.ceil(+o.a.slice(5, 7) / 3)}. çeyrek"` : ''}>${num(f(o), d)}${q ? ` <small>Ç${Math.ceil(+o.a.slice(5, 7) / 3)}</small>` : ''}</td>`).join('')}</tr>`).join('') + '</tbody>';
  $('lkKaynak').innerHTML = '<thead><tr><th>Gösterge</th><th>Kurum</th><th>Seri kodu</th><th>Birim</th><th>Sıklık</th><th>Dönüşüm</th><th>Son gözlem</th></tr></thead><tbody>'
    + LK_KAYNAK.map(k => `<tr><td>${k[0]}</td><td><a href="${k[7] || EVDS_URL}" target="_blank" rel="noopener">${k[1]}</a></td><td>${k[2]}</td><td>${k[3]}</td><td>${k[4]}</td><td>${k[5]}</td><td>${k[6] ? lkTarih(LK.son[k[6]]) : tarihTR(LK.gun.pol_t)}</td></tr>`).join('') + '</tbody>';
}
function lkCsvMetni() {
  const s = v => v == null ? '' : String(v).replace('.', ',');
  return '\uFEFF' + [['Ay', ...LK_SUTUN.map(x => x[0])].map(x => `"${x}"`).join(';'), ...lkDilim().map(o => [o.a, ...LK_SUTUN.map(x => s(x[1](o)))].join(';'))].join('\r\n');
}
function lkCsvIndir() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lkCsvMetni()], { type: 'text/csv;charset=utf-8' }));
  a.download = `macrolenz_likidite_${LK.aylik.at(-1).a}_${lkAy}ay.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// "tarih;değer" satırları: 2026-12-24 veya 24.12.2026; ondalık virgül veya nokta. Okunamayan satır atlanır ve sayısı söylenir
function lkCsvOku(metin) {
  const r = [], kotu = [];
  metin.replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim()).forEach((x, i) => {
    const p = x.split(/[;\t]/).length > 1 ? x.split(/[;\t]/) : [x.slice(0, x.indexOf(',')), x.slice(x.indexOf(',') + 1)], t = p[0].replace(/"/g, '').trim(), m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    const g = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t, v = parseFloat((p[1] || '').replace(/"/g, '').trim().replace(',', '.'));
    if (/^\d{4}-\d{2}-\d{2}$/.test(g) && !isNaN(Date.parse(g)) && isFinite(v)) r.push([g, v]); else if (i) kotu.push(i + 1);
  });
  return { veri: r.sort((a, b) => a[0] < b[0] ? -1 : 1), kotu };
}
function lkCdsYukle(metin) {
  const { veri, kotu } = lkCsvOku(metin), n = $('lkCdsNot');
  if (!veri.length) { n.textContent = 'Dosya okunamadı. Beklenen biçim: her satırda "tarih;değer", örneğin 24.12.2026;277,4'; return; }
  const enc = veri.some(x => x[1] <= 20);
  lkDosya = veri; lkRiskRezerv();
  n.textContent = `Yüklediğiniz dosya: ${veri.length} gözlem, ${tarihTR(veri[0][0])} ile ${tarihTR(veri.at(-1)[0])} arası. ${kotu.length ? `${kotu.length} satır okunamadı ve atlandı. ` : ''}${enc ? 'Bazı değerler 20\'nin altında; birim yüzde olabilir, grafik baz puan bekler. ' : ''}Bu veri kullanıcı verisidir, yalnız bu sayfada durur, hiçbir yere gönderilmez ve endekslere girmez.`;
}

/* ---------- Kurulum ---------- */
function lkHepsi() {
  document.querySelectorAll('#desk-likidite [data-is]').forEach(b => { const n = +b.dataset.n, on = { donem: n === lkAy, reel: !!n === lkReel, iki: !lkKapali[n], cdssiz: lkCdssiz }[b.dataset.is]; if (on !== undefined) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); } });
  lkEndeksler(); lkParaKredi(); lkRiskRezerv(); lkGsyh(); lkTablo();
}
function lkTikla(e) {
  const b = e.target.closest('[data-is]'); if (!b || !LK) return; const n = +b.dataset.n;
  if (b.dataset.is === 'donem') lkAy = n;
  else if (b.dataset.is === 'reel') lkReel = !!n;
  else if (b.dataset.is === 'cdssiz') lkCdssiz = !lkCdssiz;
  else if (b.dataset.is === 'iki') { if (!lkKapali[n] && lkKapali[1 - n]) return; lkKapali[n] = !lkKapali[n]; }   // en az bir çizgi açık kalır
  else if (b.dataset.is === 'dosyasil') { lkDosya = null; $('lkCdsNot').textContent = 'Yüklenen dosya kaldırıldı. Kaynak: worldgovernmentbonds.com.'; }
  else if (b.dataset.is === 'csv') return lkCsvIndir();
  lkHepsi();
}
function likiditeCiz(veri) {
  if (!veri) { $('lkGozlem').innerHTML = '<span>Bu sayfanın verisi alınamadı. Değer uydurulmaz; veri gelince sayfa dolar.</span>'; return; }
  const ilk = !LK; LK = veri;
  const S = LK.son;
  $('lkGozlem').innerHTML = [['Endeksler', lkUzunAy(LK.yon.ay)], ['Para ve kredi', tarihTR(S.kredi)], ['CDS', tarihTR(S.cds)], ['Net rezerv', tarihTR(S.net)], ['GSYH', lkTarih(S.gsyh)], ['Veri derlemesi', zamanLk(LK.cekildi)]].map(([a, d]) => `<span>${a}: <b>${d}</b></span>`).join('');
  $('lkUyari').hidden = !LK.hata; $('lkUyari').textContent = LK.hata ? 'Son güncelleme denemesinde bazı seriler alınamadı. Ekranda son geçerli kayıt duruyor; tarihler bu kaydın kendi gözlem tarihleridir.' : '';
  if (ilk) { lkKur(); $('desk-likidite').addEventListener('click', lkTikla); }
  lkKpiler(); $('lkYorum').innerHTML = LK.yorum.map(p => `<p>${lkIz(p)}</p>`).join(''); lkHepsi();
}
const zamanLk = s => s ? new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
