"""Carry kartı: stopaj oranları, birikim çarpanı ve yalnız TL faizin vergilenmesi."""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts" / "carry"))
import carry_getirisi as c  # noqa: E402


class Stopaj(unittest.TestCase):
    def test_mevduat_orani_tarihe_gore(self):
        for g, oran in ((date(2023, 9, 1), 0.05), (date(2024, 4, 30), 0.05), (date(2024, 5, 1), 0.075), (date(2024, 11, 1), 0.10),
                        (date(2025, 1, 31), 0.10), (date(2025, 2, 1), 0.15), (date(2025, 7, 8), 0.15), (date(2025, 7, 9), 0.175), (date(2026, 12, 25), 0.175)):
            self.assertEqual(c.stopaj_orani(g, c.STOPAJ_MEVDUAT), oran, g)

    def test_kart_repo_oranini_kullanir(self):
        self.assertEqual(c.STOPAJ, 0.15)

    def test_carpan_oran_degisince_bolunur(self):
        # 28 Nisan - 5 Mayıs 2024: 3 gün %5, 4 gün %7,5 stopaj; faiz sabit %50
        x = c.donem_carpani(lambda g: 0.5, date(2024, 4, 28), date(2024, 5, 5), c.STOPAJ_MEVDUAT)
        self.assertAlmostEqual(x, (1 + 0.5 * 3 / 365 * 0.95) * (1 + 0.5 * 4 / 365 * 0.925), places=12)

    def test_vergi_yalniz_faizden(self):
        # Faiz sıfırken vergi de sıfırdır: kur kazancı veya anapara vergilenmez
        self.assertEqual(c.donem_carpani(lambda g: 0.0, date(2025, 1, 1), date(2025, 3, 1), 0.15), 1.0)
        a = date(2025, 1, 1)
        self.assertAlmostEqual(c.donem_carpani(lambda g: 0.4, a, a + timedelta(days=7), 0.15) - 1, 0.4 * 7 / 365 * 0.85, places=12)


if __name__ == "__main__":
    unittest.main()
