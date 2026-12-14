#!/usr/bin/env python3
"""Altı yeni grafik için ham veri çekimi (önizleme aşaması, 2026-12-14).

EVDS grupları ve bilinen seriler + TEFAS para piyasası fonları. Çıktı: data/ornek/alti_grafik_ham.json
(keşif ve önizleme amaçlı; grafikler onaylanınca kalıcı akışa build_site_data.py içinde bağlanır, bu dosya silinir).

Kullanım: python3 scripts/alti_grafik_veri.py
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402
from evds_ara import getir, liste  # noqa: E402

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "data" / "ornek" / "alti_grafik_ham.json"

# Grup kodu -> başlangıç yılı. Gruptaki tüm serilerin adı, frekansı ve verisi alınır.
GRUPLAR = {
    # Grafik 2: sanayi üretimi ve kişi başı gelir
    "bie_tsanaytkvm2021": 2005, "bie_uretmkb": 1998, "bie_urhkisi": 1998, "bie_imfgdpusdpc": 1998,
    # Grafik 4: sefalet endeksi bileşenleri ve REDK
    "bie_gsyhhrczinc": 1998, "bie_gsyhendex": 1998, "bie_tisguc": 2005, "bie_yisgucu2": 2005,
    "bie_rssivily": 2000, "bie_sivilis2": 2000, "bie_ysivils2": 2000, "bie_rktufey": 1994, "bie_refkure": 1994,
    "bie_tukfiy2003": 2000, "bie_tukfiy2025": 2025, "bie_imfcpind": 2000,
    # Grafik 5: ikiz açık
    "bie_gsyhhrccar": 1998, "bie_odana6": 1999, "bie_kbmgel": 2005, "bie_kbmgid": 2005, "bie_kbgen": 1999,
    "bie_kbkons": 1999, "bie_kbkony": 1999,
}
# Çok ülkeli gruplar: yalnız adı bu kelimeleri içeren seriler
FILTRELI = {"bie_bispolfaiz": (1999, ("türkiye", "turkey")), "bie_imfgdpusdpc": (1998, ("türkiye", "turkey")),
            "bie_imfcpind": (2000, ("türkiye", "turkey"))}

TEFAS = "https://www.tefas.gov.tr/api/DB/BindHistoryInfo"
FONLAR = ["TI1", "TZL", "GTL", "YLB", "FI5"]


def grup_cek(kod, yil, filtre=None):
    seriler = liste(getir(f"serieList/type=json&code={urllib.parse.quote(kod)}"))
    if filtre:
        seriler = [s for s in seriler if any(f in str(s.get("SERIE_NAME", "")).lower() for f in filtre)]
    sk = [s.get("SERIE_CODE") for s in seriler if s.get("SERIE_CODE")]
    veri = {}
    for i in range(0, len(sk), 10):
        d = b.evds_cek(sk[i:i + 10], date(yil, 1, 1))
        if d:
            for k, v in d.items():
                veri[k] = [[t.isoformat(), x] for t, x in v]
    print(kod, len(seriler), "seri,", sum(1 for x in veri.values() if x), "veri dolu")
    return [{"kod": s.get("SERIE_CODE"), "ad": s.get("SERIE_NAME"), "frekans": s.get("FREQUENCY_STR"),
             "birim": s.get("UNIT_STR") or s.get("DEFAULT_AGG_METHOD_STR"), "veri": veri.get(s.get("SERIE_CODE"), [])}
            for s in seriler]


def tefas_istek(form):
    veri = urllib.parse.urlencode(form).encode()
    req = urllib.request.Request(TEFAS, data=veri, headers={
        "User-Agent": "Mozilla/5.0", "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Origin": "https://www.tefas.gov.tr", "Referer": "https://www.tefas.gov.tr/TarihselVeriler.aspx"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8-sig")).get("data", [])


def tefas_form(kod, bas, bit):
    return {"fontip": "YAT", "sfontur": "", "fonkod": kod, "fongrup": "", "bastarih": bas.strftime("%d.%m.%Y"),
            "bittarih": bit.strftime("%d.%m.%Y"), "fonturkod": "", "fonunvantip": ""}


def tefas():
    sonuc = {"robots": None, "fon_listesi": [], "fonlar": {}}
    try:
        with urllib.request.urlopen(urllib.request.Request("https://www.tefas.gov.tr/robots.txt",
                                                           headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
            sonuc["robots"] = r.read().decode("utf-8", "replace")[:3000]
    except Exception as e:  # noqa: BLE001
        sonuc["robots"] = f"alınamadı: {e}"
    # Fon kodlarını doğrulamak için tek günlük tüm fon listesi (para piyasası fonları)
    try:
        g = date(2026, 12, 1)
        tum = tefas_istek(tefas_form("", g, g + timedelta(days=3)))
        sonuc["fon_listesi"] = sorted({(x.get("FONKODU"), x.get("FONUNVAN")) for x in tum
                                       if "PARA P" in str(x.get("FONUNVAN", "")).upper()})
        print("TEFAS para piyasası fonu sayısı", len(sonuc["fon_listesi"]))
    except Exception as e:  # noqa: BLE001
        print("TEFAS fon listesi alınamadı:", e)
    for kod in FONLAR:
        satir = {}
        bas = date(2021, 12, 1)
        while bas <= date.today():
            bit = min(bas + timedelta(days=60), date.today())
            try:
                for x in tefas_istek(tefas_form(kod, bas, bit)):
                    t = datetime.utcfromtimestamp(int(x["TARIH"]) / 1000).date().isoformat()
                    satir[t] = [float(x["FIYAT"]), x.get("FONUNVAN")]
            except Exception as e:  # noqa: BLE001
                print("TEFAS", kod, bas, "alınamadı:", e)
            bas = bit + timedelta(days=1)
            time.sleep(0.5)
        sonuc["fonlar"][kod] = sorted([t, v[0], v[1]] for t, v in satir.items())
        print("TEFAS", kod, len(satir), "gün")
    return sonuc


def main():
    out = {"uretim": date.today().isoformat(), "gruplar": {}, "seriler": {}, "tefas": None}
    for kod, yil in GRUPLAR.items():
        if kod in FILTRELI:
            continue
        out["gruplar"][kod] = grup_cek(kod, yil)
    for kod, (yil, f) in FILTRELI.items():
        out["gruplar"][kod] = grup_cek(kod, yil, f)
    # Günlük USD/TL alış (PPF hesabı) ve aylık ortalama kur (ikiz açık için cari dengeyi TL'ye çevirme)
    usd = b.evds_parcali("TP.DK.USD.A.YTL", date(2021, 12, 1))
    out["seriler"]["TP.DK.USD.A.YTL"] = [[t.isoformat(), v] for t, v in (usd or [])]
    d = b.evds_cek(["TP.DK.USD.A.YTL"], date(1999, 1, 1), frekans=5, toplama="avg")
    out["seriler"]["TP.DK.USD.A.YTL_aylik_ort"] = [[t.isoformat(), v] for t, v in (d or {}).get("TP.DK.USD.A.YTL", [])]
    out["tefas"] = tefas()
    CIKTI.parent.mkdir(parents=True, exist_ok=True)
    CIKTI.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print("yazıldı", CIKTI, CIKTI.stat().st_size, "bayt")


if __name__ == "__main__":
    main()
