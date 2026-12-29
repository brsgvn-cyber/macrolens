#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MacroLenz Research | Carry getirisi hesaplayıcı ("Kazanç büyüdükçe kalan zaman kısalıyor")

Ne hesaplar
  1. Tarihsel: 1 Eylül 2023'te doları TL'ye çevirip politika faizinde (repoya ara
     verilen dönemlerde AOFM'de) tutanın birikmiş USD getirisi R_t.
  2. Projeksiyon: seçim tarihine kadar senaryo varsayımlarıyla R_t'nin uzatılması.
  3. Seçime kalan getiri K_t = (1 + R_seçim) / (1 + R_t) - 1 ve R_t >= K_t kesişimi.
  4. Carry cüzdanı: G = C * K_t, G / C ve G / (C + G) ayrı ölçüler olarak.

Önemli not: Projeksiyon kısmındaki faiz yolu ve kur değer kaybı temposu SENARYO
VARSAYIMIDIR. MacroLenz kur, faiz veya fiyat için seviye ya da hedef vermez; bu
kod hiçbir kur seviyesini çıktı olarak yazdırmaz. Yalnız yüzde getiri üretir.

Kullanım
  python3 carry_getirisi.py                       # veri/ klasöründeki CSV'lerle
  python3 carry_getirisi.py --evds                # veriyi EVDS'den tazeler (erişim varsa)
  python3 carry_getirisi.py --tv-csv usdtry.csv   # TradingView FX_IDC:USDTRY dışa aktarımı
  python3 carry_getirisi.py --json cikti.json     # site grafiği için seri dosyası
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

KLASOR = Path(__file__).resolve().parent
VERI = KLASOR / "veri"

# ---------------------------------------------------------------------------
# 1) PARAMETRELER (hepsi düzenlenebilir)
# ---------------------------------------------------------------------------
BASLANGIC = date(2023, 9, 1)        # t = 0, birikmiş getiri sıfır
BASLANGIC_KUR = 26.61               # görselin metodoloji notundaki başlangıç kuru
# Stopaj (2026-12-29; önce dayanağı bulunamayan sabit 0,0875 idi). Birikim politika faiziyle (ara dönemde AOFM) hesaplandığı için
# vergi de aynı aracın, yani TL reponun oranıdır: %15 (tam ve dar mükellef). Yalnız TL faizden kesilir; anapara ve kur farkından kesilmez.
STOPAJ = 0.15
# Karşılaştırma için: 6 aya kadar vadeli TL mevduat, GVK geçici 67. madde (yürürlük tarihi, oran)
STOPAJ_MEVDUAT = [
    (date(2020, 9, 30), 0.05),      # 3032 sayılı Cumhurbaşkanı Kararı ve uzatmaları
    (date(2024, 5, 1), 0.075),      # 8434
    (date(2024, 11, 1), 0.10),      # 9075
    (date(2025, 2, 1), 0.15),       # geçici indirim 31 Ocak 2025'te bitti
    (date(2025, 7, 9), 0.175),      # 10041
]


def stopaj_orani(g: date, stopaj) -> float:
    """g gününün oranı. stopaj tek sayı ya da STOPAJ_MEVDUAT gibi (yürürlük, oran) listesidir."""
    if isinstance(stopaj, (int, float)):
        return stopaj
    return [o for d, o in stopaj if d <= g][-1]



# "Bugün" iki ayrı kesittir:
#  GORSEL_KESIT: görselin veri kesiti. Görsel tam gün yazmıyor. ÇIKARIM: carry
#   cüzdanı notu "TCMB FİR, 13 Kas" diyor ve hesaplanan R_t 13.11.2026 haftasında
#   görseldeki ~%85'e denk geliyor. Bu tarih bir varsayımdır, --gorsel-kesit ile değişir.
#  GUNCEL_KESIT: gerçek verinin son tam haftası (ayrı, tarihli senaryo). --bugun ile değişir.
GORSEL_KESIT = date(2026, 11, 13)
BUGUN_VARSAYILAN = date(2026, 12, 11)

# Seçim tarihleri. Görsel yalnız ay veriyor (Kasım 2027, Nisan 2028).
# VARSAYIM: ayın ortasına yakın pazar günü (görseldeki dikey çizgilerin konumu).
SECIMLER = {
    "Kasım 2027 (erken seçim)": date(2027, 11, 14),
    "Nisan 2028 (normal takvim)": date(2028, 4, 16),
}

# Görsel kesiti: kur değer kaybı temposu (yıllık) ve carry cüzdanı
GORSEL_KUR_TEMPOSU = 0.195
CARRY_CUZDANI_MLR_USD = 26.1
CARRY_KAYNAK = ("TCMB Finansal İstikrar Raporu 2026-II (Kasım 2026, Sayı 43), "
                "Tablo IV.1. Tablo tanımı ve 26,1 milyar USD tutarı bu oturumda PDF "
                "açılamadığı için TEYİT EDİLEMEDİ; değer görselden alınmış başlangıç "
                "varsayımıdır.")

# Projeksiyon faiz yolu: (geçerlilik tarihi, oran, etiket)
# Geçerlilik tarihi PPK gününün ertesi günüdür (TCMB tablolarındaki gibi).
# 'GÖRSEL' görselin notunda yazan değer, 'SENARYO' görselin vermediği ara adım.
PROJEKSIYON_FAIZ = [
    # (tarih,              oran,  etiket)
    (None,                 0.39, "GÖRSEL: bugün %39 gecelik fonlama (AOFM, repo ihalesine ara)"),
    (date(2027, 1, 22),    0.36, "GÖRSEL: Ocak 2027 %36 (PPK 21 Ocak 2027, tarih TCMB takviminde)"),
    (date(2027, 3, 12),    0.345, "SENARYO: PPK Mart 2027 (gün varsayım)"),
    (date(2027, 4, 23),    0.33, "SENARYO: PPK Nisan 2027 (gün varsayım)"),
    (date(2027, 6, 11),    0.315, "SENARYO: PPK Haziran 2027 (gün varsayım)"),
    (date(2027, 7, 23),    0.30, "SENARYO: PPK Temmuz 2027 (tarih varsayım)"),
    (date(2027, 9, 10),    0.29, "SENARYO: PPK Eylül 2027 (tarih varsayım)"),
    (date(2027, 10, 22),   0.28, "GÖRSEL: Kasım 2027'de %28 (son adım Ekim PPK varsayımı)"),
    (date(2027, 12, 10),   0.265, "SENARYO: PPK Aralık 2027 (tarih varsayım)"),
    (date(2028, 1, 21),    0.25, "SENARYO: PPK Ocak 2028 (tarih varsayım)"),
    (date(2028, 3, 10),    0.24, "GÖRSEL: Nisan 2028'de %24 (son adım Mart PPK varsayımı)"),
]

# Haftalık repo ihalesine ara verilen dönemler: bu günlerde politika faizi yerine
# o günün AOFM'si kullanılır. Varsayılanlar EVDS verisinden türetildi
# (ihale yoluyla fonlama sıfır veya sınırlı, AOFM politika faizinin belirgin
# üstünde). bitis None ise dönem hâlâ sürüyor. --duraklama-oner ile kontrol edilir.
DURAKLAMALAR = [
    (date(2025, 3, 21), date(2025, 6, 12), "Mart 2025 şoku: ihale askıda, sonra sınırlı ihale"),
    (date(2026, 3, 3),  date(2026, 8, 23), "Mart 2026: ihale sıfır, AOFM üst bantta"),
    (date(2026, 11, 27), None,             "Kasım 2026: ihale daraltıldı, AOFM üst banda yükseldi"),
]

EVDS_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/series={s}&startDate={a}&endDate={b}&type=json"


# ---------------------------------------------------------------------------
# 2) VERİ OKUMA
# ---------------------------------------------------------------------------
def _sayi(x: str) -> float:
    return float(x.replace(",", "."))


def politika_faizi_oku(yol: Path) -> list[tuple[date, float]]:
    with open(yol, encoding="utf-8") as f:
        r = csv.DictReader(f, delimiter=";")
        out = [(date.fromisoformat(s["gecerlilik_tarihi"]), _sayi(s["politika_faizi_yuzde"]) / 100) for s in r]
    return sorted(out)


def aofm_oku(yol: Path) -> dict[date, dict]:
    out = {}
    with open(yol, encoding="utf-8") as f:
        for s in csv.DictReader(f):
            out[date.fromisoformat(s["tarih"])] = {
                "aofm": float(s["aofm_yuzde"]) / 100,
                "ihale": float(s["ihale_fonlama"] or 0),
                "toplam": float(s["toplam_fonlama"] or 0),
            }
    return out


def kur_evds_oku(yol: Path) -> dict[date, float]:
    """EVDS döviz alış ve satış ortalaması (TCMB gösterge kuru, 15.30)."""
    out = {}
    with open(yol, encoding="utf-8") as f:
        for s in csv.DictReader(f):
            out[date.fromisoformat(s["tarih"])] = (float(s["alis"]) + float(s["satis"])) / 2
    return out


def kur_tradingview_oku(yol: Path) -> dict[date, float]:
    """TradingView 'Export chart data' CSV (time, open, high, low, close).
    Haftalık barlarda zaman pazartesi damgalıdır; kapanış o haftanın cumasına atanır."""
    out = {}
    with open(yol, encoding="utf-8") as f:
        for s in csv.DictReader(f):
            t = s["time"]
            d = datetime.utcfromtimestamp(int(t)).date() if t.isdigit() else date.fromisoformat(t[:10])
            cuma = d + timedelta(days=(4 - d.weekday()) % 7)
            out[cuma] = float(s["close"])
    return out


def evds_tazele(klasor: Path = VERI) -> None:
    """EVDS'den kur ve AOFM'yi yıllık parçalarla çeker (tek istekte ~1000 gözlem sınırı)."""
    def cek(seri, a, b):
        with urllib.request.urlopen(EVDS_URL.format(s=seri, a=a.strftime("%d-%m-%Y"), b=b.strftime("%d-%m-%Y")), timeout=60) as r:
            return json.loads(r.read())["items"]

    bas, son = date(2023, 8, 1), date.today()
    kur, aofm = {}, {}
    y = bas
    while y <= son:
        b = min(date(y.year, 12, 31), son)
        for i in cek("TP.DK.USD.A.YTL-TP.DK.USD.S.YTL", y, b):
            if i["TP_DK_USD_A_YTL"]:
                kur[datetime.strptime(i["Tarih"], "%d-%m-%Y").date()] = (i["TP_DK_USD_A_YTL"], i["TP_DK_USD_S_YTL"])
        for i in cek("TP.APIFON4-TP.APIFON1.IHA-TP.APIFON1.TOP", y, b):
            if i["TP_APIFON4"]:
                aofm[datetime.strptime(i["Tarih"], "%d-%m-%Y").date()] = (i["TP_APIFON4"], i["TP_APIFON1_IHA"], i["TP_APIFON1_TOP"])
        y = date(y.year + 1, 1, 1)
    with open(klasor / "evds_usdtl_gunluk.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["tarih", "alis", "satis"])
        for d in sorted(kur): w.writerow([d, *kur[d]])
    with open(klasor / "evds_aofm_gunluk.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["tarih", "aofm_yuzde", "ihale_fonlama", "toplam_fonlama"])
        for d in sorted(aofm): w.writerow([d, *aofm[d]])


# ---------------------------------------------------------------------------
# 3) FAİZ VE KUR YARDIMCILARI
# ---------------------------------------------------------------------------
def yillik_efektif(r: float) -> float:
    """Görsel notundaki dönüşüm: haftalık basit faizin yıllık bileşik karşılığı.
    Yalnız GÖSTERİM içindir; birikim hesabında kullanılmaz."""
    return (1 + r * 7 / 365) ** (365 / 7) - 1


def net_carpan(r: float, gun: int, stopaj: float) -> float:
    return 1 + r * gun / 365 * (1 - stopaj)


@dataclass
class FaizKaynagi:
    politika: list[tuple[date, float]]
    aofm: dict[date, dict]
    duraklamalar: list
    eksikler: list = field(default_factory=list)

    def politika_orani(self, g: date) -> float:
        oran = None
        for d, r in self.politika:
            if d <= g:
                oran = r
        if oran is None:
            raise ValueError(f"{g} için politika faizi yok")
        return oran

    def duraklamada_mi(self, g: date) -> bool:
        return any(b <= g and (s is None or g <= s) for b, s, _ in self.duraklamalar)

    def aofm_orani(self, g: date) -> float:
        # Hafta sonu ve tatilde son iş gününün AOFM'si geçerlidir.
        for i in range(10):
            k = g - timedelta(days=i)
            if k in self.aofm:
                return self.aofm[k]["aofm"]
        raise ValueError(f"{g} için AOFM yok")

    def oran(self, g: date) -> tuple[float, str]:
        if self.duraklamada_mi(g):
            return self.aofm_orani(g), "AOFM"
        return self.politika_orani(g), "politika"


def donem_carpani(gun_orani, bas: date, bit: date, stopaj) -> float:
    """[bas, bit) aralığını faizin ve stopajın sabit kaldığı alt dönemlere böler,
    her alt dönemde 1 + r*d/365*(1-stopaj) çarpanını uygular ve çarpar."""
    if bit <= bas:
        return 1.0
    carpan, g = 1.0, bas
    r0, s0, gun = gun_orani(bas), stopaj_orani(bas, stopaj), 0
    while g < bit:
        r, s = gun_orani(g), stopaj_orani(g, stopaj)
        if (r, s) != (r0, s0):
            carpan *= net_carpan(r0, gun, s0)
            r0, s0, gun = r, s, 0
        gun += 1
        g += timedelta(days=1)
    return carpan * net_carpan(r0, gun, s0)


def haftalik_kapanislar(kur: dict[date, float], bas: date, bit: date) -> list[tuple[date, float]]:
    """Her takvim haftasının (pazartesi-cuma) son iş günü kuru. Hafta, kapanış günüyle etiketlenir."""
    haftalar = {}
    for d in sorted(kur):
        if bas < d <= bit:
            haftalar[d - timedelta(days=d.weekday())] = (d, kur[d])
    return [haftalar[k] for k in sorted(haftalar)]


# ---------------------------------------------------------------------------
# 4) HESAP
# ---------------------------------------------------------------------------
def tarihsel_seri(fk: FaizKaynagi, kur: dict[date, float], bugun: date, stopaj):
    seri = [(BASLANGIC, 1.0, BASLANGIC_KUR, 0.0)]
    B, onceki = 1.0, BASLANGIC
    for d, fx in haftalik_kapanislar(kur, BASLANGIC, bugun):
        B *= donem_carpani(lambda g: fk.oran(g)[0], onceki, d, stopaj)
        seri.append((d, B, fx, B * BASLANGIC_KUR / fx - 1))
        onceki = d
    return seri  # (tarih, B_t, FX_t, R_t)


def projeksiyon_faiz_fonksiyonu(yol):
    def f(g: date) -> float:
        oran = yol[0][1]
        for d, r, _ in yol[1:]:
            if d <= g:
                oran = r
        return oran
    return f


def projeksiyon_seri(son_tarih, son_B, son_fx, secim: date, g_tempo: float, faiz_yolu, stopaj):
    """Bugünden seçime haftalık adım; son kısmi dönem gün sayısıyla.
    Kur yolu FX_t = FX_bugün * (1+g)^(gün/365): SENARYO VARSAYIMI, çıktıya yazılmaz."""
    f = projeksiyon_faiz_fonksiyonu(faiz_yolu)
    seri, B, d = [], son_B, son_tarih
    while d < secim:
        n = min(d + timedelta(days=7), secim)
        B *= donem_carpani(f, d, n, stopaj)
        fx = son_fx * (1 + g_tempo) ** ((n - son_tarih).days / 365)
        seri.append((n, B, fx, B * BASLANGIC_KUR / fx - 1))
        d = n
    return seri


def gecmis_52_hafta_tempo(seri) -> tuple[float, date, date]:
    son_d, _, son_fx, _ = seri[-1]
    hedef = son_d - timedelta(weeks=52)
    eski = min(seri, key=lambda s: abs((s[0] - hedef).days))
    gun = (son_d - eski[0]).days
    return (son_fx / eski[2]) ** (365 / gun) - 1, eski[0], son_d


def senaryo_calistir(ad, tarihsel, secimler, g_tempo, faiz_yolu, stopaj, C):
    son_d, son_B, son_fx, R_bugun = tarihsel[-1]
    sonuc = {"ad": ad, "kur_temposu": g_tempo, "secimler": {}}
    for s_ad, s_tarih in secimler.items():
        proj = projeksiyon_seri(son_d, son_B, son_fx, s_tarih, g_tempo, faiz_yolu, stopaj)
        R_secim = proj[-1][3]
        tum = tarihsel + proj
        K = [(d, (1 + R_secim) / (1 + R) - 1, R) for d, _, _, R in tum]
        kesisim = next((d for d, k, R in K if R >= k), None)
        K_bugun = (1 + R_secim) / (1 + R_bugun) - 1
        G = C * K_bugun
        sonuc["secimler"][s_ad] = {
            "secim_tarihi": s_tarih.isoformat(),
            "R_secim": R_secim,
            "K_bugun": K_bugun,
            "K_secim_gunu": K[-1][1],
            "kesisim": kesisim.isoformat() if kesisim else None,
            "G_mlr_usd": G,
            "olcu1_G_bolu_C": G / C,
            "olcu2_G_bolu_C_arti_G": G / (C + G),
            "seri": [{"tarih": d.isoformat(), "R": R, "K": k, "projeksiyon": d > son_d} for d, k, R in K],
        }
    return sonuc


def duraklama_oner(fk: FaizKaynagi, esik=0.005, en_az_gun=5):
    """AOFM politika faizinin 'esik' üstünde ve ihale payı yarının altında olan,
    en az 'en_az_gun' iş günü süren dönemleri önerir. Varsayılan tablo bununla kontrol edilir."""
    donemler, aday = [], []
    for d in sorted(fk.aofm):
        if d < BASLANGIC:
            continue
        v = fk.aofm[d]
        pay = v["ihale"] / v["toplam"] if v["toplam"] else 1
        if v["aofm"] - fk.politika_orani(d) > esik and pay < 0.5:
            aday.append(d)
        else:
            if len(aday) >= en_az_gun:
                donemler.append((aday[0], aday[-1]))
            aday = []
    if len(aday) >= en_az_gun:
        donemler.append((aday[0], None))
    return donemler


# ---------------------------------------------------------------------------
# 5) ÇIKTI
# ---------------------------------------------------------------------------
def yuzde(x, n=1):
    return "%" + f"{x * 100:.{n}f}".replace(".", ",") if x is not None else "yok"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--evds", action="store_true", help="veriyi EVDS'den tazele")
    ap.add_argument("--tv-csv", help="TradingView FX_IDC:USDTRY haftalık dışa aktarım CSV")
    ap.add_argument("--bugun", help="güncel veri kesiti YYYY-AA-GG")
    ap.add_argument("--gorsel-kesit", help="görselin veri kesiti YYYY-AA-GG (varsayım)")
    ap.add_argument("--stopaj", type=float, default=STOPAJ, help="bütün dönem için tek oran")
    ap.add_argument("--carry", type=float, default=CARRY_CUZDANI_MLR_USD, help="carry cüzdanı, milyar USD")
    ap.add_argument("--json", help="site grafiği için seri dosyası")
    ap.add_argument("--site-json", help="site grafiği için kısa seri dosyası (data/carry.json)")
    ap.add_argument("--duraklama-oner", action="store_true")
    a = ap.parse_args()

    if a.evds:
        evds_tazele()
    bugun = date.fromisoformat(a.bugun) if a.bugun else BUGUN_VARSAYILAN
    fk = FaizKaynagi(politika_faizi_oku(VERI / "tcmb_politika_faizi.csv"),
                     aofm_oku(VERI / "evds_aofm_gunluk.csv"), DURAKLAMALAR)
    if a.tv_csv:
        kur, kur_kaynak = kur_tradingview_oku(Path(a.tv_csv)), "TradingView FX_IDC:USDTRY haftalık kapanış"
    else:
        kur = kur_evds_oku(VERI / "evds_usdtl_gunluk.csv")
        kur_kaynak = ("EVDS TP.DK.USD.A.YTL ve TP.DK.USD.S.YTL ortalaması, haftanın son iş günü "
                      "(TCMB gösterge kuru, 15.30). TradingView FX_IDC:USDTRY bu ortamdan erişilemedi; "
                      "fark küçüktür ama sıfır değildir. --tv-csv ile asıl seri verilebilir.")

    print("=" * 78)
    print("MacroLenz Research | Carry getirisi hesabı")
    print("=" * 78)
    print(f"Başlangıç (t=0): {BASLANGIC}, başlangıç kuru {BASLANGIC_KUR} (görsel notu)")
    print(f"Kur kaynağı: {kur_kaynak}")
    print("Faiz kaynağı: TCMB 1 Hafta Repo tablosu (politika faizi, geçerlilik tarihleri); "
          "ara dönemlerde EVDS TP.APIFON4 (AOFM)")
    print(f"Stopaj: {yuzde(a.stopaj, 2)}  | Veri kesiti (bugün): {bugun}")
    son_aofm = max(d for d in fk.aofm if d <= bugun)
    print(f"Son AOFM gözlemi: {son_aofm} {yuzde(fk.aofm[son_aofm]['aofm'], 2)} | "
          f"Politika faizi {yuzde(fk.politika_orani(bugun), 2)}")
    print("\nRepo ihalesine ara dönemleri (AOFM kullanılan):")
    for b, s, n in DURAKLAMALAR:
        print(f"  {b} - {s or 'sürüyor'}: {n}")
    oneri = duraklama_oner(fk)
    print("  EVDS'den otomatik öneri (kontrol):", ", ".join(f"{b}-{s or 'sürüyor'}" for b, s in oneri))
    if a.duraklama_oner:
        return

    print("\nYıllık efektif oran gösterimi (1 + r*7/365)^(365/7) - 1 (birikimde kullanılmaz):")
    for r in (0.39, 0.36, 0.28, 0.24):
        print(f"  r = {yuzde(r)}  ->  yıllık efektif {yuzde(yillik_efektif(r), 2)}")

    gorsel_kesit = date.fromisoformat(a.gorsel_kesit) if a.gorsel_kesit else GORSEL_KESIT
    t_gorsel = tarihsel_seri(fk, kur, gorsel_kesit, a.stopaj)
    tarihsel = tarihsel_seri(fk, kur, bugun, a.stopaj)
    for ad, t in (("Görsel kesiti", t_gorsel), ("Güncel kesit", tarihsel)):
        d, B, _, R = t[-1]
        print(f"\n{ad}: son hafta {d}, net TL çarpanı B_t = {B:.4f}, birikmiş USD getirisi R_t = {yuzde(R)}")

    print("\nProjeksiyon faiz yolu (SENARYO VARSAYIMI, tahmin değildir):")
    for d, r, et in PROJEKSIYON_FAIZ:
        print(f"  {d or 'kesit'}: {yuzde(r)}  {et}")
    print("  Not: %39 görselden gelir; güncel kesitte de AOFM %39 (EVDS), ama ileriye taşınması varsayımdır.")

    senaryolar = senaryolari_hesapla(t_gorsel, tarihsel, gorsel_kesit, a)

    dogrulama = {"Kasım 2027 (erken seçim)": (1.08, 0.13), "Nisan 2028 (normal takvim)": (1.14, 0.16)}
    for s, t in zip(senaryolar, (t_gorsel, tarihsel, tarihsel)):
        R_bugun = t[-1][3]
        print("\n" + "-" * 78)
        print(f"Senaryo {s['ad']}")
        print("-" * 78)
        print(f"{'Ölçü':44s}{'Kasım 2027':>16s}{'Nisan 2028':>16s}")
        satir = lambda ad, f: print(f"{ad:44s}" + "".join(f"{f(v):>16s}" for v in s["secimler"].values()))
        satir("Seçim tarihi (varsayım)", lambda v: v["secim_tarihi"])
        satir("R_seçim (birikmiş USD getirisi)", lambda v: yuzde(v["R_secim"]))
        satir("K_bugün (seçime kalan getiri)", lambda v: yuzde(v["K_bugun"]))
        satir("K seçim günü (sıfır olmalı)", lambda v: yuzde(v["K_secim_gunu"], 3))
        satir("İlk R_t >= K_t haftası", lambda v: v["kesisim"] or "yok")
        satir(f"G = C x K_bugün (C = {a.carry} mlr USD)", lambda v: f"{v['G_mlr_usd']:.2f} mlr $".replace(".", ","))
        satir("Ölçü 1: G / C (kotasyonda silen şok)", lambda v: yuzde(v["olcu1_G_bolu_C"]))
        satir("Ölçü 2: G / (C + G) (cüzdan payı)", lambda v: yuzde(v["olcu2_G_bolu_C_arti_G"]))
        if s["ad"].startswith("A"):
            print("\nGörselle karşılaştırma (zorlanmadı):")
            print(f"  Bugün R_t: hesap {yuzde(R_bugun)} | görsel ~%85")
            for k, v in s["secimler"].items():
                r_g, k_g = dogrulama[k]
                print(f"  {k}: R_seçim {yuzde(v['R_secim'])} | görsel ~{yuzde(r_g, 0)};  "
                      f"K_bugün {yuzde(v['K_bugun'])} | görsel ~{yuzde(k_g, 0)}")
            print("  Kesişim: görsel ~Ağustos 2025")
            print("  'Silmeye yeten kur sıçraması' görsel ~%14 / ~%11: Ölçü 2 ile karşılaştırın (Nisan / Kasım).")

    print("\nCarry cüzdanı kaynağı: " + CARRY_KAYNAK)
    print("Varsayım: kaldıraçsız, cüzdanın tamamı aynı getiriye tabi. Kaldıraçlı (swap, forward) "
          "pozisyonlarda G ve silen şok, pozisyonun nominal büyüklüğü, teminat (marjin) oranı ve "
          "fonlama maliyeti verilmeden hesaplanamaz.")
    print("Not: Kur temposu ve faiz yolu senaryo varsayımıdır; MacroLenz kur veya faiz için seviye, "
          "hedef ya da tahmin vermez.")

    if a.site_json:
        site_json_yaz(a.site_json, senaryolar, [t_gorsel[-1][0], tarihsel[-1][0], tarihsel[-1][0]], a, karsilastir(fk, kur, bugun))
    if a.json:
        cikti = {
            "uretim": datetime.now().isoformat(timespec="seconds"),
            "parametreler": {"baslangic": BASLANGIC.isoformat(), "baslangic_kur": BASLANGIC_KUR,
                             "stopaj": a.stopaj, "gorsel_kesit": t_gorsel[-1][0].isoformat(),
                             "guncel_kesit": tarihsel[-1][0].isoformat(), "carry_mlr_usd": a.carry,
                             "kur_kaynak": kur_kaynak, "carry_kaynak": CARRY_KAYNAK,
                             "faiz_yolu": [[(d.isoformat() if d else "kesit"), r, et] for d, r, et in PROJEKSIYON_FAIZ]},
            "senaryolar": senaryolar,
        }
        Path(a.json).write_text(json.dumps(cikti, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"\nJSON yazıldı: {a.json}")


def guncelle(cikti: Path, politika_ek=()) -> str:
    """build_site_data.py'den çağrılır (2026-12-23): EVDS'den geçici klasöre tazeler, son tam haftayı güncel kesit alır.
    politika_ek: [(yürürlük tarihi, yüzde)] siteden gelen kararlar; CSV'deki son karardan yeniler eklenir.
    Hata olursa dosya yazılmaz, önceki korunur."""
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        evds_tazele(Path(d))
        aofm = aofm_oku(Path(d) / "evds_aofm_gunluk.csv")
        kur = kur_evds_oku(Path(d) / "evds_usdtl_gunluk.csv")
    if not kur or not aofm:
        raise RuntimeError("EVDS kur veya AOFM boş")
    politika = politika_faizi_oku(VERI / "tcmb_politika_faizi.csv")
    son = politika[-1][0]
    politika += sorted((date.fromisoformat(t), v / 100) for t, v in politika_ek if date.fromisoformat(t) > son)
    # Son tam hafta: verisi gelmiş son cuma (EVDS kuru bir gün önceden yayımlar, bugünden sonrası alınmaz)
    son_veri = min(max(kur), max(aofm), date.today())
    bugun = son_veri - timedelta(days=(son_veri.weekday() - 4) % 7)
    eski = json.loads(cikti.read_text(encoding="utf-8")) if cikti.exists() else None
    if eski and bugun.isoformat() < eski["senaryolar"][1]["kesit"]:
        raise RuntimeError("yeni kesit öncekinden eski")
    fk = FaizKaynagi(politika, aofm, DURAKLAMALAR)
    t_gorsel = tarihsel_seri(fk, kur, GORSEL_KESIT, STOPAJ)
    tarihsel = tarihsel_seri(fk, kur, bugun, STOPAJ)
    a = argparse.Namespace(stopaj=STOPAJ, carry=CARRY_CUZDANI_MLR_USD)
    site_json_yaz(cikti, senaryolari_hesapla(t_gorsel, tarihsel, GORSEL_KESIT, a),
                  [t_gorsel[-1][0], tarihsel[-1][0], tarihsel[-1][0]], a, karsilastir(fk, kur, bugun))
    return tarihsel[-1][0].isoformat()


def karsilastir(fk, kur, bugun):
    """Kart notu: aynı faiz yolunun vergi öncesi ve mevduat stopajıyla birikmiş USD getirisi (güncel kesit)."""
    return {ad: round(tarihsel_seri(fk, kur, bugun, s)[-1][3], 5) for ad, s in (("vergi_oncesi", 0.0), ("mevduat_stopaji", STOPAJ_MEVDUAT))}


def senaryolari_hesapla(t_gorsel, tarihsel, gorsel_kesit, a):
    g52, g52_bas, g52_son = gecmis_52_hafta_tempo(tarihsel)
    return [
        senaryo_calistir(f"A: görsel kesiti {gorsel_kesit}, %19,5 kur temposu", t_gorsel, SECIMLER,
                         GORSEL_KUR_TEMPOSU, PROJEKSIYON_FAIZ, a.stopaj, a.carry),
        senaryo_calistir(f"B: güncel kesit {tarihsel[-1][0]}, %19,5 kur temposu", tarihsel, SECIMLER,
                         GORSEL_KUR_TEMPOSU, PROJEKSIYON_FAIZ, a.stopaj, a.carry),
        senaryo_calistir(f"C: güncel kesit {tarihsel[-1][0]}, son 52 hafta temposu {yuzde(g52)} ({g52_bas} - {g52_son})",
                         tarihsel, SECIMLER, g52, PROJEKSIYON_FAIZ, a.stopaj, a.carry),
    ]


def site_json_yaz(yol, senaryolar, kesitler, a, karsilastirma=None):
    """Site kartı için kısa biçim. Kur seviyesi YAZILMAZ; yalnız yüzde getiriler."""
    out = {"uretim": date.today().isoformat(), "carry_mlr_usd": a.carry, "stopaj": a.stopaj, "karsilastirma": karsilastirma,
           "baslangic": BASLANGIC.isoformat(), "secimler": {k: v.isoformat() for k, v in SECIMLER.items()},
           "faiz_yolu": [[(d.isoformat() if d else "kesit"), r, et] for d, r, et in PROJEKSIYON_FAIZ],
           "senaryolar": []}
    for s, kesit in zip(senaryolar, kesitler):
        sec = list(s["secimler"].values())
        Rm, Kler = {}, []
        for v in sec:
            for x in v["seri"]:
                Rm.setdefault(x["tarih"], x["R"])
            Kler.append({x["tarih"]: x["K"] for x in v["seri"]})
        tarihler = sorted(Rm)
        out["senaryolar"].append({
            "ad": s["ad"], "kesit": kesit.isoformat(), "kur_temposu": round(s["kur_temposu"], 4),
            "tarih": tarihler,
            "R": [round(Rm[t], 5) for t in tarihler],
            # K her tarihte birleşik R serisinden yeniden hesaplanır (seçim günü sonrası boş)
            "K": {k: [round((1 + v["R_secim"]) / (1 + Rm[t]) - 1, 5) if t <= v["secim_tarihi"] else None
                      for t in tarihler]
                  for k, v in s["secimler"].items()},
            "ozet": {k: {kk: v[kk] for kk in ("secim_tarihi", "R_secim", "K_bugun", "kesisim", "G_mlr_usd",
                                              "olcu1_G_bolu_C", "olcu2_G_bolu_C_arti_G")}
                     for k, v in s["secimler"].items()},
        })
    Path(yol).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Site JSON yazıldı: {yol}")


if __name__ == "__main__":
    main()
