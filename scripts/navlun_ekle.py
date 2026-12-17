#!/usr/bin/env python3
"""Haftalık konteyner navlunu kaydı ekler (data/navlun.json; 2026-12-17).

Kullanım:
  python3 scripts/navlun_ekle.py 2026-12-18 akdeniz=6800 kuzey_avrupa=4900 abd_dogu=8100 abd_bati=5800 guney_amerika=5000
Tarih kaynağın "hafta" tarihidir (ör. 11 Aralık 2026 haftası -> 2026-12-11). Rota anahtarları data/navlun.json "rotalar" listesindedir.
Haftalık değişim önceki kayıttan hesaplanır; kaynak kendi yüzdesini verdiyse "akdeniz%=9.48" biçiminde elle girilebilir (öncelik onundur).
Aynı tarih tekrar girilirse kayıt güncellenir. Fiyatlar gerçekleşmiş değerdir; ileriye dönük seviye bu dosyaya yazılmaz.
"""
import json
import sys
from datetime import date
from pathlib import Path

DOSYA = Path(__file__).resolve().parent.parent / "data" / "navlun.json"


def main(arg):
    if len(arg) < 2:
        sys.exit(__doc__)
    hafta = date.fromisoformat(arg[0]).isoformat()
    d = json.loads(DOSYA.read_text(encoding="utf-8"))
    gecerli = {r["k"] for r in d["rotalar"]}
    fiyat, elle = {}, {}
    for a in arg[1:]:
        k, v = a.split("=", 1)
        hedef = elle if k.endswith("%") else fiyat
        k = k.rstrip("%")
        if k not in gecerli:
            sys.exit(f"bilinmeyen rota: {k} (geçerli: {', '.join(sorted(gecerli))})")
        hedef[k] = float(v.replace(".", "").replace(",", ".")) if hedef is fiyat and "," in v else float(v)
    haftalar = [h for h in d["haftalar"] if h["hafta"] != hafta]
    onceki = max((h for h in haftalar if h["hafta"] < hafta), key=lambda h: h["hafta"], default=None)
    degisim = {}
    for k, v in fiyat.items():
        if k in elle:
            degisim[k] = elle[k]
        elif onceki and onceki["fiyat"].get(k):
            degisim[k] = round((v / onceki["fiyat"][k] - 1) * 100, 2)
    haftalar.append({"hafta": hafta, "fiyat": fiyat, "degisim": degisim})
    d["haftalar"] = sorted(haftalar, key=lambda h: h["hafta"])
    DOSYA.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{hafta} kaydedildi: {fiyat} değişim {degisim}")


if __name__ == "__main__":
    main(sys.argv[1:])
