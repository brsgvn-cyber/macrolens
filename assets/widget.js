// Gömülen kart: yalnız "gomme" işaretli kartlar açılır; adres parametresi sayfaya yazılmaz, listeden eşlenir.
(async function () {
  const q = new URLSearchParams(location.search), $ = id => document.getElementById(id);
  if (q.get('tema') === 'koyu') document.documentElement.classList.add('koyu');
  const k = window.MLKartlar.bul(q.get('kart') || 'net-rezerv');
  if (!k || !k.gomme) { $('wgGovde').innerHTML = '<p class="kp-bos">Bu kart gömülemez.</p>'; return; }
  $('wgAd').textContent = k.gommeAd || k.ad;
  document.title = 'MacroLenz Research: ' + (k.gommeAd || k.ad);
  $('wgKaynak').textContent = 'Kaynak: ' + (k.gommeKaynak || k.kaynak);
  let v = {};
  try { const r = await fetch('/api/kart?kart=' + k.id); if (r.ok) v = await r.json(); } catch (e) { console.warn('[widget]', e); }
  $('wgGovde').innerHTML = window.MLKartlar.govde(k, v);
})();
