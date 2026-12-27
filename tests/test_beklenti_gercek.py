"""12 ay önce beklenen ve gerçekleşen: ay eşleşmesi, ay sonu politika faizi, reel faiz ve sayımlar."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import beklenti_gercek as g  # noqa: E402


class BeklentiGercek(unittest.TestCase):
    def test_hesapla(self):
        enf = {"2020-12": 12.0, "2021-01": 10.0, "2021-02": 11.0, "2022-02": 24.11}
        r = g.hesapla({"2021-12": 11.0, "2022-01": 48.69, "2022-02": 54.44, "2023-02": 20.0, "2023-03": 1.0}, enf,
                      {"2021-01": 13.0, "2021-02": 14.0, "2022-02": 29.23}, [("2021-12-17", 14.0), ("2022-02-28", 13.0)])
        d = r["monthlyData"]
        self.assertEqual([x["month"] for x in d], ["2022-01", "2022-02", "2023-02"])   # anketi olmayan ay ve 2022 öncesi yok
        self.assertEqual((d[0]["infExpected"], d[0]["rateActual"], d[1]["rateActual"], d[1]["rateExpected"]), (10.0, 14.0, 13.0, 14.0))
        self.assertAlmostEqual(d[0]["realActual"], -23.330, places=3)
        self.assertEqual(r["ozet"]["enflasyon"], {"toplam": 4, "ustunde": 2, "son24": 2, "seri": 0, "seri_bas": None})
        self.assertEqual((r["son_anket"]["hedef"], r["son_anket"]["real"], r["ilk_anket"]), ("2023-02", 4.125, "2020-12"))


if __name__ == "__main__":
    unittest.main()
