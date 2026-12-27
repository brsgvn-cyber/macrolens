/* =========================================================
   ÖDEMELER DENGESİ ve ÜLKE BİLANÇOSU (2026-12-20)
   Veri: site.json turkiye.odemeler_dengesi. Son başarılı kayıt tarayıcıda saklanır; sayfa yenilenip veri
   gelmezse (bağlantı, önbellek) boş ekran yerine bu kayıt meta tarihleriyle gösterilir.
   ========================================================= */
const BOP_ANAHTAR = 'macrolenz_bop_snapshot_v1';
const mlr = (v, d = 1) => (v == null || isNaN(v)) ? '-' : num(v, d) + ' mlr $';
const sMlr = (v, d = 1) => (v == null || isNaN(v)) ? '-' : sNum(v, d) + ' mlr $';
const ceyrekTR = s => { if (!s) return '-'; const m = String(s).match(/^(\d{4})-Ç([1-4])$/); return m ? `${m[1]} ${m[2]}. çeyrek (${AY_UZUN[3 * m[2] - 1]} sonu)` : tarihTR(s); };
const zamanTR = s => s ? new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
function bopSnapshotOku() { try { const x = JSON.parse(localStorage.getItem(BOP_ANAHTAR) || 'null'); return x && x.veri ? x : null; } catch (e) { return null; } }
function bopSnapshotYaz(veri) { try { localStorage.setItem(BOP_ANAHTAR, JSON.stringify({ veri, alinma: new Date().toISOString() })); } catch (e) {} }

function bopKpi(n, k, opt) {
  const yaz = (id, t, c) => { const el = $(id); if (!el) return; el.textContent = t; if (c !== undefined) el.className = c; };
  if (!k) {
    yaz(`bopK${n}`, '-'); yaz(`bopK${n}a`, 'Veri yayımlanmadı veya alınamadı'); yaz(`bopK${n}b`, '');
    yaz(`bopK${n}d`, 'Dipnot: seri bu derlemede bulunamadı; değer uydurulmaz.'); return;
  }
  const iyi = opt.yuksekIyi ? k.fark : -k.fark;
  yaz(`bopK${n}`, opt.deger(k.deger), 'kpi-value mono ' + (opt.isaretli ? cls(k.deger) : ''));
  yaz(`bopK${n}a`, opt.alt(k));
  yaz(`bopK${n}b`, `${opt.ceyrek ? 'ΔÇeyrek' : 'ΔAy'} ${opt.fark(k.fark)}`, 'mono ' + cls(iyi));
  yaz(`bopK${n}d`, `Son gözlem: ${opt.ceyrek ? ceyrekTR(k.donem) : tarihTR(k.donem)} · Önceki: ${opt.deger(k.onceki)} · ${k.kaynak}`);
}

function bopCiz(B, durum) {
  if (!B) return;
  const M = B.meta || {}, K = B.kpi || {};
  $('bopAylikSon').textContent = tarihTR(M.aylik_son);
  $('bopCeyrekSon').textContent = ceyrekTR(M.ceyreklik_son);
  $('bopDerleme').textContent = zamanTR(B.guncelleme);
  const ob = $('bopOnbellek');
  ob.hidden = durum.tip !== 'onbellek';
  if (durum.tip === 'onbellek') ob.textContent = `Güncel veri alınamadı; bu tarayıcıda saklanan son başarılı kayıt gösteriliyor (kaydedilme: ${zamanTR(durum.alinma)}). Tarihler kaydın kendi gözlem dönemleridir.`;

  bopKpi(1, K.cari12, { isaretli: true, yuksekIyi: true, deger: v => sMlr(v), fark: v => sMlr(v), alt: k => `Son ay: ${sMlr(k.aylik, 2)}` });
  bopKpi(2, K.cekirdek12, { isaretli: true, yuksekIyi: true, deger: v => sMlr(v), fark: v => sMlr(v), alt: k => `12A altın net ${sMlr(k.altin12)} · enerji net ${sMlr(k.enerji12)}` });
  bopKpi(3, K.kvdb_rezerv, { yuksekIyi: false, deger: v => pct(v, 1), fark: v => sNum(v, 1) + ' puan', alt: k => `Borç ${mlr(k.borc)} · Rezerv ${mlr(k.rezerv)}` });
  bopKpi(4, K.uyp, { ceyrek: true, isaretli: true, yuksekIyi: true, deger: v => sMlr(v), fark: v => sMlr(v), alt: k => `Varlık ${mlr(k.varlik)} · Yükümlülük ${mlr(k.yukumluluk)}` });

  // Orta sol: aylık cari denge ve bileşenleri
  const A = B.aylik;
  if (A?.seri?.length) {
    $('bopG1Son').textContent = tarihTR(A.son); $('bopG1Kaynak').textContent = A.kaynak || 'TCMB EVDS';
    const S = A.seri, L = S.map(o => ayEt(o.t));
    const cubuk = (ad, alan, renk) => ({ type: 'bar', label: ad, data: S.map(o => o[alan]), backgroundColor: renk, stack: 'b', yAxisID: 'y', order: 2, barPercentage: 0.9, categoryPercentage: 0.85 });
    ciz('bopCariChart', { data: { labels: L, datasets: [
      cubuk('Mal dengesi', 'mal', C.cyan), cubuk('Hizmet dengesi', 'hizmet', C.green), cubuk('Birincil gelir', 'birincil', C.red), cubuk('İkincil gelir', 'ikincil', C.grey),
      { type: 'line', label: 'Cari denge, 12A', data: S.map(o => o.cari12), borderColor: C.gold, backgroundColor: C.gold, borderWidth: 2, pointRadius: 0, yAxisID: 'y2', order: 1, spanGaps: true },
      { type: 'line', label: 'Çekirdek cari, 12A', data: S.map(o => o.cekirdek12), borderColor: C.violet, backgroundColor: C.violet, borderWidth: 1.6, borderDash: [5, 4], pointRadius: 0, yAxisID: 'y2', order: 1, spanGaps: true }
    ] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${sMlr(c.parsed.y, c.dataset.type === 'line' ? 1 : 2)}`,
        footer: it => { const o = S[it[0].dataIndex]; return o.cari != null ? `Aylık cari denge: ${sMlr(o.cari, 2)}` : ''; } } } },
      scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
        y: { stacked: true, title: { display: true, text: 'Aylık, milyar $' }, ticks: { callback: v => num(v, 0) } },
        y2: { position: 'right', grid: { display: false }, title: { display: true, text: '12A birikimli, milyar $' }, ticks: { callback: v => num(v, 0) } } } } });
  }

  // Orta sağ: 12A finansman ve rezerv köprüsü (şelale)
  const KO = B.kopru;
  if (KO?.adimlar?.length) {
    $('bopG2Son').textContent = tarihTR(KO.donem);
    $('bopKopruAlt').textContent = `${tarihTR(KO.bas)} - ${tarihTR(KO.donem)} toplamı · cari denge, net finansman girişleri ve net hata ve noksan; sonuç resmi rezerv değişimi (milyar $)`;
    let k = 0; const etiket = [], aralik = [], renk = [], deger = [];
    KO.adimlar.forEach((a, i) => {
      const bas = i === 0 ? 0 : k, bit = bas + (a.v || 0); k = bit;
      etiket.push(a.ad); aralik.push([bas, bit]); deger.push(a.v);
      renk.push(i === 0 ? (a.v < 0 ? C.red : C.green) : (a.v >= 0 ? C.green : C.red));
    });
    etiket.push('Resmi rezerv değişimi'); aralik.push([0, KO.rezerv]); deger.push(KO.rezerv); renk.push(C.gold);
    const degerYaz = { id: 'bopDeger', afterDatasetsDraw(ch) {
      const { ctx } = ch; const m = ch.getDatasetMeta(0);
      ctx.save(); ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = '#E9EDF5';
      m.data.forEach((bar, i) => { const v = deger[i]; if (v == null) return; const ust = Math.min(bar.y, bar.base);
        ctx.fillText(sNum(v, 1), bar.x, ust - 4); });
      ctx.restore();
    } };
    const dar = window.innerWidth < 700;
    ciz('bopKopruChart', { type: 'bar', data: { labels: etiket.map(t => dar ? t.split(' ') : t), datasets: [{ label: 'Milyar $', data: aralik, backgroundColor: renk, borderSkipped: false, barPercentage: 0.7 }] },
      plugins: [degerYaz],
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 16 } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${etiket[c.dataIndex]}: ${sMlr(deger[c.dataIndex])}`,
          afterLabel: c => c.dataIndex > 0 && c.dataIndex < etiket.length - 1 ? `Birikimli: ${sMlr(aralik[c.dataIndex][1])}` : '' } } },
        scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: false, font: { size: 9.5 } } },
          y: { title: { display: true, text: 'Milyar $' }, ticks: { callback: v => num(v, 0) } } } } });
    $('bopKopruNot').textContent = (KO.dipnot || '') + ' Pozitif adım net giriş, negatif adım net çıkıştır.';
  }

  // Alt sol: finansman kalitesi tablosu
  const F = B.finansman;
  if (F?.satirlar?.length) {
    $('bopT1Son').textContent = tarihTR(F.donem);
    const fz = F.cari_fazla;
    let h = `<thead><tr><th>Kalem</th><th class="num">Aylık (${ayEt(F.donem)})</th><th class="num">12A birikimli</th><th class="num">12A karşılama</th></tr></thead><tbody>`;
    F.satirlar.forEach(r => {
      const alt = r.ad.startsWith('  '), sum = r.k === 'cari' || r.k === 'rezerv';
      h += `<tr class="${alt ? 'alt' : ''}${sum ? ' sum' : ''}"><td>${r.ad.trim()}</td><td class="num ${cls(r.aylik)}">${sNum(r.aylik, 2)}</td><td class="num ${cls(r.t12)}">${sNum(r.t12, 1)}</td><td class="num">${r.karsilama == null ? (alt || sum ? '' : '-') : sPct(r.karsilama, 0).replace('+', '')}</td></tr>`;
    });
    h += `<tr class="ara"><td colspan="4">12A finansman karşılama oranı</td></tr>`;
    h += `<tr><td>Toplam net finansman / cari açık</td><td class="num"></td><td class="num"></td><td class="num">${F.karsilama_toplam == null ? '-' : pct(F.karsilama_toplam, 0)}</td></tr>`;
    h += `<tr><td>Doğrudan yatırım / cari açık</td><td class="num"></td><td class="num"></td><td class="num">${F.karsilama_dy == null ? '-' : pct(F.karsilama_dy, 0)}</td></tr></tbody>`;
    $('bopFinansTablo').innerHTML = h;
    const sg = $('bopSinyal'); sg.hidden = !F.sinyal; sg.textContent = F.sinyal ? 'Sinyal notu: ' + F.sinyal : '';
    $('bopFinansNot').textContent = 'Toplam net finansman: doğrudan, portföy, diğer yatırımlar ve finansal türevlerin net girişi (rezervler hariç).' + (fz ? ' Dipnot: 12A cari denge fazla verdiği için karşılama oranları "-" gösterilir.' : '');
  }

  // Alt sağ: vade ve döviz riski
  const R = B.risk || {}, notlar = [];
  const CV = R.cevirme;
  if (CV) {
    $('bopT2Son').textContent = tarihTR(CV.donem);
    const sat = (ad, a) => `<tr><td>${ad}</td><td class="num">${pct(CV.son[a], 1)}</td><td class="num">${pct(CV.onceki[a], 1)}</td><td class="num ${cls(CV.son[a] - CV.onceki[a])}">${sNum(CV.son[a] - CV.onceki[a], 1)}</td><td class="num">${pct(CV.yil_once[a], 1)}</td></tr>`;
    $('bopCevirmeTablo').innerHTML = `<thead><tr><th>Dış borç çevirme oranı</th><th class="num">${ayEt(CV.donem)}</th><th class="num">${ayEt(CV.onceki_donem)}</th><th class="num">ΔAy (puan)</th><th class="num">${ayEt(CV.yil_once_donem)}</th></tr></thead><tbody>`
      + sat('Bankalar', 'K1') + sat('Bankalar (tahvil dahil)', 'K3') + sat('Reel sektör (diğer sektörler)', 'K2') + sat('Reel sektör (tahvil dahil)', 'K4') + '</tbody>';
  } else { $('bopT2Son').textContent = '-'; $('bopCevirmeTablo').innerHTML = '<tbody><tr><td>Dış borç çevirme oranları</td><td class="num">-</td></tr></tbody>'; notlar.push('Çevirme oranları bu derlemede alınamadı.'); }
  const DV = R.doviz;
  if (DV) {
    $('bopT3Son').textContent = ceyrekTR(DV.donem);
    const s = DV.son, o = DV.onceki;
    const sat = (ad, a, b) => { const kv = b ? s.kisa[a] + s.kisa[b] : s.kisa[a], uv = b ? s.uzun[a] + s.uzun[b] : s.uzun[a], top = kv + uv;
      const ot = b ? o.kisa[a] + o.kisa[b] + o.uzun[a] + o.uzun[b] : o.kisa[a] + o.uzun[a];
      return `<tr><td>${ad}</td><td class="num">${num(kv, 1)}</td><td class="num">${num(uv, 1)}</td><td class="num">${num(top, 1)}</td><td class="num">${pct(100 * top / s.toplam, 1)}</td><td class="num ${cls(-(top - ot))}">${sNum(top - ot, 1)}</td></tr>`; };
    $('bopDovizTablo').innerHTML = `<thead><tr><th>Brüt dış borç</th><th class="num">&lt;1Y</th><th class="num">&gt;1Y</th><th class="num">Toplam</th><th class="num">Pay</th><th class="num">ΔÇeyrek</th></tr></thead><tbody>`
      + sat('USD', 'usd') + sat('EUR', 'eur') + sat('TL / Diğer', 'tl', 'diger')
      + `<tr class="sum"><td>Toplam</td><td class="num">${num(s.kisa.toplam, 1)}</td><td class="num">${num(s.uzun.toplam, 1)}</td><td class="num">${num(s.toplam, 1)}</td><td class="num">%100</td><td class="num ${cls(-(s.toplam - o.toplam))}">${sNum(s.toplam - o.toplam, 1)}</td></tr></tbody>`;
    notlar.push(`Döviz kırılımı ${ceyrekTR(DV.donem)}; vade orijinal vadeye göredir (&lt;1Y kısa, &gt;1Y uzun). "Diğer": JPY, SDR ve diğer para birimleri; TL ${num(s.kisa.tl + s.uzun.tl, 1)} mlr $.`);
  } else { $('bopT3Son').textContent = '-'; $('bopDovizTablo').innerHTML = '<tbody><tr><td>Brüt dış borç döviz kırılımı</td><td class="num">-</td></tr></tbody>'; notlar.push('Döviz ve vade kırılımı henüz yayımlanmadı veya alınamadı.'); }
  notlar.push('Çevirme oranı %100\'ün üzerindeyse dönemde ödenenden fazla yeni dış borç kullanılmıştır.');
  const KV = K.kvdb_rezerv, VP = KV?.vade_payi;
  SORU.yaz($('bopRiskNot').closest('.panel'), SORU.disBorc(KV));
  if (VP) notlar.unshift(`Bir yıl içinde vadesi dolan borç kalan vadeye göredir: ${ceyrekTR(VP.donem)} ${mlr(VP.borc)}, toplam brüt dış borç ${mlr(VP.toplam)}. Rezerv oranı ${tarihTR(KV.donem)}: ${mlr(KV.borc)} borç, ${mlr(KV.rezerv)} brüt rezerv. Vadesi dolan borcun tamamı geri ödenmez, bir bölümü yenilenir.`);
  $('bopRiskNot').innerHTML = notlar.join(' ');
}

function bopYukle(src) {
  const B = src.site?.turkiye?.odemeler_dengesi;
  if (B) { bopSnapshotYaz(B); bopCiz(B, { tip: 'canli' }); return; }
  const s = bopSnapshotOku(); if (s) bopCiz(s.veri, { tip: 'onbellek', alinma: s.alinma });
}
