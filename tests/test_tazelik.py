"""Yayın takvimi, sonraki güncelleme tarihi ve gün içi EVDS güncellemesi."""
import json
import os
import sys
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_site_data as b  # noqa: E402
import tazelik as t  # noqa: E402

TAKVIM = {"bie_abres2": [["2026-12-24 14:30", "51. Hafta 2026"], ["2026-12-31 14:30", "52. Hafta 2026"]],
          "bie_pkauo": [["2026-12-11 10:00", "2026 Aralık"]]}
AN = datetime(2026, 12, 24, 23, 0, tzinfo=t.TR_SAAT)


class Takvim(unittest.TestCase):
    def test_donem(self):
        y = date(2026, 12, 22)
        self.assertEqual(t.donem_basi("51. Hafta 2026", y), date(2026, 12, 18))
        self.assertEqual(t.donem_basi("Eki.26", y), date(2026, 10, 1))
        self.assertEqual(t.donem_basi("2026 Kasım", y), date(2026, 11, 1))
        self.assertEqual(t.donem_basi("3Ç - 2026", y), date(2026, 7, 1))
        self.assertIsNone(t.donem_basi("bilinmeyen", y))

    def test_resmi_tarih(self):
        r = t.sonraki_yayin("TP.AB.TOPLAM", date(2026, 12, 18), TAKVIM, AN)
        self.assertEqual((r["sonraki"], r["saat"], r["tur"]), ("2026-12-31", "14:30", "resmi"))

    def test_yayinlanmis_ama_alinmamis(self):
        r = t.sonraki_yayin("TP.AB.TOPLAM", date(2026, 12, 11), TAKVIM, AN)
        self.assertEqual((r["sonraki"], r["tur"]), ("2026-12-24", "resmi"))

    def test_takvim_yoksa_yalniz_ay_ve_tahmini(self):
        r = t.sonraki_yayin("TP.PKAUO.S01.E.U", date(2026, 12, 1), TAKVIM, AN)
        self.assertEqual((r["sonraki"], r["tur"]), ("2027-01", "tahmini"))

    def test_takvimde_olmayan_seriye_tarih_yazilmaz(self):
        self.assertNotIn("sonraki", t.sonraki_yayin("TP.GSYIH20.BY.B1GQ", date(2026, 7, 1), TAKVIM, AN))

    def test_is_gunu_ve_tatil(self):
        self.assertEqual(t.siradaki_gunluk(datetime(2026, 12, 25, 10, tzinfo=t.TR_SAAT)), date(2026, 12, 25))
        self.assertEqual(t.siradaki_gunluk(datetime(2026, 12, 25, 16, tzinfo=t.TR_SAAT)), date(2026, 12, 28))
        self.assertEqual(t.siradaki_gunluk(datetime(2026, 12, 31, 16, tzinfo=t.TR_SAAT)), date(2027, 1, 4))   # 1 Ocak ve hafta sonu
        self.assertEqual(t.siradaki_gunluk(datetime(2027, 3, 8, 16, tzinfo=t.TR_SAAT)), date(2027, 3, 12))    # Ramazan Bayramı


class Tufe(unittest.TestCase):
    def veri(self, son, kart):
        return {"tahvil10_tufe": {"seri": [{"t": son, "tufe": 30.5}]}, "tufe_yillik": kart}

    def test_kart_guncelse_degismez(self):
        kart = {"deger": 31.0, "tarih": "2026-12-03", "donem": "Kasım 2026"}
        tr = self.veri("2026-11", dict(kart))
        b.tufe_esitle(tr)
        self.assertEqual(tr["tufe_yillik"], kart)

    def test_yeni_ay_gelirse_tasinir(self):
        tr = self.veri("2026-12", {"deger": 31.0, "tarih": "2026-12-03", "donem": "Kasım 2026"})
        b.tufe_esitle(tr)
        self.assertEqual((tr["tufe_yillik"]["deger"], tr["tufe_yillik"]["tarih"]), (30.5, "2026-12-01"))


class ErisimYok(unittest.TestCase):
    def test_dosyaya_dokunulmaz(self):
        with tempfile.TemporaryDirectory() as d:
            yol = os.path.join(d, "site.json")
            with open(yol, "w", encoding="utf-8") as f:
                json.dump({"turkiye": {"x": 1}, "olusturma_zamani": "eski"}, f)
            once = Path(yol).read_bytes()
            with mock.patch.object(b, "evds_cek", return_value={}):
                self.assertEqual(b.gun_ici_guncelle(yol), 2)
            self.assertEqual(Path(yol).read_bytes(), once)

    def test_hata_onceki_gozlemi_korur(self):
        eski = {"tazelik": {"takvim": TAKVIM, "seriler": {"TP.AB.TOPLAM": {"son": "2026-12-18", "cekildi": "2026-12-24T12:00:00+00:00"}}}}
        with mock.patch.object(t, "takvim_cek", side_effect=OSError("kapalı")), mock.patch.dict(t._basari, {}, clear=True), mock.patch.dict(t._hata, {}, clear=True):
            t.hata(["TP.AB.TOPLAM"])
            s = t.derle({"turkiye": {}}, eski, an=AN)["kartlar"]["chartRezervH"][0]
        self.assertEqual((s["son"], s["cekildi"], s["sonraki"]), ("2026-12-18", "2026-12-24T12:00:00+00:00", "2026-12-31"))
        self.assertTrue(s["hata"])


if __name__ == "__main__":
    unittest.main()
