"""Hazine Özeti: düşük rezerv düzeyi ile rezerv düşüşü ayrı cümlelerdir (2026-12-29)."""
import copy
import json
import sys
import unittest
from datetime import date
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
import hazine_ozeti as h  # noqa: E402

SITE = json.loads((KOK / "data" / "site.json").read_text(encoding="utf-8"))


def ozet(duzey, ay, brut_ay=1.0, brut_hafta=0.0):
    s = copy.deepcopy(SITE)
    for r in s["turkiye"]["tcmb_bilanco"]["akis"]["satirlar"]:
        if r["k"] == "swap_haric":
            r.update(son=duzey, da1=ay, dh1=0.0)
        elif r["k"] == "brut":
            r.update(da1=brut_ay, dh1=brut_hafta)
    o = h.hesapla(s, None, date(2026, 12, 29), pmi={})
    return o["gun_ozeti"], next((r["metin"] for r in o["riskler"] if r["baslik"] == "TCMB rezervleri"), None)


class Rezerv(unittest.TestCase):
    def test_dusuk_ama_artiyor(self):
        gun, metin = ozet(5.6, 5.6)
        self.assertIn("düşük rezerv düzeyi", gun)
        self.assertNotIn("rezervlerdeki düşüş", gun)
        self.assertIn("son bir ayda 5,6 milyar dolar arttı", metin)
        self.assertNotRegex(metin, "erime|düşüş|geriledi")

    def test_net_artarken_brut_dusuyor(self):
        metin = ozet(5.6, 5.6, brut_ay=-15.7)[1]
        self.assertIn("arttı", metin)
        self.assertRegex(metin, "Brüt rezerv ise .* arasında 15,7 milyar dolar geriledi")

    def test_yuksek_ama_dusuyor(self):
        gun, metin = ozet(60.0, -20.0)
        self.assertIn("rezervlerdeki düşüş", gun)
        self.assertNotIn("düşük rezerv düzeyi", gun)
        self.assertIn("Rezervdeki hızlı düşüş", metin)

    def test_risk_yok(self):
        self.assertIsNone(ozet(60.0, 2.0)[1])


if __name__ == "__main__":
    unittest.main()
