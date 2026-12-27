"""Tahvil ve anket makası: başabaş hesabı, vade ortalaması, getiri çözümü ve ihraç öncesinin boş kalması."""
import json
import sys
import unittest
from datetime import date, timedelta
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

    def test_yayimlanmamis_gun_ve_saklanan_aylar(self):
        """Bugünün değeri yoksa önceki iş gününe dönülür; saklanan aylar değişmeden kalır, yeni ay eklenir."""
        gunler = [date(2026, 11, 1) + timedelta(days=i) for i in range(46)]      # 1 Kasım - 16 Aralık
        fiyat = {k: {t: 100.0 for t in gunler} for k in [*m.TUFELI, *m.SABIT]}
        kupon = {k: 2.0 if k in m.TUFELI else 15.0 for k in fiyat}
        tufe = {date(y, a, 1): 100.0 for y in range(2015, 2027) for a in range(1, 13) if (y, a) < (2026, 12)}
        gun = m.son_gozlem(fiyat, kupon, tufe, date(2026, 12, 18))
        self.assertEqual(gun, date(2026, 12, 16))
        self.assertEqual(m.son_gozlem({**fiyat, m.KAGIT: {t: 100.0 for t in gunler[:44]}}, kupon, tufe, gun), date(2026, 12, 14))
        eski = [{"t": "2026-10-31", "tahvil": 1.0, "anket": 2.0}]
        anket = {date(2026, 11, 1): 20.0}
        d = m.hesapla(fiyat, kupon, tufe, anket, anket, anket, gun, eski)
        self.assertEqual([r["t"] for r in d["seri"]], ["2026-10-31", "2026-11-30", "2026-12-16"])
        self.assertEqual(d["seri"][0], eski[0])
        self.assertEqual(d["seri"][-1]["anket"], 20.0)      # Aralık anketi yok: Kasım anketi kullanılır
        self.assertEqual(len(d["tablo"]), len(m.TUFELI))

    def test_yillara_ayirma(self):
        """Bilinen bir yol geri bulunur: mevsimsiz %36 geçmiş ve iki kâğıtta da %36 başabaş; kâğıdın vadesi yaklaşınca çift değişir."""
        gun = date(2026, 12, 25)
        tufe = {date(y, a, 1): 100 * 1.36 ** ((y - 2015) + (a - 1) / 12) for y in range(2015, 2027) for a in range(1, 13) if (y, a) < (2026, 12)}
        tablo = [{"kod": k, "sabit": 36.0, "reel": 0.0} for k, _ in m.YILLAR]
        a = {date(2026, 12, 1): 24.0}, {date(2026, 12, 1): 18.0}, {date(2026, 12, 1): 30.0}
        r = m.yillara_ayir(tablo, tufe, *a, gun)
        self.assertEqual([x["yil"] for x in r["satir"]], [2027, 2028])
        for x in r["satir"]:
            self.assertAlmostEqual(x["tahvil"], 36, delta=0.3)
        self.assertEqual([x["anket"] for x in r["satir"]], [24.0, 18.0])
        self.assertEqual([x["t"] for x in r["gercek"]], ["2025-12", "2026-11"])
        self.assertEqual([x["yil"] for x in m.yillara_ayir(tablo[1:], tufe, *a, gun)["satir"]], [2028, 2029])

    def test_anket_yil(self):
        ay = {date(2027, 6, 1): 24.0}, {date(2027, 6, 1): 18.0}, {date(2027, 6, 1): 27.0}
        self.assertEqual([m.anket_yil(*ay, y) for y in (2027, 2028, 2029)], [27.0, 21.0, 18.0])

    def test_yayimlanan_dosya(self):
        d = json.loads((KOK / "data" / "makro_seriler.json").read_text(encoding="utf-8"))["tahvil_anket"]
        self.assertEqual(d["seri"][0]["t"], "2023-01-31")
        self.assertEqual(d["seri"][-1]["t"], d["gun"])
        self.assertTrue(d["tablo"])
        self.assertEqual([len(d["yillar"][k]) for k in ("gercek", "satir")], [2, 2])
        for r in d["seri"]:
            self.assertEqual(r["tahvil"] is None, r["t"] < m.IHRAC.isoformat(), r)
            self.assertIsNotNone(r["anket"])


if __name__ == "__main__":
    unittest.main()
