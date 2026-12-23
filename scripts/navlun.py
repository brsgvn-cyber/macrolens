#!/usr/bin/env python3
"""Haftalık konteyner navlun endeksleri -> data/navlun.json (2026-12-23).

Kaynak: Shanghai Shipping Exchange (en.sse.net.cn), sayfaların kendi kullandığı herkese açık /currentIndex ucu.
CCFI: beş rota (endeks puanı, 1 Ocak 1998 = 1000; sözleşmeli ve spot navlun birlikte). SCFI: yalnız bileşik (spot);
SCFI rota fiyatları abonelere özeldir, çekilmez. Yayın ve otomatik çekim izni: Baris'in beyanı (e-posta, 2026-12-23);
kaynak adı kartın altında yazılır. robots.txt yok (404). Endeksler Cuma yayımlanır; build_site_data.py her sabah çağırır,
yeni hafta yoksa dosya değişmez.

Haftalık CSV (Baris, 2026-12-23): her Cuma öğlen e-postayla gelen shipping_weekly.csv aynı dosyaya işlenir:
    python3 scripts/navlun.py --csv <dosya> [--kontrol]
Sütunlar: date,index,route,value,unit,wow_pct,source. Eksik rota, bilinmeyen birim, ileri tarih, tutarsız wow_pct veya
sitedeki değerle çelişki varsa hiçbir şey yazılmaz. Çıkış kodu: 0 yeni hafta işlendi, 3 yeni hafta yok, 1 hata.
"""
import argparse
import csv
import json
import sys
from datetime import date
import urllib.request
from pathlib import Path

DOSYA = Path(__file__).resolve().parent.parent / "data" / "navlun.json"
URL = "https://en.sse.net.cn/currentIndex?indexName={}"
ROTALAR = {"akdeniz": "CCFI_S08", "kuzey_avrupa": "CCFI_S02", "abd_dogu": "CCFI_S04", "abd_bati": "CCFI_S03",
           "guney_amerika": "CCFI_S13"}
CSV_ROTALAR = {"mediterranean": "akdeniz", "europe": "kuzey_avrupa", "us_east": "abd_dogu", "us_west": "abd_bati",
               "south_america": "guney_amerika"}
SUTUNLAR = {"date", "index", "route", "value", "unit", "wow_pct"}


def cek(ad: str) -> tuple[str, str, dict]:
    """(son hafta, önceki hafta, {kod: (son, önceki)})"""
    with urllib.request.urlopen(URL.format(ad), timeout=30) as r:
        d = json.load(r)["data"]
    return d["currentDate"], d["lastDate"], {x["dataItemTypeName"]: (x["currentContent"], x["lastContent"])
                                             for x in d["lineDataList"]}


def csv_oku(yol: Path) -> dict:
    """CSV -> {hafta: {"hafta", "ccfi": {5 rota}, "scfi"}}; biçim veya tutarlılık hatasında ValueError."""
    with open(yol, encoding="utf-8-sig", newline="") as f:
        okuyucu = csv.DictReader(f)
        eksik = SUTUNLAR - set(okuyucu.fieldnames or [])
        if eksik:
            raise ValueError(f"eksik sütun: {', '.join(sorted(eksik))}")
        satirlar = list(okuyucu)
    ham, degisim = {}, {}
    for no, x in enumerate(satirlar, 2):
        try:
            hafta, deger = date.fromisoformat(x["date"]), float(x["value"])
            anahtar = (hafta.isoformat(), x["index"].upper(), x["route"])
            if x["wow_pct"]:
                degisim[anahtar] = float(x["wow_pct"])
        except (ValueError, TypeError, AttributeError) as e:
            raise ValueError(f"satır {no} okunamadı: {e}") from e
        if x["unit"] != "index_points":
            raise ValueError(f"satır {no}: beklenmeyen birim {x['unit']}")
        if hafta > date.today():
            raise ValueError(f"satır {no}: ileri tarih {hafta}")
        if not 0 < deger < float("inf"):
            raise ValueError(f"satır {no}: geçersiz değer {deger}")
        if anahtar in ham:
            raise ValueError(f"satır {no}: yinelenen kayıt {anahtar}")
        ham[anahtar] = deger
    tarihler = sorted({a[0] for a in ham})
    if not tarihler:
        raise ValueError("CSV'de veri satırı yok")
    # Dosyanın kendi haftalık değişimi, kendi değerleriyle uyuşmalı
    for onceki, t in zip(tarihler, tarihler[1:]):
        for (h, endeks, rota), yuzde in degisim.items():
            eski = ham.get((onceki, endeks, rota))
            if h == t and eski and abs((ham[(h, endeks, rota)] / eski - 1) * 100 - yuzde) > 0.05:
                raise ValueError(f"{t} {endeks} {rota}: wow_pct {yuzde} değerlerle uyuşmuyor")
    haftalar = {}
    for t in tarihler:
        eksik = [r for r in CSV_ROTALAR if (t, "CCFI", r) not in ham]
        if (t, "SCFI", "composite") not in ham:
            eksik.append("SCFI composite")
        if eksik:
            raise ValueError(f"{t} haftasında eksik: {', '.join(eksik)}")
        haftalar[t] = {"hafta": t, "ccfi": {k: round(ham[(t, "CCFI", r)], 2) for r, k in CSV_ROTALAR.items()},
                       "scfi": round(ham[(t, "SCFI", "composite")], 2)}
    return haftalar


def csv_isle(yol: Path, yaz: bool = True) -> list[str]:
    """CSV'deki yeni haftaları data/navlun.json'a ekler, eklenen haftaları döndürür. Sitedeki değerle çelişki: ValueError."""
    gelen = csv_oku(yol)
    d = json.loads(DOSYA.read_text(encoding="utf-8"))
    mevcut = {h["hafta"]: h for h in d["haftalar"]}
    duz = lambda h: {**h.get("ccfi", {}), "scfi": h.get("scfi")}  # noqa: E731
    celiski = [f"{t} {k}: sitede {eski}, CSV'de {duz(h)[k]}" for t, h in gelen.items() if t in mevcut
               for k, eski in duz(mevcut[t]).items() if eski is not None and k in duz(h) and abs(eski - duz(h)[k]) > 0.011]
    if celiski:
        raise ValueError("çelişki: " + "; ".join(celiski))
    yeni = [t for t in gelen if t not in mevcut]
    if yeni and yaz:
        mevcut.update({t: gelen[t] for t in yeni})
        d["haftalar"] = [mevcut[t] for t in sorted(mevcut)]
        DOSYA.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return yeni


def guncelle() -> str:
    haftalar = {}
    son, onceki, c = cek("ccfi")
    for i, t in enumerate((son, onceki)):
        haftalar[t] = {"hafta": t, "ccfi": {k: round(c[kod][i], 2) for k, kod in ROTALAR.items()}}
    s_son, s_onceki, s = cek("scfi")
    for i, t in enumerate((s_son, s_onceki)):
        if t in haftalar:
            haftalar[t]["scfi"] = round(s["SCFI_T"][i], 2)
    d = json.loads(DOSYA.read_text(encoding="utf-8"))
    eski = {h["hafta"]: h for h in d["haftalar"]}
    for t, h in haftalar.items():
        eski[t] = {**eski.get(t, {}), **h}
    d["haftalar"] = [eski[t] for t in sorted(eski)]
    DOSYA.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return d["haftalar"][-1]["hafta"]


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Navlun endeksleri: kaynaktan çek veya haftalık CSV'yi işle")
    p.add_argument("--csv", type=Path, help="e-postayla gelen haftalık CSV")
    p.add_argument("--kontrol", action="store_true", help="CSV'yi denetle, dosyaya yazma")
    a = p.parse_args()
    if not a.csv:
        print("navlun:", guncelle())
        sys.exit(0)
    try:
        eklenen = csv_isle(a.csv, yaz=not a.kontrol)
    except (OSError, ValueError) as e:
        print(f"HATA: {e}")
        sys.exit(1)
    print("yeni hafta:", ", ".join(eklenen) if eklenen else "yok (CSV sitedeki değerlerle aynı)")
    sys.exit(0 if eklenen else 3)
