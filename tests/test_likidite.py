"""Likidite ve finansal koşullar: büyüme, reel faiz, standart puan, ağırlık ve yön, rezerv, çeyrek eşleşmesi, eksik veri ve otomatik güncelleme."""
import json
import math
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
import build_site_data as b  # noqa: E402
import likidite as lk  # noqa: E402
import makro_seriler as m  # noqa: E402

P = ("2024-01", "2024-06")
AY6 = lk.aylar(*P)


def haftalar(n, f, bas=date(2023, 1, 6)):
    return [(bas + timedelta(days=7 * i), f(i)) for i in range(n)]


class Hesaplar(unittest.TestCase):
    def test_reel_buyume_ve_reel_faiz(self):
        self.assertAlmostEqual(lk.reel_buyume(30, 30), 0)
        self.assertAlmostEqual(lk.reel_buyume(20, 50), -20)
        self.assertAlmostEqual(lk.reel_faiz(36, 24.11), (1.36 / 1.2411 - 1) * 100)
        self.assertIsNone(lk.reel_buyume(None, 10))

    def test_yillik_ayni_haftayla_karsilastirir(self):
        s = haftalar(60, lambda i: 100 + i)
        self.assertAlmostEqual(lk.yillik(s)["2024-02"], (s[59][1] / s[7][1] - 1) * 100)   # ay bitmemiş: 23 Şubat, bir yıl önceki 24 Şubat
        self.assertNotIn("2023-12", lk.yillik(s))

    def test_kur_etkisiz(self):
        # Döviz tutarı sabit, kur iki katı: kur etkisinden arındırılmış büyüme sıfırdır
        tl = haftalar(53, lambda i: 100.0)
        usd = {t: (10 * (1 + i / 52), 1 + i / 52) for i, (t, _) in enumerate(tl)}
        self.assertAlmostEqual(lk.kur_etkisiz(tl, usd)["2024-01"], 0)

    def test_oynaklik(self):
        kur, t = [(date(2023, 12, 31), 1.0)], date(2024, 1, 1)
        for i in range(12):
            kur.append((t + timedelta(days=i), kur[-1][1] * math.exp(0.01 if i % 2 else -0.01)))
        self.assertAlmostEqual(lk.oynaklik(kur)["2024-01"], math.sqrt(12 / 11))
        self.assertEqual(lk.oynaklik(kur[:6]), {})

    def test_politika_gun_agirlikli(self):
        d = [("2025-01-01", 38.0), ("2026-10-23", 36.0)]
        self.assertAlmostEqual(lk.politika_ort([("2025-01-01", 37.0), d[1]], "2026-10", date(2026, 12, 1)), (22 * 37 + 9 * 36) / 31)

    def test_ceyrek_ayni_doneme_bakar(self):
        g = [(date(y, a, 1), v) for y, v in ((2023, 100.0), (2024, 150.0)) for a in (1, 4, 7, 10)]
        k = haftalar(104, lambda i: 200.0 if i < 52 else 260.0)
        r = {x["c"]: x for x in lk.ceyrekler(g, k)}
        self.assertAlmostEqual(r["2024-Ç3"]["gsyh"], 50)
        self.assertAlmostEqual(r["2024-Ç3"]["kredi"], 30)
        self.assertAlmostEqual(r["2024-Ç3"]["fark"], -20)
        self.assertAlmostEqual(r["2024-Ç3"]["oran"], 260 / 550 * 100)


class Endeks(unittest.TestCase):
    def bilesen(self, **ek):
        x = dict(zip(AY6, (1.0, 3, 2, 5, 4, 6)))
        sabit = {k: dict(zip(AY6, (2.0, 1, 3, 1, 2, 3))) for k in lk.AGIRLIK_FKE}
        return {**sabit, **{k: {a: v * x[a] for a in AY6} for k, v in ek.items()}}

    def test_agirliklar(self):
        for w in (lk.AGIRLIK_FKE, lk.AGIRLIK_FKE_CDSSIZ, lk.AGIRLIK_LIKIDITE):
            self.assertAlmostEqual(sum(abs(v) for v in w.values()), 1)
        self.assertEqual({k: round(v * 0.8, 9) for k, v in lk.AGIRLIK_FKE_CDSSIZ.items()} | {"cds": 0.20}, lk.AGIRLIK_FKE)
        self.assertEqual(lk.AGIRLIK_FKE_CDSSIZ, {"reel_faiz": 0.30, "marj": 0.25, "reel_kredi": -0.25, "oynaklik": 0.20})

    def test_yeniden_standart_ve_katki_toplami(self):
        e = lk.endeks(self.bilesen(reel_faiz=1), lk.AGIRLIK_FKE, P)
        v = [e[a]["v"] for a in AY6]
        self.assertAlmostEqual(sum(v), 0)
        self.assertAlmostEqual(math.sqrt(sum(x * x for x in v) / 5), 1)
        for a in AY6:
            self.assertAlmostEqual(sum(e[a]["katki"].values()), e[a]["v"])

    def test_yonler(self):
        for k, isaret in (("reel_faiz", 1), ("marj", 1), ("reel_kredi", -1), ("oynaklik", 1), ("cds", 1)):
            B = self.bilesen()
            B[k] = dict(zip(AY6, (1.0, 2, 3, 4, 5, 6)))
            c = [x["katki"][k] for x in lk.endeks(B, lk.AGIRLIK_FKE, P).values()]
            self.assertGreater((c[-1] - c[0]) * isaret, 0, k)

    def test_eksik_bilesende_endeks_yok(self):
        B = self.bilesen()
        for k in B:
            B[k]["2024-07"] = 2.0
        B["marj"]["2024-07"] = None
        self.assertNotIn("2024-07", lk.endeks(B, lk.AGIRLIK_FKE, P))
        B["marj"]["2024-03"] = None
        with self.assertRaises(RuntimeError):
            lk.endeks(B, lk.AGIRLIK_FKE, P)

    def test_referans_24_ay(self):
        self.assertEqual(len(lk.aylar(*lk.REFERANS)), 24)

    def test_matris(self):
        self.assertEqual(lk.matris(0.5, -0.5), "likidite_azaliyor_siki")
        self.assertEqual(lk.matris(-0.5, 0.5), "likidite_artiyor_gevsek")
        self.assertEqual(lk.matris(0.01, -0.02), "likidite_azaliyor_siki")   # küçük değişimde de bölge işaretlenir
        self.assertIsNone(lk.matris(None, 0.5))


class Rezerv(unittest.TestCase):
    def test_kalibrasyon_gunu_ve_swap_bir_kez_dusulur(self):
        ham0, stok0 = lk.KALIBRASYON_HAM
        with tempfile.TemporaryDirectory() as k:
            yol = Path(k) / "n.csv"
            yol.write_text(f"tarih;ham_net_milyar_usd;swap_stoku_milyar_usd\n2026-11-13;{ham0};{stok0}\n2026-11-14;{ham0};{stok0 - 5}\n", encoding="utf-8")
            r = lk.net_arsiv(b.KALIBRASYON, yol)
        self.assertAlmostEqual(r[0]["net"], b.KALIBRASYON["net_rezerv"])
        self.assertAlmostEqual(r[0]["swap_haric"], b.KALIBRASYON["swap_haric_net_rezerv"])
        self.assertAlmostEqual(r[1]["swap_haric"], r[0]["swap_haric"] - 5)

    def test_kalibrasyon_degisirse_ham_deger_de_guncellenmeli(self):
        self.assertEqual(b.KALIBRASYON["tarih"], date(2026, 11, 13))


class Dosya(unittest.TestCase):
    """Üretilen data/makro_seriler.json "likidite"."""
    @classmethod
    def setUpClass(cls):
        cls.d = json.loads(m.CIKTI.read_text(encoding="utf-8"))["likidite"]

    def test_tutarlilik(self):
        for x in self.d["aylik"]:
            if x["fke"] is not None:
                self.assertAlmostEqual(sum(x["katki"].values()), x["fke"], delta=0.003)
                self.assertAlmostEqual(lk.reel_buyume(x["m2_y"], x["tufe"]), x["m2_r"], delta=0.01)
                self.assertAlmostEqual(x["tic"] - x["mevf"], x["marj"], delta=0.002)
            if x["cds"] is not None:
                self.assertTrue(50 < x["cds"] < 1500)   # baz puan
            if None not in (x["brut"], x["doviz"], x["altin"]):
                self.assertAlmostEqual(x["brut"], x["doviz"] + x["altin"], delta=0.1)

    def test_tufe_yoksa_reel_seri_ve_endeks_bos(self):
        for x in self.d["aylik"]:
            if x["a"] > self.d["son"]["tufe"]:
                self.assertEqual([x[k] for k in ("m2_r", "kr_r", "fke", "lik", "m2r")], [None] * 5)

    def test_endeks_referans_penceresinde(self):
        dolu = [x["a"] for x in self.d["aylik"] if x["fke"] is not None]
        self.assertEqual(self.d["model"]["referans"], list(lk.REFERANS))
        self.assertEqual(dolu[:24], lk.aylar(*lk.REFERANS))   # pencerenin 24 ayı eksiksiz, öncesi yayımlanmaz
        v = [x["fke"] for x in self.d["aylik"] if x["fke"] is not None][:24]
        self.assertAlmostEqual(sum(v) / 24, 0, delta=0.01)

    def test_metin_dili(self):
        t = " ".join(self.d["yorum"] + [x["sonuc"] + x["neden"] for x in self.d["durum"]])
        for yasak in ("—", "→", "~", "TRY", " nan", "None", "olacak", "bekleniyor"):
            self.assertNotIn(yasak, t)


class Guncelleme(unittest.TestCase):
    ONCE = {"son": {"tufe": "2026-11", "fonlama": "2026-12-25", "net": "2026-12-24", "m": "2026-12-18"}}

    def calistir(self, **k):
        with tempfile.TemporaryDirectory() as kl:
            yol = Path(kl) / "m.json"
            yol.write_text(json.dumps({"barro": [], "likidite": self.ONCE}), encoding="utf-8")
            hata = {"side_effect": RuntimeError("ağ")}
            with mock.patch.object(m, "CIKTI", yol), mock.patch.object(m, "likidite", **k), mock.patch.object(m, "konut_kart", **hata), \
                    mock.patch.object(m, "beklenti_gercek", **hata), mock.patch.object(m, "tahvil_anket", **hata), mock.patch.object(m, "cek", **hata):
                with self.assertRaises(RuntimeError):
                    m.guncelle({})
            return json.loads(yol.read_text(encoding="utf-8"))["likidite"]

    def test_hata_olursa_son_gecerli_veri_ve_uyari(self):
        r = self.calistir(side_effect=RuntimeError("EVDS serisi alınamadı"))
        self.assertEqual(r["son"], self.ONCE["son"])
        self.assertIn("alınamadı", r["hata"])

    def test_yeni_veri_yazilir_uyari_kalkar(self):
        yeni = {"son": {**self.ONCE["son"], "net": "2026-12-25"}}
        self.assertEqual(self.calistir(return_value=yeni), yeni)


if __name__ == "__main__":
    unittest.main()
