"""TCMB ton verisi (kural 2.0): ağırlık, yuvarlama, faiz zinciri, cümle ve gerekçe, karşılaştırma ve fonlama denetimi.  Çalıştırma: python3 tests/test_tcmb_ton.py"""
import datetime
import json
import pathlib
from decimal import Decimal, ROUND_HALF_UP

KOK = pathlib.Path(__file__).resolve().parent.parent
AGIRLIK = {"ileri": 40, "enf": 25, "talep": 20, "dis": 15}


def test_ton():
    d = json.loads((KOK / "data/tcmb_ton.json").read_text(encoding="utf-8"))
    faiz, onceki, olagan = d["baslangic_faizi"], "", None
    for m in d["metinler"]:
        t = m["t"]
        assert t > onceki, t
        onceki = t
        faiz = round(faiz + m["karar"], 2)
        assert m["faiz"] == faiz, t
        assert m["tur"] in ("olagan", "ara") and m["url"].startswith("https://www.tcmb.gov.tr/"), t
        var = {k: a for k, a in AGIRLIK.items() if m[k] is not None}
        assert all(m[k] in (-2, -1, 0, 1, 2) and m["q"][k]["cumle"] and m["q"][k]["neden"] for k in var), t
        if m["tur"] == "ara" or m["ileri"] is None or len(var) < 2:
            assert m["iy"] is None, t
        else:
            ham = Decimal(sum(m[k] * a for k, a in var.items())) / Decimal(sum(var.values()))
            assert m["iy"] == float(ham.quantize(Decimal("0.01"), ROUND_HALF_UP)), t
        assert m.get("karsilastirma") == olagan, t
        assert m["durus"]["ad"] and m["durus"]["neden"], t
        h = m["fon"]["hafta_sonra"]
        assert h["hedef"] == str(datetime.date.fromisoformat(t) + datetime.timedelta(7)), t
        assert h.get("durum") == "bekleniyor" or t < h["t"] <= h["hedef"], t
        if m["tur"] == "olagan":
            olagan = t


if __name__ == "__main__":
    test_ton()
    print("TAMAM")
