"""Bütçe dengesi ve işsizlik: 12 aylık toplamın aynı 12 ayın GSYH'sine oranı; GSYH'si açıklanmayan ay boş kalır."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import makro_seriler as m  # noqa: E402


class ButceIssizlik(unittest.TestCase):
    def test_oran_ve_bosluk(self):
        g = {k: {} for k in m.KODLAR}
        for y in (2006, 2007):
            for a in range(1, 13):
                if (y, a) > (2007, 5):
                    break
                t = m.ym(y, a)
                g["TP.KB.GEL001"][t], g["TP.KB.GID001"][t], g["TP.MEA.TOPLAM.TIG08"][t] = 90.0, 100.0, 9.0
        for t in ("2006-01-01", "2006-04-01", "2006-07-01", "2006-10-01", "2007-01-01"):   # 2007 ikinci çeyrek henüz yok
            g["TP.GSYIH20.BY.B1GQ"][t] = 300.0 if t < "2007" else 600.0
        r = m.hesapla(g, {})["butce_issizlik"]
        self.assertEqual([x["t"] for x in r], ["2006-12", "2007-01", "2007-02", "2007-03", "2007-04", "2007-05"])
        self.assertEqual(r[0]["b"], -10.0)                       # -120 / 1200
        self.assertEqual(r[3]["b"], round(-120 / 1500 * 100, 2))  # son 4 çeyrek
        self.assertIsNone(r[4]["b"])
        self.assertEqual(r[5]["u"], 9.0)


if __name__ == "__main__":
    unittest.main()
