"""Banka para piyasası fonları (PPF) sepetinin USD bazında getirisi.

Girdi:
  scripts/ppf/veri/fon_fiyatlari.csv   TEFAS günlük fon fiyatları (tarih, fon kodları)
  scripts/ppf/veri/evds_usdtl_gunluk.csv  TCMB gösterge USD/TL (alış ve satış ortalaması), EVDS
Çıktı:
  data/ppf.json

Hesap (MacroLenz): fonun USD getirisi = (F1 / K1) / (F0 / K0) - 1. F fon fiyatı, K aynı günün
TCMB gösterge kuru (gösterge kuru olmayan günde bir önceki iş günü). 52 hafta = son fiyat
gününden 364 gün öncesine en yakın önceki fiyat günü. Sepet eşit ağırlıklıdır.
Stopaj, giriş ve çıkış kur makası dikkate alınmaz. Geçmiş getiridir; tahmin değildir.

Kullanım:
  python3 scripts/ppf/ppf_fon.py            # CSV'lerden üretir
  python3 scripts/ppf/ppf_fon.py --evds     # önce USD/TL'yi EVDS'den tazeler
  python3 scripts/ppf/ppf_fon.py --tefas    # önce fon fiyatlarını TEFAS'tan tazeler
"""
from __future__ import annotations

import argparse
import bisect
import csv
import json
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parents[2]
VERI = Path(__file__).resolve().parent / "veri"
CIKTI = KOK / "data" / "ppf.json"

FONLAR = [  # (kod, kısa ad, banka)
    ("TI1", "İş Portföy PPF", "İşbankası"),
    ("TZL", "Ziraat Portföy PPF", "Ziraat"),
    ("GTL", "Garanti Portföy PPF", "Garanti"),
    ("YLB", "Yapı Kredi Portföy PPF", "Yapı Kredi"),
    ("TKM", "TEB Portföy PPF", "TEB"),
]
EVDS_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/series={s}&startDate={a}&endDate={b}&type=json"
TEFAS_URL = "https://www.tefas.gov.tr/api/funds/fonFiyatBilgiGetir"


def evds_kur_cek(bas: date) -> dict[date, float]:
    """TCMB gösterge USD/TL, alış ve satış ortalaması (EVDS, yıllık parçalar)."""
    kur = {}
    y = bas
    while y <= date.today():
        b = min(date(y.year, 12, 31), date.today())
        url = EVDS_URL.format(s="TP.DK.USD.A.YTL-TP.DK.USD.S.YTL", a=y.strftime("%d-%m-%Y"), b=b.strftime("%d-%m-%Y"))
        with urllib.request.urlopen(url, timeout=60) as r:
            for i in json.loads(r.read())["items"]:
                if i.get("TP_DK_USD_A_YTL"):
                    kur[datetime.strptime(i["Tarih"], "%d-%m-%Y").date()] = (float(i["TP_DK_USD_A_YTL"]) + float(i["TP_DK_USD_S_YTL"])) / 2
        y = date(y.year + 1, 1, 1)
    return kur


def evds_tazele(bas: date) -> None:
    kur = {}
    y = bas
    while y <= date.today():
        b = min(date(y.year, 12, 31), date.today())
        url = EVDS_URL.format(s="TP.DK.USD.A.YTL-TP.DK.USD.S.YTL", a=y.strftime("%d-%m-%Y"), b=b.strftime("%d-%m-%Y"))
        with urllib.request.urlopen(url, timeout=60) as r:
            for i in json.loads(r.read())["items"]:
                if i.get("TP_DK_USD_A_YTL"):
                    kur[datetime.strptime(i["Tarih"], "%d-%m-%Y").date()] = (i["TP_DK_USD_A_YTL"], i["TP_DK_USD_S_YTL"])
        y = date(y.year + 1, 1, 1)
    with open(VERI / "evds_usdtl_gunluk.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["tarih", "alis", "satis"])
        for d in sorted(kur): w.writerow([d, *kur[d]])


def tefas_cek() -> dict[date, dict[str, float]]:
    """TEFAS'ın kendi fiyat uç noktası (son 60 ay). Bir fon gelmezse hata verir (eksik sepet yayımlanmaz)."""
    out: dict[date, dict[str, float]] = {}
    for kod, _, _ in FONLAR:
        istek = urllib.request.Request(TEFAS_URL, data=json.dumps({"fonKodu": kod, "dil": "TR", "periyod": 60}).encode(),
                                       headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(istek, timeout=60) as r:
            liste = json.loads(r.read()).get("resultList") or []
        if not liste: raise RuntimeError(f"TEFAS {kod} boş döndü")
        for s in liste:
            out.setdefault(date.fromisoformat(s["tarih"][:10]), {})[kod] = float(s["fiyat"])
    return out


def tefas_tazele() -> None:
    """TEFAS'tan çekilen fiyatlar mevcut CSV ile birleştirilir."""
    mevcut = fon_oku()
    for d, v in tefas_cek().items(): mevcut.setdefault(d, {}).update(v)
    with open(VERI / "fon_fiyatlari.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["tarih"] + [k for k, _, _ in FONLAR])
        for d in sorted(mevcut): w.writerow([d] + [mevcut[d].get(k, "") for k, _, _ in FONLAR])


def fon_oku() -> dict[date, dict[str, float]]:
    out = {}
    with open(VERI / "fon_fiyatlari.csv", encoding="utf-8") as f:
        for s in csv.DictReader(f):
            out[date.fromisoformat(s["tarih"])] = {k: float(v) for k, v in s.items() if k != "tarih" and v}
    return out


def kur_oku() -> tuple[list[date], list[float]]:
    with open(VERI / "evds_usdtl_gunluk.csv", encoding="utf-8") as f:
        sat = sorted((date.fromisoformat(s["tarih"]), (float(s["alis"]) + float(s["satis"])) / 2) for s in csv.DictReader(f))
    return [d for d, _ in sat], [k for _, k in sat]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--evds", action="store_true")
    ap.add_argument("--tefas", action="store_true")
    a = ap.parse_args()
    if a.tefas:
        tefas_tazele()
    fon = fon_oku()
    if a.evds or not (VERI / "evds_usdtl_gunluk.csv").exists():
        evds_tazele(min(fon) - timedelta(days=10))
    kd, kv = kur_oku()
    out = hesapla(fon, dict(zip(kd, kv)))
    CIKTI.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{out['son_tarih']}: sepet USD 52h %{out['sepet']['usd_52h']}, TL 52h %{out['sepet']['tl_52h']}, USD/TL %{out['usdtl_52h_degisim']}; {len(out['sepet']['seri'])} haftalık nokta")
    for f in out["fonlar"]: print(f"  {f['kod']} TL %{f['tl_52h']} USD %{f['usd_52h']}")


def hesapla(fon: dict[date, dict[str, float]], kur_sozluk: dict[date, float]) -> dict:
    kd = sorted(kur_sozluk); kv = [kur_sozluk[d] for d in kd]

    def kur(d: date) -> float:
        i = bisect.bisect_right(kd, d) - 1
        if i < 0: raise ValueError(f"{d} için kur yok")
        return kv[i]

    gunler = sorted(fon)

    def onceki_gun(d: date) -> date:
        i = bisect.bisect_right(gunler, d) - 1
        return gunler[max(i, 0)]

    def getiri(kod: str, d1: date, d0: date):
        f1, f0 = fon[d1].get(kod), fon[d0].get(kod)
        if not f1 or not f0: return None, None
        tl = f1 / f0 - 1
        usd = (f1 / kur(d1)) / (f0 / kur(d0)) - 1
        return tl * 100, usd * 100

    son = gunler[-1]
    bas = onceki_gun(son - timedelta(days=364))
    fonlar = []
    for kod, ad, banka in FONLAR:
        tl, usd = getiri(kod, son, bas)
        fonlar.append({"kod": kod, "ad": ad, "banka": banka, "tl_52h": round(tl, 2), "usd_52h": round(usd, 2), "fiyat": fon[son][kod]})

    # Haftalık (cuma veya haftanın son fiyat günü) kayan 52 haftalık sepet getirisi
    haftalik = {}
    for d in gunler:
        haftalik[d.isocalendar()[:2]] = d
    seri = []
    for d in sorted(haftalik.values()):
        d0 = d - timedelta(days=364)
        if d0 < gunler[0]: continue
        d0 = onceki_gun(d0)
        g = [getiri(k, d, d0) for k, _, _ in FONLAR]
        g = [x for x in g if x[0] is not None]
        if len(g) < len(FONLAR): continue
        seri.append({"t": d.isoformat(), "tl": round(sum(x[0] for x in g) / len(g), 2), "usd": round(sum(x[1] for x in g) / len(g), 2)})
    if seri[-1]["t"] != son.isoformat():
        seri.append({"t": son.isoformat(), "tl": round(sum(f["tl_52h"] for f in fonlar) / len(fonlar), 2), "usd": round(sum(f["usd_52h"] for f in fonlar) / len(fonlar), 2)})

    out = {
        "olusturma_zamani": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "son_tarih": son.isoformat(), "baslangic_52h": bas.isoformat(),
        "kur_son": round(kur(son), 4), "kur_baslangic": round(kur(bas), 4),
        "usdtl_52h_degisim": round((kur(son) / kur(bas) - 1) * 100, 2),
        "fonlar": fonlar,
        "sepet": {"tl_52h": round(sum(f["tl_52h"] for f in fonlar) / len(fonlar), 2),
                  "usd_52h": round(sum(f["usd_52h"] for f in fonlar) / len(fonlar), 2), "seri": seri},
        "kaynak": "TEFAS fon fiyatları; TCMB EVDS gösterge USD/TL (TP.DK.USD.A.YTL/S.YTL ortalaması); MacroLenz hesabı. Stopaj ve kur makası hariç; geçmiş getiridir, tahmin değildir.",
    }
    return out


if __name__ == "__main__":
    main()
