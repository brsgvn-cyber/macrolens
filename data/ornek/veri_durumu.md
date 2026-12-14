# Altı grafik verisi: çekim durumu (2026-12-14)

| Veri | Durum | Not |
|---|---|---|
| TEFAS TI1, TZL, GTL, YLB, FI5 | Çekilemedi | tefas.gov.tr bulut IP'sini güvenlik duvarında reddediyor ("Request Rejected", robots.txt bile okunamıyor). Bot koruması atlatılmaz; Windows (TR IP) yolundan `scripts/alti_grafik_veri.py` içindeki tefas() çalıştırılmalı. |
| İSO Türkiye imalat PMI | Kısmen | Zip indirildi (data/ornek/iso_pmi/). İçinde yalnız Eylül-Kasım 2026 bültenleri var: 47,9 / 47,3 / 46,8. Tarihçe tablosu yok. |
| Euro Bölgesi HCOB imalat PMI (2022-) | Bulunamadı | S&P Global verisi lisanslı; açık ve tam aylık tarihçe veren güvenilir kaynak bulunamadı. Yalnız tek tek basın bültenleri var. |
| TÜİK kişi başı GSYH (USD) 2011-2025 | Çekilemedi | api.tuik.gov.tr 502; veriportali bir SPA, veriyi nsiws.tuik.gov.tr SDMX servisinden alıyor, o servise erişim bu oturumda onaylanmadı. Haberlere göre 2025 değeri 18.103 USD (TÜİK, 31.08.2026), resmî tablodan doğrulanmadı. |
