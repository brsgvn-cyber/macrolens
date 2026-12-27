"""Tahvil ve anket makası: başabaş hesabı, vade ortalaması, getiri çözümü ve ihraç öncesinin boş kalması."""
import json
import sys
import unittest
from datetime import date
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
import tahvil_anket as m  # noqa: E402


class TahvilAnket(unittest.TestCase):
    def test_basabas_tablo(self):
        for sabit, reel, enf in ((40.51, 9.72, 28.1), (41.33, 7.14, 31.9), (41.65, 6.25, 33.3), (40.76, 6.71, 31.9)):
            self.assertEqual(round(m.basabas(sabit, reel), 1), enf)

    def test_anket_ortalamasi(self):
        self.assertAlmostEqual(m.anket_ortalama(20, 20, date(2026, 12, 24)), 20)
        self.assertTrue(18.6 < m.anket_ortalama(24.1, 18.6, date(2026, 12, 24)) < 24.1)

    def test_getiri(self):
        self.assertAlmostEqual(m.getiri(100 / 1.4, 0, date(2027, 1, 1), date(2026, 1, 1)), 40, places=6)

    def test_ara_deger(self):
        p = [(date(2028, 1, 1), 40), (date(2028, 1, 11), 30), (date(2030, 1, 1), 0)]
        self.assertAlmostEqual(m.ara_deger(p, date(2028, 1, 6)), 35)

    def test_yayimlanan_dosya(self):
        d = json.loads((KOK / "data" / "tahvil_anket.json").read_text(encoding="utf-8"))
        self.assertEqual(d["seri"][0]["t"], "2023-01-31")
        self.assertEqual(d["seri"][-1]["t"], d["tablo_tarih"])
        for r in d["seri"]:
            self.assertEqual(r["tahvil"] is None, r["t"] < d["ihrac"], r)
            self.assertIsNotNone(r["anket"])


if __name__ == "__main__":
    unittest.main()
