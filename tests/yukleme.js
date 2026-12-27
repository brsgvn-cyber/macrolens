// Yükleme denetimi: ilk açılışta istenen dosyalar, yavaş ve bozuk kaynaklar, kayıtlı veri (2026-12-25).
// Çalıştırma: depo kökünü ve /api uçlarını sunan bir adresle  node tests/yukleme.js http://localhost:8102
const { chromium } = require('playwright');
const kok = (process.argv[2] || 'http://localhost:8102').replace(/\/$/, '');
const MASALAR = ['alm', 'faiz', 'fx', 'macro', 'tcmb', 'odemeler', 'likidite', 'corp', 'zihnisinir', 'news', 'metod'];
let hata = 0;
const denet = (ad, kosul, ek = '') => { if (!kosul) hata++; console.log(`${kosul ? 'TAMAM' : 'HATA '} ${ad}${ek ? ' · ' + ek : ''}`); };

// kural: adres -> 'as' (hiç yanıt verme) | 'boz' (503) | ms (gecikme); çalışırken değiştirilebilir
async function ac(b, kural = {}, yol = '/', w = 1280) {
  const c = await b.newContext({ viewport: { width: w, height: 900 } }), p = await c.newPage();
  p.kural = kural; p.istek = []; p.hatalar = [];
  p.on('pageerror', e => p.hatalar.push(e.message));
  await p.route('**/*', async r => {
    const u = new URL(r.request().url()); if (u.origin !== new URL(kok).origin) return r.fulfill({ status: 200, body: '' });
    p.istek.push(u.pathname); const k = p.kural[u.pathname];
    if (k === 'as') return;
    if (k === 'boz') return r.fulfill({ status: 503, body: 'hata' });
    if (k) await new Promise(z => setTimeout(z, k));
    r.continue().catch(() => {});
  });
  await p.goto(kok + yol);
  return p;
}
const git = (p, m) => p.click(`.desk-tab[data-desk="${m}"]`);
const bildirim = p => p.evaluate(() => document.querySelector('.workspace.active > .masa-durum')?.innerText || '');
const gorunur = (p, id) => p.evaluate(i => { const c = document.getElementById(i); return !!c && !!c.offsetParent && GRAFIKLER().some(t => t.canvas === c); }, id);

const SENARYO = [
  async function ilkAcilis(b) {
    const p = await ac(b); await p.waitForFunction(() => MASA_DURUM.alm?.bitti && !bekliyor('site') && !bekliyor('abd')); await p.waitForTimeout(500);
    const fazla = p.istek.filter(u => ['/api/fred', '/api/enflasyon', '/api/fed10y', '/data/fx_regime_signal.json', '/data/carry.json', '/data/tuik.json', '/kaynak/ana.html', '/kaynak/turkiye.html', '/kaynak/kurumsal.html'].includes(u) || u.startsWith('/assets/masa-') && u.endsWith('.js'));
    denet('ilk açılışta diğer masaların dosyaları istenmez', !fazla.length, fazla.join(' '));
    const n = await p.evaluate(() => GRAFIKLER().filter(t => !t.canvas.closest('#desk-alm')).length);
    denet('ilk açılışta diğer masaların grafikleri oluşturulmaz', n === 0, `${n}`);
    for (const m of MASALAR) { await git(p, m); await p.waitForFunction(x => MASA_DURUM[x]?.bitti, m); }
    await p.waitForTimeout(500);
    const say = {}; p.istek.filter(u => u !== '/').forEach(u => say[u] = (say[u] || 0) + 1);
    const cift = Object.entries(say).filter(([, x]) => x > 1);
    denet('10 masa gezilince hiçbir dosya ikinci kez istenmez', !cift.length, cift.join(' '));
    denet('/data/carry.json ve tüm masa verileri geldi', await p.evaluate(() => ['site', 'market', 'fred', 'abd', 'enfl', 'carry', 'makro', 'pmi', 'rejim'].every(a => SRC[a])));
    denet('sayfa hatası yok', !p.hatalar.length, p.hatalar.join(' | ')); await p.context().close();
  },
  async function yanitsizApi(b) {
    const p = await ac(b, { '/api/market': 'as', '/api/fred': 'as', '/api/abd_egri': 'as', '/api/enflasyon': 'as', '/api/fed10y': 'as' });
    await p.waitForFunction(() => document.getElementById('kpiPolicy').textContent.includes('%') && Chart.getChart('eurobondChart'), null, { timeout: 4000 });
    denet('API yanıt vermezken ilk masa 4 saniye içinde kullanılabilir', true);
    const k = await p.evaluate(() => ['kpiUsdTl', 'kpiEurUsd', 'kpiVix'].filter(i => getComputedStyle(document.getElementById(i)).visibility === 'visible'));
    denet('gelmeyen kur ve VIX yerine yedek değer görünmez', !k.length && !/VIX|51,2463/.test(await p.innerText('#signalList')), k.join());
    const eksik = [];
    for (const m of MASALAR) { if (!await p.isVisible(`.desk-tab[data-desk="${m}"]`)) { eksik.push(m); continue; } await git(p, m); await p.waitForFunction(x => MASA_DURUM[x]?.bitti, m, { timeout: 4000 }).catch(() => eksik.push(m)); }
    denet('10 sekmenin tümü menüde ve açılıyor', !eksik.length, eksik.join());
    await git(p, 'faiz'); await p.waitForTimeout(1100);
    denet('Türkiye faiz grafiği FRED beklenmeden çizilir', await gorunur(p, 'chartTrfaiz'));
    denet('bekleyen kaynak masada yazıyor', /Yükleniyor:.*FRED/.test(await bildirim(p)), await bildirim(p));
    denet('sayfa hatası yok', !p.hatalar.length, p.hatalar.join(' | ')); await p.context().close();
  },
  async function gecFred(b) {
    const p = await ac(b, { '/api/fred': 3500 }, '/terminal#faiz'); await p.waitForFunction(() => MASA_DURUM.faiz?.bitti && !bekliyor('site'));
    const once = await gorunur(p, 'chartPrime'); await p.waitForFunction(() => !bekliyor('fred')); await p.waitForTimeout(200);
    denet('geç gelen FRED kartları sayfa yenilenmeden çizilir', !once && await gorunur(p, 'chartPrime') && await gorunur(p, 'chartEuro') && !await bildirim(p)); await p.context().close();
  },
  async function kayitliVeri(b) {
    const p = await ac(b); await p.waitForFunction(() => SRC.site && SRC.market); await p.waitForTimeout(2600);   // yanıtlar tarayıcıya kaydedilir
    p.kural = { '/data/site.json': 'boz', '/api/market': 'boz' }; await p.goto(kok + '/?x=1#tcmb');
    await p.waitForFunction(() => SRC.site && MASA_DURUM.tcmb?.bitti); await p.waitForTimeout(400);
    const n = await bildirim(p);
    denet('kaynak bozukken son başarılı kayıt, tarihiyle gösterilir', /Güncel değil: Türkiye verileri.*tarihinde kaydedilen/.test(n) && await gorunur(p, 'ch-tcmb-ndv') && await gorunur(p, 'chartRezervH'), n.split('\n')[0]);
    denet('kayıtlı fiyatla PİYASA CANLI yazmaz', await p.evaluate(() => document.getElementById('liveBadgeText').textContent !== 'PİYASA CANLI'));
    p.kural = {}; await p.waitForFunction(() => VERI.durum('/data/site.json').durum === 'geldi', null, { timeout: 15000 }); await p.waitForTimeout(600);
    const s = await p.evaluate(() => [...document.querySelectorAll('#desk-tcmb .grid-12 > *')].filter(x => !x.hidden).map(x => x.dataset.klasik).join());
    denet('kaynak düzelince güncel veri gelir, kart sırası bozulmaz', !await bildirim(p) && s === 'tbl-tcmb-akis,ch-tcmb-selale,ch-tcmb-ndv,chartRezervH,chartRezervIthalat,ch-tcmb-nur' && await gorunur(p, 'ch-tcmb-ndv'), s);
    denet('sayfa hatası yok', !p.hatalar.length, p.hatalar.join(' | ')); await p.context().close();
  },
  async function kayitsizHata(b) {
    const p = await ac(b, { '/data/site.json': 'boz', '/kaynak/ana.html': 'boz' }); await p.waitForFunction(() => !bekliyor('site')); await p.waitForTimeout(200);
    denet('Türkiye verisi alınamazsa bu açıkça yazılır', /Alınamadı: Türkiye verileri/.test(await bildirim(p)) && await p.evaluate(() => document.getElementById('kpiPolicy').closest('.kpi-card').classList.contains('kpi-varsayilan')));
    await git(p, 'faiz'); await p.waitForFunction(() => MASA_HATA.has('faiz'), null, { timeout: 8000 }); await p.waitForTimeout(100);
    p.kural = {}; await p.click('#desk-faiz .masa-durum button'); await p.waitForFunction(() => SRC.site && MASA_DURUM.faiz?.bitti, null, { timeout: 12000 }); await p.waitForTimeout(400);
    denet('"Yeniden dene" ile masa ve veri gelir', await gorunur(p, 'chartTrfaiz') && !await bildirim(p), await bildirim(p)); await p.context().close();
  }
];
(async () => {
  const b = await chromium.launch();
  await Promise.all(SENARYO.map(f => f(b).catch(e => denet(`${f.name} tamamlandı`, false, e.message.split('\n')[0]))));
  await b.close();
  console.log(hata ? `${hata} denetim başarısız` : 'Tüm denetimler geçti'); process.exit(hata ? 1 : 0);
})();
