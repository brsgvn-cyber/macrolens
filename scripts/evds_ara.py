#!/usr/bin/env python3
"""Genel EVDS keşfi (önizleme): adı verilen anahtar kelimeleri içeren veri gruplarının serilerini ve verisini çeker.

Kullanım: python3 scripts/evds_ara.py <çıktı_adı> <başlangıç_yılı> "kelime 1" "kelime 2" ...
Örnek:    python3 scripts/evds_ara.py evds_dis_ticaret 2013 "dış ticaret" "birim değer" "sanayi üretim"
Çıktı:    data/ornek/<çıktı_adı>.json (seri başına en fazla 400 gözlem; grup sınırı 30)
"""
import json
import sys
import urllib.parse
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402
from evds_kesif import getir, liste  # noqa: E402

KOK = Path(__file__).resolve().parent.parent


def main():
    ad, yil, kelimeler = sys.argv[1], int(sys.argv[2]), [k.lower() for k in sys.argv[3:]]
    gruplar = liste(getir("datagroups/mode=0&type=json"))
    eslesen = []
    for k in kelimeler:
        for g in gruplar:
            gad = str(g.get("DATAGROUP_NAME", "")).lower()
            if k in gad and "arşiv" not in gad and g not in eslesen:
                eslesen.append(g)
    print("eşleşen toplam", len(eslesen), [g.get("DATAGROUP_NAME") for g in eslesen])
    kayit = []
    for g in eslesen[:30]:
        seriler = liste(getir(f"serieList/type=json&code={urllib.parse.quote(str(g.get('DATAGROUP_CODE')))}"))[:120]
        sk = [s.get("SERIE_CODE") for s in seriler if s.get("SERIE_CODE")]
        veri = {}
        for i in range(0, len(sk), 15):
            d = b.evds_cek(sk[i:i + 15], date(yil, 1, 1))
            if d:
                for k, v in d.items():
                    veri[k] = [[t.isoformat(), x] for t, x in v][-400:]
        kayit.append({"kod": g.get("DATAGROUP_CODE"), "ad": g.get("DATAGROUP_NAME"), "frekans": g.get("FREQUENCY_STR"),
                      "seriler": [{"kod": s.get("SERIE_CODE"), "ad": s.get("SERIE_NAME"), "frekans": s.get("FREQUENCY_STR"),
                                   "veri": veri.get(s.get("SERIE_CODE"), [])} for s in seriler]})
        print(g.get("DATAGROUP_CODE"), g.get("DATAGROUP_NAME"), len(seriler), "seri,", sum(1 for x in veri.values() if x), "veri dolu")
    out = KOK / "data" / "ornek" / f"{ad}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"uretim": date.today().isoformat(), "kelimeler": kelimeler, "gruplar": kayit}, ensure_ascii=False), encoding="utf-8")
    print("yazıldı", out, out.stat().st_size, "bayt")


if __name__ == "__main__":
    main()
