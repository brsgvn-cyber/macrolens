#!/usr/bin/env python3
"""EVDS keşfi: kurumsal bankacılık grafikleri için kredi, mevduat, faiz ve firma döviz pozisyonu (önizleme, 2026-12-11).

EVDS erişimi olan ortamda çalıştırılır:  python3 scripts/evds_kurumsal.py
Çıktılar:
  data/ornek/evds_gruplar.json   tüm EVDS veri gruplarının kod ve adları (ileride arama için)
  data/ornek/evds_kurumsal.json  eşleşen grupların serileri ve 2019'dan bu yana verileri (seri başına en fazla 400 gözlem)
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
# Öncelik sırasıyla: özel olanlar önce, genel "kredi" ve "mevduat" sonra (grup sınırı 45)
KELIMELER = ["finansal kesim dışı", "döviz varlık", "firmaların", "takipteki", "kredi faiz", "kredi büyüme", "ticari",
             "kobi", "sektörel", "bankacılık sektörü", "mevduat faiz", "kredi", "mevduat", "reel kesim"]
HARIC = ["arşiv", "kredi kartı", "kart", "tüketici güven"]
BAS = date(2019, 1, 1)


def main():
    gruplar = liste(getir("datagroups/mode=0&type=json"))
    print("toplam grup", len(gruplar))
    tum = [{"kod": g.get("DATAGROUP_CODE"), "ad": g.get("DATAGROUP_NAME"), "frekans": g.get("FREQUENCY_STR")} for g in gruplar]
    out = KOK / "data" / "ornek"
    out.mkdir(parents=True, exist_ok=True)
    (out / "evds_gruplar.json").write_text(json.dumps(tum, ensure_ascii=False, indent=0), encoding="utf-8")
    eslesen = []
    for k in KELIMELER:
        for g in tum:
            ad = str(g["ad"]).lower()
            if k in ad and not any(h in ad for h in HARIC) and g not in eslesen:
                eslesen.append(g)
    print("eşleşen toplam", len(eslesen), [g["ad"] for g in eslesen])
    eslesen = eslesen[:45]
    print("eşleşen grup", len(eslesen))
    kayit = []
    for g in eslesen:
        seriler = liste(getir(f"serieList/type=json&code={urllib.parse.quote(str(g['kod']))}"))[:100]
        sk = [s.get("SERIE_CODE") for s in seriler if s.get("SERIE_CODE")]
        veri = {}
        for i in range(0, len(sk), 15):
            d = b.evds_cek(sk[i:i + 15], BAS)
            if d:
                for k, v in d.items():
                    veri[k] = [[t.isoformat(), x] for t, x in v][-400:]
        kayit.append({**g, "seriler": [{"kod": s.get("SERIE_CODE"), "ad": s.get("SERIE_NAME"), "frekans": s.get("FREQUENCY_STR"),
                                        "veri": veri.get(s.get("SERIE_CODE"), [])} for s in seriler]})
        print(g["kod"], g["ad"], len(seriler), "seri,", sum(1 for x in veri.values() if x), "veri dolu")
    (out / "evds_kurumsal.json").write_text(json.dumps({"uretim": date.today().isoformat(), "gruplar": kayit}, ensure_ascii=False), encoding="utf-8")
    print("yazıldı", (out / "evds_kurumsal.json").stat().st_size, "bayt")


if __name__ == "__main__":
    main()
