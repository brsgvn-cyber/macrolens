# Geçmiş seriler (site grafikleri için başlangıç verisi)

- `tr_2y_haftalik.csv`: Türkiye 2 yıllık gösterge tahvil faizi, her haftanın son işlem günü. Kaynak: doviz.com tarihsel veri (https://www.doviz.com/tahvil/tr-2-yillik-tahvil/tarihsel-veri), 2026-12-07'de alındı. 2026-01-12 sonrası macrolenz-os `data/tahvil/tr_2y.csv` günlük kaydından gelir.
- `cds_5y_haftalik.csv`: Türkiye 5 yıllık CDS (baz puan), her haftanın son işlem günü, 14.45 GMT kaydı. Kaynak: worldgovernmentbonds.com (https://www.worldgovernmentbonds.com/cds-historical-data/turkey/5-year/), 2026-12-07'de alındı. Sonraki günler macrolenz-os günlük `raw/cds.json` kayıtlarından eklenir.
- `tcmb_politika_faizi.csv`: TCMB bir hafta vadeli repo (politika faizi), yürürlük tarihleri. Kaynak: TCMB, Merkez Bankası Faiz Oranları, 1 Hafta Repo (https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Temel+Faaliyetler/Para+Politikasi/Merkez+Bankasi+Faiz+Oranlari/1+Hafta+Repo), 2026-12-07'de alındı; Haziran 2018 - Şubat 2023 satırları aynı tablodan 2026-12-10'da eklendi. Yeni kararlar macrolenz-os `data/faiz/politika_kararlari.csv`'den eklenir (yürürlük: karar ertesi gün).
- `tr_10y_aylik.csv`: Türkiye 10 yıllık gösterge tahvil faizi, her ayın son işlem günü (Aralık 2014 - Kasım 2026). Kaynak: doviz.com tarihsel veri (https://www.doviz.com/tahvil/tr-10-yillik-tahvil/tarihsel-veri), 2026-12-09'da alındı. Sonraki aylar macrolenz-os `data/tahvil/tr_10y.csv` günlük kaydından gelir.
- `toplanti_takvimi.csv`: merkez bankalarının karar günleri (sonraki toplantı sütunu için). Kaynaklar satırlarda: TCMB takvimi (2027 ilk yarı QNB Invest aktarımı), Federal Reserve FOMC takvimi, ECB Yönetim Konseyi takvimi, İngiltere Merkez Bankası MPC tarihleri, Japonya Merkez Bankası toplantı takvimi; 2026-12-09'da alındı. Yeni yıl takvimleri açıklandıkça eklenir.

## evds_gruplar.json (2026-12-11)
TCMB EVDS'deki tüm veri gruplarının kodu, adı ve frekansı (igmevdsms-dis/datagroups). Yeni seri ararken başvuru listesi; scripts/evds_ara.py ile anahtar kelimeyle keşif yapılır.

## ZihniSinir rejim sinyali girdileri (2026-12-20)
- `cds_tr_5y_wgb_haftalik.csv`: Türkiye 5Y CDS (bp), Aralık 2015'ten her haftanın son işlem günü. Kaynak: worldgovernmentbonds.com (https://www.worldgovernmentbonds.com/cds-historical-data/turkey/5-year/), 2026-12-20'de Barış'ın onayıyla yerleşik tarayıcıdan okundu (robots.txt tüm yollara açık, kullanım koşullarında kazıma yasağı yok).
- `cds_abd_5y_wgb_haftalik.csv`: ABD 5Y CDS (bp), Nisan 2017'den haftalık, aynı kaynak (/united-states/5-year/). Seri seyrek ve bazı dönemlerde donuk.
- `cds_tr_5y_gunluk_baris.csv`: Türkiye 5Y CDS günlük (Ocak 2022 - 17 Aralık 2026), Barış'ın gönderdiği tr5yılcds.xlsx "TRCDS" sayfası ("Şimdi" sütunu). Dosyadaki "USCDS" sayfası TRCDS'nin birebir kopyasıydı, kullanılmadı.
- `fred/`: FRED DFEDTARL, DFEDTARU, CPIAUCSL son başarılı çekim kopyası (FRED CSV ara sıra 403 verdiğinde scripts/fx_rejim_sinyali.py bunu kullanır).
