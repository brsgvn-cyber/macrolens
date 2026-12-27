"""data/gelir.json ve data/pmi.json: elle ve zamanlanmış görevle eklenen dönemlerin biçimi (diziler eşit uzunlukta, dönemler sıralı)."""
import json
import unittest
from pathlib import Path

VERI = Path(__file__).resolve().parent.parent / "data"


class ElleGirilenVeri(unittest.TestCase):
    def test_gelir(self):
        d = json.loads((VERI / "gelir.json").read_text(encoding="utf-8"))
        n = len(d["donem"])
        self.assertEqual(d["donem"], [f"{2017 + i // 2}-{'01' if i % 2 == 0 else '07'}" for i in range(n)])
        for k in ("aclik", "asgari", "emekli", "memur"):
            self.assertEqual(len(d[k]), n, k)
            self.assertTrue(all(v is None or v > 0 for v in d[k]), k)
        self.assertRegex(d["son_aclik"]["ay"], r"^\d{4}-(0[1-9]|1[0-2])$")
        self.assertGreater(d["son_aclik"]["v"], 0)

    def test_pmi(self):
        d = json.loads((VERI / "pmi.json").read_text(encoding="utf-8"))
        ay = [int(t[:4]) * 12 + int(t[5:]) for t in d["donemler"]]
        self.assertEqual(ay, list(range(ay[0], ay[0] + len(ay))))
        self.assertEqual(len(d["sektorler"]), 10)
        for s in d["sektorler"]:
            self.assertEqual(len(s["seri"]), len(ay), s["ad"])
            self.assertTrue(all(20 < v < 80 for v in s["seri"]), s["ad"])


if __name__ == "__main__":
    unittest.main()
