"""Konut kredisi ve kredi kartı serisi: arşiv ile güncel tablonun birleşmesi ve hata durumunda önceki verinin korunması."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import makro_seriler as m  # noqa: E402

ESKI = {"barro": [{"c": "2026-Ç3"}], "ikiz": [{"d": "26-1"}], "yorunge": [{"t": "2026-10"}], "konut_kart": {"t": ["2026-12-11"], "konut": [870.7], "kart": [3594.4]}}
YENI = {"t": ["2026-12-11", "2026-12-18"], "konut": [870.7, 873.1], "kart": [3594.4, 3524.0]}


class KonutKart(unittest.TestCase):
    def test_birlestir(self):
        r = m.konut_kart_birlestir([("2024-06-21", 446.04, 1440.06), ("2024-06-28", 1, 1)], {"2024-06-28": 446684702.0, "2024-07-05": 1.0}, {"2024-06-28": 1467956694.0})
        self.assertEqual(r, {"t": ["2024-06-21", "2024-06-28"], "konut": [446.0, 446.7], "kart": [1440.1, 1468.0]})

    def test_hanehalki_borcu(self):
        s = {k: {"2025-12-19": 1e6 * i, "2026-12-18": 2e6 * i} for i, k in enumerate(m.BORC, 1)}
        r = m.hanehalki_borcu(s)
        self.assertEqual((r["t"], r["kart"]), (["2025-12-19", "2026-12-18"], [5.0, 10.0]))
        self.assertIsNone(m.hanehalki_borcu({**s, "kart": {"2026-12-18": 1.0}}))

    def guncelle(self, kk, hesap):
        with tempfile.TemporaryDirectory() as k:
            yol = Path(k) / "m.json"
            yol.write_text(json.dumps(ESKI), encoding="utf-8")
            with mock.patch.object(m, "CIKTI", yol), mock.patch.object(m, "konut_kart", **kk), mock.patch.object(m, "beklenti_gercek", side_effect=RuntimeError), mock.patch.object(m, "tahvil_anket", side_effect=RuntimeError), mock.patch.object(m, "likidite", side_effect=RuntimeError), mock.patch.object(m, "cek", return_value=({}, {})), mock.patch.object(m, "hesapla", **hesap):
                try:
                    m.guncelle()
                except RuntimeError:
                    pass
            return json.loads(yol.read_text(encoding="utf-8"))

    def test_seri_alinamazsa_onceki_korunur(self):
        yeni = {k: v for k, v in ESKI.items() if k != "konut_kart"}
        self.assertEqual(self.guncelle({"side_effect": RuntimeError("ağ")}, {"return_value": yeni}), ESKI)

    def test_diger_seriler_alinamazsa_kredi_yine_guncellenir(self):
        self.assertEqual(self.guncelle({"return_value": YENI}, {"side_effect": RuntimeError("ağ")}), {**ESKI, "konut_kart": YENI})

    def test_eski_veri_yazilmaz(self):
        r = self.guncelle({"return_value": {"t": ["2026-12-04"], "konut": [1], "kart": [1]}}, {"side_effect": RuntimeError("ağ")})
        self.assertEqual(r, ESKI)


if __name__ == "__main__":
    unittest.main()
