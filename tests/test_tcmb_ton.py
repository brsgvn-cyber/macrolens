"""TCMB ton verisi: puan ağırlıkları, faiz zinciri ve sıra denetimi.  Çalıştırma: python3 tests/test_tcmb_ton.py"""
import json
import pathlib

KOK = pathlib.Path(__file__).resolve().parent.parent
AGIRLIK = {"ileri": 40, "enf": 25, "talep": 20, "dis": 15}


def test_ton():
    d = json.loads((KOK / "data/tcmb_ton.json").read_text(encoding="utf-8"))
    faiz, onceki = d["baslangic_faizi"], ""
    for m in d["metinler"]:
        assert m["t"] > onceki, m["t"]
        onceki = m["t"]
        faiz = round(faiz + m["karar"], 2)
        assert m["faiz"] == faiz, m["t"]
        var = {k: a for k, a in AGIRLIK.items() if m[k] is not None}
        assert all(m[k] in (-2, -1, 0, 1, 2) and m["q"][k] for k in var), m["t"]
        if m["iy"] is not None:
            assert abs(sum(m[k] * a for k, a in var.items()) / sum(var.values()) - m["iy"]) < 0.006, m["t"]


if __name__ == "__main__":
    test_ton()
    print("TAMAM")
