#!/usr/bin/env python3
"""Tahvillerin ima ettiği enflasyon ile TCMB Piyasa Katılımcıları Anketi makası (2026-12-27): data/tahvil_anket.json.

Tahvil: TÜFE'li TRT020529T18 ile aynı vadeye getirilmiş sabit kuponlu getiriden başabaş enflasyon, (1 + sabit) / (1 + reel) - 1.
  Fiyatlar EVDS bie_pydibs (DİBS gösterge niteliğindeki değerler), her ayın son günü. Reel getiri, fiyat referans endeks
  oranına (3 ay gecikmeli TÜFE, gün bazında ara değer) bölünerek bulunur. Sabit getiri, vadenin iki yanındaki en yakın
  sabit kuponlu tahvilden vadeye göre doğrusal ara değerdir. Kâğıt 8 Mayıs 2024'te ihraç edildi; öncesi boş (null) kalır.
Anket: 12 ay (ilk yıl) ve 24 ay (kalan süre) sonrası TÜFE beklentisinin vadeye kadar yıllık bileşik ortalaması.
Tablo: 'tablo' bölümü elle girilir ve korunur (Borsa İstanbul işlemleri; EVDS'de yoktur). Tablo gününün ayında grafik
  noktası tablodaki getirilerden hesaplanır; böylece grafik ucu ile tablo aynı değeri gösterir.
Kullanım: python3 scripts/tahvil_anket.py   (günlük akışa bağlı değildir; tablo ile birlikte yenilenir)
"""
import json
import sys
from calendar import monthrange
from datetime import date, timedelta
from pathlib import Path

CIKTI = Path(__file__).resolve().parent.parent / "data" / "tahvil_anket.json"
KAGIT, IHRAC, VADE = "TRT020529T18", date(2024, 5, 8), date(2029, 5, 2)
SABIT = {"TRT081128T15": date(2028, 11, 8), "TRT120929T12": date(2029, 9, 12), "TRT131130T14": date(2030, 11, 13)}
A12, A24 = "TP.PKAUO.S01.E.U", "TP.PKAUO.S01.F.U"
TUFE_ESKI, TUFE_YENI = "TP.FG.J0", "TP.TUKFIY2025.GENEL"
BASLANGIC = date(2023, 1, 1)


def referans_endeks(tufe, t):
    """Hazine referans endeksi: üç ay önceki TÜFE'den iki ay öncekine, ayın gününe göre doğrusal."""
    def ay(n):
        k = t.year * 12 + t.month - 1 + n
        return tufe[date(k // 12, k % 12 + 1, 1)]
    return ay(-3) + (t.day - 1) / monthrange(t.year, t.month)[1] * (ay(-2) - ay(-3))


def getiri(fiyat, kupon, vade, t):
    """Yıllık bileşik vadeye kadar getiri (%). Kupon altı aylık (182 gün), 100 nominal için."""
    akis, d = [], vade
    while d > t:
        akis.append(((d - t).days / 365, kupon + (100 if d == vade else 0)))
        d -= timedelta(days=182)
    alt, ust = -0.9, 3.0
    for _ in range(80):
        r = (alt + ust) / 2
        if sum(c / (1 + r) ** y for y, c in akis) > fiyat:
            alt = r
        else:
            ust = r
    return r * 100


def ara_deger(noktalar, vade):
    """[(vade, getiri)] içinden vadenin iki yanındaki en yakın noktalarla doğrusal ara değer."""
    once = max(p for p in noktalar if p[0] <= vade)
    sonra = min(p for p in noktalar if p[0] >= vade)
    if once[0] == sonra[0]:
        return once[1]
    return once[1] + (sonra[1] - once[1]) * (vade - once[0]).days / (sonra[0] - once[0]).days


def basabas(sabit, reel):
    return ((1 + sabit / 100) / (1 + reel / 100) - 1) * 100


def anket_ortalama(a12, a24, t, vade=VADE):
    n = (vade - t).days / 365
    if n <= 1:
        return a12
    return (((1 + a12 / 100) * (1 + a24 / 100) ** (n - 1)) ** (1 / n) - 1) * 100


def cek(bugun):
    import build_site_data as b

    def seri(kod, bas, parcali=False):
        d = b.evds_parcali(kod, bas) if parcali else (b.evds_cek([kod], bas) or {}).get(kod)
        if not d:
            raise RuntimeError(f"{kod} alınamadı")
        return dict(d)
    fiyat = {k: seri(f"TP.{k}", IHRAC, True) for k in (KAGIT, *SABIT)}
    kupon = {k: next(iter(seri(f"TP.{k}.ORAN", bugun - timedelta(days=30)).values())) for k in (KAGIT, *SABIT)}
    eski, yeni = seri(TUFE_ESKI, date(2024, 1, 1)), seri(TUFE_YENI, date(2025, 1, 1))
    ortak = max(set(eski) & set(yeni))
    tufe = {**{t: v * eski[ortak] / yeni[ortak] for t, v in yeni.items()}, **eski}
    return fiyat, kupon, tufe, seri(A12, BASLANGIC), seri(A24, BASLANGIC)


def hesapla(fiyat, kupon, tufe, a12, a24, tablo, tablo_tarih):
    tablo_gun = date.fromisoformat(tablo_tarih)
    kagit = next(r for r in tablo if r["kod"] == KAGIT)
    seri = []
    for ay in sorted(set(a12) & set(a24)):
        if (ay.year, ay.month) > (tablo_gun.year, tablo_gun.month):
            break                                   # grafik tablo gününde biter; ikisi birlikte yenilenir
        t = ay.replace(day=monthrange(ay.year, ay.month)[1])
        sabit = reel = None
        if (ay.year, ay.month) == (tablo_gun.year, tablo_gun.month):
            t, sabit, reel = tablo_gun, kagit["sabit"], kagit["reel"]
        elif t >= IHRAC:
            reel = getiri(fiyat[KAGIT][t] * referans_endeks(tufe, IHRAC) / referans_endeks(tufe, t), kupon[KAGIT], VADE, t)
            sabit = ara_deger([(v, getiri(fiyat[k][t], kupon[k], v, t)) for k, v in SABIT.items() if t in fiyat[k]], VADE)
        y = lambda x: None if x is None else round(x, 2)
        seri.append({"t": t.isoformat(), "sabit": y(sabit), "reel": y(reel),
                     "tahvil": None if sabit is None else y(basabas(sabit, reel)), "anket": y(anket_ortalama(a12[ay], a24[ay], t))})
    return seri


def main():
    eski = json.loads(CIKTI.read_text(encoding="utf-8"))
    seri = hesapla(*cek(date.today()), eski["tablo"], eski["tablo_tarih"])
    out = {**eski, "kagit": KAGIT, "ihrac": IHRAC.isoformat(), "vade": VADE.isoformat(), "seri": seri}
    satir = lambda x: json.dumps(x, ensure_ascii=False)
    govde = ",\n".join(f' "{k}": ' + ("[\n  " + ",\n  ".join(map(satir, v)) + "\n ]" if isinstance(v, list) else satir(v)) for k, v in out.items())
    CIKTI.write_text("{\n" + govde + "\n}\n", encoding="utf-8")
    print("yazıldı", CIKTI.name, len(seri), "ay, son:", seri[-1])


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()
