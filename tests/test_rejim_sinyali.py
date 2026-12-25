"""TL Carry / Risk Primi Rejim Sinyali: Sinyal = Z(reel faiz farkı) / Z(CDS oranı)."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
import fx_rejim_sinyali as fx  # noqa: E402


class Sinyal(unittest.TestCase):
    def test_bolme(self):
        for zr, zc, bek in [(1.5, 0.5, 3.0), (-1.0, 2.0, -0.5), (1.0, -2.0, -0.5), (-1.2, -0.6, 2.0), (0.0, 1.0, 0.0)]:
            v, neden = fx.sinyal(zr, zc)
            self.assertAlmostEqual(v, bek)
            self.assertIsNone(neden)

    def test_payda_sifira_yakin(self):
        for zc in (0.0, 0.01, -0.01, fx.PAYDA_ESIK - 1e-6, -(fx.PAYDA_ESIK - 1e-6)):
            self.assertEqual(fx.sinyal(2.0, zc), (None, "payda"))
        self.assertIsNotNone(fx.sinyal(2.0, fx.PAYDA_ESIK)[0])

    def test_eksik_veri(self):
        for a in [(None, 1.0), (1.0, None), (None, None)]:
            self.assertEqual(fx.sinyal(*a), (None, "veri"))

    def test_rejim_ayni_isaret_farkli_rejim(self):
        """Oranın eksi olması iki zıt durumdan gelebilir; rejim bileşenlerin işaretinden okunur."""
        self.assertLess(fx.sinyal(1.0, -1.0)[0], 0)
        self.assertLess(fx.sinyal(-1.0, 1.0)[0], 0)
        self.assertEqual(fx.rejim(1.0, -1.0), "carry_lehine")
        self.assertEqual(fx.rejim(-1.0, 1.0), "kur_baskisi")
        self.assertEqual(fx.rejim(1.0, 1.0), "ikisi_yuksek")
        self.assertEqual(fx.rejim(-1.0, -1.0), "ikisi_dusuk")
        self.assertEqual(fx.rejim(0.1, 1.0), "notr")
        self.assertEqual(fx.rejim(1.0, 0.1), "tanimsiz")


class CdsYedegi(unittest.TestCase):
    """Günlük CDS gelmediğinde geçmiş değişmez."""
    def dosya(self, meta, seri):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        yol = Path(d.name) / "x.json"
        yol.write_text(json.dumps({"meta": {"siklik": "haftalik", **meta}, "seri": seri}), encoding="utf-8")
        return yol

    SERI = [{"date": "2026-12-18", "cds_tr": 280.0, "cds_us": 32.27, "neden_24": None, "z_cds_24": 2.49},
            {"date": "2026-12-24", "cds_tr": 277.0, "cds_us": 31.54, "neden_24": None, "z_cds_24": 2.10},
            {"date": "2027-01-01", "cds_tr": 270.0, "cds_us": 31.54, "neden_24": None, "z_cds_24": 1.0}]

    def test_yalniz_tam_cekime_kadar_korunur(self):
        k = {"tarih": "2026-12-24", "tr": ["2026-12-23", 277.0], "abd": ["2026-12-23", 31.54]}
        iyi = fx.son_iyi(self.dosya({"cds_son_tam_cekim": k}, self.SERI), "haftalik")
        satirlar = [{"date": "2026-12-18", "z_cds_24": 9.0}, {"date": "2027-01-01", "z_cds_24": 9.0}]
        fx.sabitle(satirlar, iyi, ["z_cds_24"])
        self.assertEqual([s["z_cds_24"] for s in satirlar], [2.49, 9.0])
        self.assertEqual(iyi["abd"], ["2026-12-23", 31.54])

    def test_kayit_yoksa_normal_hesap(self):
        self.assertIsNone(fx.son_iyi(self.dosya({"cds_abd_sabah_cekimi": None}, self.SERI), "haftalik"))
        self.assertIsNone(fx.son_iyi(self.dosya({"cds_abd_sabah_cekimi": "2026-12-24"}, self.SERI), "gunluk"))
        self.assertIsNone(fx.son_iyi("/yok/boyle.json", "haftalik"))


class KayitliVeri(unittest.TestCase):
    """data/fx_regime_signal.json formülle tutarlı ve çizilebilir değerler içerir."""
    @classmethod
    def setUpClass(cls):
        cls.d = json.loads((KOK / "data" / "fx_regime_signal.json").read_text(encoding="utf-8"))
        cls.satirlar = next(v for v in cls.d.values() if isinstance(v, list) and v and isinstance(v[0], dict) and "signal_24" in v[0])

    def test_oran_ve_sinir(self):
        n = 0
        for w in (24, 36):
            for s in self.satirlar:
                zr, zc, v = s.get(f"z_real_{w}"), s.get(f"z_cds_{w}"), s.get(f"signal_{w}")
                if v is None:
                    self.assertIn(s.get(f"neden_{w}"), ("veri", "payda"), s["date"])
                    continue
                n += 1
                self.assertGreaterEqual(abs(zc), fx.PAYDA_ESIK - 1e-3)
                self.assertAlmostEqual(v, zr / zc, delta=0.02 + abs(v) * 0.01, msg=s["date"])
                self.assertLess(abs(v), 20)
        self.assertGreater(n, 400)


if __name__ == "__main__":
    unittest.main()
