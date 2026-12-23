#!/usr/bin/env python3
"""Haftalık konteyner navlun endeksleri -> data/navlun.json (2026-12-23).

Kaynak: Shanghai Shipping Exchange (en.sse.net.cn), sayfaların kendi kullandığı herkese açık /currentIndex ucu.
CCFI: beş rota (endeks puanı, 1 Ocak 1998 = 1000; sözleşmeli ve spot navlun birlikte). SCFI: yalnız bileşik (spot);
SCFI rota fiyatları abonelere özeldir, çekilmez. Yayın ve otomatik çekim izni: Baris'in beyanı (e-posta, 2026-12-23);
kaynak adı kartın altında yazılır. robots.txt yok (404). Endeksler Cuma yayımlanır; build_site_data.py her sabah çağırır,
yeni hafta yoksa dosya değişmez.
"""
import json
import urllib.request
from pathlib import Path

DOSYA = Path(__file__).resolve().parent.parent / "data" / "navlun.json"
URL = "https://en.sse.net.cn/currentIndex?indexName={}"
ROTALAR = {"akdeniz": "CCFI_S08", "kuzey_avrupa": "CCFI_S02", "abd_dogu": "CCFI_S04", "abd_bati": "CCFI_S03",
           "guney_amerika": "CCFI_S13"}


def cek(ad: str) -> tuple[str, str, dict]:
    """(son hafta, önceki hafta, {kod: (son, önceki)})"""
    with urllib.request.urlopen(URL.format(ad), timeout=30) as r:
        d = json.load(r)["data"]
    return d["currentDate"], d["lastDate"], {x["dataItemTypeName"]: (x["currentContent"], x["lastContent"])
                                             for x in d["lineDataList"]}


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
    print("navlun:", guncelle())
