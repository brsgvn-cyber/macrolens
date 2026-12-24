/* NEWS sekmesi (Baris, 2026-12-24): Trading Economics haber aracı (data-widget="ns-pro") ve Finlogix ekonomik takvimi.
   Üçüncü taraf betikleri yalnız sekme ilk açıldığında yüklenir; diğer sekmelerin hızını etkilemez. */
(function () {
  const ULKELER = ['Canada', 'China', 'Euro Area', 'European Union', 'France', 'G7', 'Germany', 'IMF', 'Japan', 'OPEC', 'Russia', 'Switzerland', 'Turkey', 'United Kingdom', 'United States'];
  // Aracın kendi ayar sayfasındaki (widgets.tradingeconomics.com) renk alanları, sitenin iki temasına göre. Yazı tipi ayarı yok.
  const ACIK = { containerColor: '#FFFFFF', textColor: '#1B2333', borderColor: '#E4E1D8', titleColor: '#0B1C3F', descriptionColor: '#3F4859', timeColor: '#5E6678',
    tabColor: '#5E6678', tabHoverColor: '#0B1C3F', tabActiveColor: '#0B1C3F', tabActiveBorderColor: '#C9A84C', countryChipColor: '#0B1C3F', countryChipTextColor: '#FFFFFF',
    categoryChipColor: '#8C7330', categoryChipTextColor: '#FFFFFF', spinnerColor: '#C9A84C', spinnerBackgroundColor: '#E4E1D8' };
  const KOYU = { containerColor: '#0B1C3F', textColor: '#F1F3F8', borderColor: '#1C3160', titleColor: '#F1F3F8', descriptionColor: '#A9B3C7', timeColor: '#A9B3C7',
    tabColor: '#A9B3C7', tabHoverColor: '#F1F3F8', tabActiveColor: '#F1F3F8', tabActiveBorderColor: '#C9A84C', countryChipColor: '#2C4478', countryChipTextColor: '#FFFFFF',
    categoryChipColor: '#C9A84C', categoryChipTextColor: '#0B1C3F', spinnerColor: '#C9A84C', spinnerBackgroundColor: '#1C3160' };
  // Betiği yükler; araç kutuya yerleşince "yükleniyor" yazısını kaldırır, yerleşmezse kaynak bağlantısına yönlendirir.
  function yukle(kutu, durum, adres, ad, baslat) {
    const dolu = () => kutu.querySelector('iframe');
    const hata = () => { if (dolu()) return; durum.hidden = false; durum.textContent = ad + ' şu anda yüklenemedi. Aşağıdaki kaynak bağlantısından açabilirsiniz.'; };
    const izle = new MutationObserver(() => { if (dolu()) { durum.hidden = true; izle.disconnect(); } });
    izle.observe(kutu, { childList: true, subtree: true });
    const s = document.createElement('script');
    s.src = adres; s.async = true; s.onerror = hata;
    s.onload = () => { try { baslat?.(); } catch (e) { hata(); } };
    document.body.appendChild(s);
    setTimeout(hata, 15000);
  }
  let acildi = false;
  window.haberAc = function () {
    const kutu = document.getElementById('haberKutu'), durum = document.getElementById('haberDurum');
    if (acildi || !kutu) return;
    acildi = true;
    const d = document.createElement('div');
    d.className = 'te-embed';
    Object.assign(d.dataset, { widget: 'ns-pro', width: '850', height: '604', useContainerSize: 'true', pageSize: '26',
      tabs: JSON.stringify([{ name: 'Economy', countries: ULKELER, categories: ['Economy'] }]) });
    const koyu = document.documentElement.classList.contains('tema-terminal');
    d.dataset.colorTheme = koyu ? 'Dark' : 'Light';
    d.dataset[koyu ? 'darkThemeColors' : 'lightThemeColors'] = JSON.stringify(koyu ? KOYU : ACIK);
    d.dataset.border = JSON.stringify({ width: 0, radius: 0 });
    kutu.appendChild(d);
    // TE'nin verdiği kodda adres widget.… (açılmıyor); aynı dosyayı widgets.… sunuyor (2026-12-24 kontrol edildi).
    yukle(kutu, durum, 'https://widgets.tradingeconomics.com/widget.js', 'Haber akışı');
    // Finlogix: takvimin renk ve Türkçe seçeneği yok. Saat dilimi verilmezse Türkiye'deki ziyaretçiye Sidney saati gösteriyor.
    yukle(document.getElementById('ekoTakvimKutu'), document.getElementById('ekoTakvimDurum'), 'https://widget.finlogix.com/Widget.js', 'Ekonomik takvim', () =>
      window.Widget.init({ widgetId: 'c16ceaec-2e63-41e4-9689-06cf2ba564ac', type: 'EconomicCalendar', language: 'en', isAdaptive: true,
        renderDocumentId: 'ekoTakvim', outterInjectedTimezone: 'Europe/Istanbul' }));
  };
})();
