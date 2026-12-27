#!/usr/bin/env python3
"""Tahvillerin ima ettiği enflasyon ile TCMB Piyasa Katılımcıları Anketi makası (2026-12-27).
Çıktı data/makro_seriler.json "tahvil_anket"; makro_seriler.guncelle() sabah ve gün içi akışta çağırır.

Tahvil: TÜFE'li kâğıt ile aynı vadeye getirilmiş sabit kuponlu getiriden başabaş enflasyon, (1 + sabit) / (1 + reel) - 1.
  Fiyatlar EVDS bie_pydibs (DİBS gösterge niteliğindeki değerler). Reel getiri, fiyat referans endeks oranına (3 ay
  gecikmeli TÜFE, gün bazında ara değer) bölünerek bulunur. Sabit getiri, vadenin iki yanındaki en yakın sabit kuponlu
  tahvilden vadeye göre doğrusal ara değerdir. Grafik kâğıdı 8 Mayıs 2024'te ihraç edildi; öncesi boş (null) kalır.
Anket: 12 ay (ilk yıl) ve 24 ay (kalan süre) sonrası TÜFE beklentisinin vadeye kadar yıllık bileşik ortalaması.
Seri ay sonlarıdır; içinde bulunulan ayda son iş günü. O ayın anketi yayımlanana kadar önceki anket kullanılır.
Yıllar ("yillar", ch-anket-tahvil kartı): iki TÜFE'li kâğıdın vadeye kadarki toplam enflasyonu takvim yıllarına ayrılır.
  Yayımlanmış son TÜFE'den sonra aylık artış = sabit hız + mevsim etkisi (son on tam yılın ortalaması). İlk kâğıt ilk
  yılın hızını, ikinci kâğıt kalan sürenin hızını verir. İlk kâğıdın vadesi yaklaşınca sıradaki kâğıt çiftine geçilir.
  Anket: yıl sonuna kalan aya göre yıl sonu, 12 ay ve 24 ay sonrası beklentisi; aradaki aylar doğrusal ara değer.
Tamamlanan aylar dosyada saklanır; her çalışmada yalnız önceki ay ve bu ay yeniden hesaplanır.
"""
from calendar import monthrange
from datetime import date, timedelta
from math import exp, log

KAGIT, VADE = "TRT020529T18", date(2029, 5, 2)          # grafikteki kâğıt
TUFELI = {"TRT180827T19": (date(2024, 8, 21), date(2027, 8, 18)), "TRT151227T16": (date(2024, 12, 18), date(2027, 12, 15)),
          KAGIT: (date(2024, 5, 8), VADE), "TRT080530T27": (date(2026, 5, 13), date(2030, 5, 8))}   # (ihraç, vade)
IHRAC = TUFELI[KAGIT][0]
SABIT = {"TRT110827T16": date(2027, 8, 11), "TRT150927T11": date(2027, 9, 15), "TRT131027T36": date(2027, 10, 13),
         "TRT160228T16": date(2028, 2, 16), "TRT081128T15": date(2028, 11, 8), "TRT120929T12": date(2029, 9, 12),
         "TRT100730T13": date(2030, 7, 10), "TRT131130T14": date(2030, 11, 13)}
A12, A24, AYS = "TP.PKAUO.S01.E.U", "TP.PKAUO.S01.F.U", "TP.PKAUO.S01.D.U"   # 12 ay, 24 ay, cari yıl sonu
YILLAR = [("TRT151227T16", 2027), (KAGIT, 2028), ("TRT080530T27", 2029)]   # yılın oranını belirleyen kâğıt
MEVSIM_YIL = 10
TUFE_ESKI, TUFE_YENI = "TP.FG.J0", "TP.TUKFIY2025.GENEL"
BASLANGIC = date(2023, 1, 1)
EN_KISA = 60                                             # vadesine bundan az gün kalan kâğıtta getiri hesaplanmaz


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


def yuvarla(x):
    return None if x is None else round(x, 2)


def son_is_gunu(t):
    while t.weekday() > 4:
        t -= timedelta(days=1)
    return t


def getiriler(kod, fiyat, kupon, tufe, t):
    """(sabit, reel) %: TÜFE'li kâğıdın reel getirisi ve aynı vadedeki sabit getiri. Hesaplanamıyorsa None."""
    ihrac, vade = TUFELI[kod]
    if t not in fiyat.get(kod, {}) or (vade - t).days < EN_KISA:
        return None
    egri = [(v, getiri(fiyat[k][t], kupon[k], v, t)) for k, v in SABIT.items() if t in fiyat.get(k, {}) and (v - t).days >= EN_KISA]
    if not any(v <= vade for v, _ in egri) or not any(v >= vade for v, _ in egri):
        return None
    reel = getiri(fiyat[kod][t] * referans_endeks(tufe, ihrac) / referans_endeks(tufe, t), kupon[kod], vade, t)
    return ara_deger(egri, vade), reel


def ay_no(t):
    return t.year * 12 + t.month - 1


def mevsim(ltufe):
    """Aylık log TÜFE artışının kendi yılının ortalamasından sapması, son on tam takvim yılının ortalaması (toplamı sıfır)."""
    son_yil = (max(ltufe) + 1) // 12 - 1
    s = [sum(ltufe[y * 12 + m] - ltufe[y * 12 + m - 1] - (ltufe[y * 12 + 11] - ltufe[y * 12 - 1]) / 12
             for y in range(son_yil - MEVSIM_YIL + 1, son_yil + 1)) / MEVSIM_YIL for m in range(12)]
    return [x - sum(s) / 12 for x in s]


def anket_yil(a12, a24, ays, yil):
    """Son anketten, o yılın aralık ayındaki yıllık enflasyon beklentisi."""
    ay = max(set(a12) & set(a24))
    k = yil * 12 + 11 - ay_no(ay)
    if k < 12:
        return ays[ay]
    pay = min(k - 12, 12) / 12
    return a12[ay] * (1 - pay) + a24[ay] * pay


def yillara_ayir(tablo, tufe, a12, a24, ays, gun):
    """Gerçekleşen iki nokta ve tahvillerle anketin sonraki iki yıl için dediği yıl sonu enflasyonu."""
    getiri_ = {r["kod"]: r for r in tablo}
    cift = next(((x, y) for x, y in zip(YILLAR, YILLAR[1:]) if x[0] in getiri_ and y[0] in getiri_), None)
    if not cift:
        raise RuntimeError("yıllara ayırmak için iki TÜFE'li kâğıt yok")
    l = {ay_no(t): log(v) for t, v in tufe.items()}
    son, s = max(l), mevsim(l)
    ilk_yil = cift[0][1]

    def ref(hizlar, vade):
        """Verilen aylık hızlarla vadedeki referans endeks."""
        def duzey(k):
            return l[k] if k <= son else l[son] + sum(hizlar[i > ilk_yil * 12 + 11] + s[i % 12] for i in range(son + 1, k + 1))
        k, w = ay_no(vade), (vade.day - 1) / monthrange(vade.year, vade.month)[1]
        return exp(duzey(k - 3)) * (1 - w) + exp(duzey(k - 2)) * w

    hizlar, satir = [], []
    for kod, yil in cift:
        vade, r = TUFELI[kod][1], getiri_[kod]
        hedef = referans_endeks(tufe, gun) * (1 + basabas(r["sabit"], r["reel"]) / 100) ** ((vade - gun).days / 365)
        alt, ust = -0.05, 0.2
        for _ in range(60):
            g = (alt + ust) / 2
            if ref((hizlar + [g, g])[:2], vade) < hedef:
                alt = g
            else:
                ust = g
        hizlar.append(g)
        satir.append({"yil": yil, "kod": kod, "vade": vade.isoformat()[:7], "tahvil": yuvarla((exp(12 * g) - 1) * 100), "anket": yuvarla(anket_yil(a12, a24, ays, yil))})
    yillik = lambda k: yuvarla((exp(l[k] - l[k - 12]) - 1) * 100)  # noqa: E731
    onceki_aralik = (son // 12) * 12 - 1
    return {"gercek": [{"t": f"{k // 12}-{k % 12 + 1:02d}", "v": yillik(k)} for k in (onceki_aralik, son)], "satir": satir}


def hesapla(fiyat, kupon, tufe, a12, a24, ays, gun, saklanan=()):
    """saklanan: önceki dosyadan aynen alınan ay satırları (sırayla, kesintisiz)."""
    seri = list(saklanan)
    ay = date.fromisoformat(seri[-1]["t"]).replace(day=1) if seri else BASLANGIC - timedelta(days=1)
    anket_ay = sorted(set(a12) & set(a24))
    while True:
        ay = (ay + timedelta(days=32)).replace(day=1) if seri else BASLANGIC
        if ay > gun:
            break
        t = min(ay.replace(day=monthrange(ay.year, ay.month)[1]), gun)
        g = getiriler(KAGIT, fiyat, kupon, tufe, t) if t >= IHRAC else None
        if t >= IHRAC and not g:
            raise RuntimeError(f"{KAGIT} {t}: getiri hesaplanamadı")
        m = [x for x in anket_ay if x <= ay][-1]
        seri.append({"t": t.isoformat(), "tahvil": yuvarla(basabas(*g)) if g else None, "anket": yuvarla(anket_ortalama(a12[m], a24[m], t))})
    tablo = []
    for kod, (_, vade) in TUFELI.items():
        g = getiriler(kod, fiyat, kupon, tufe, gun)
        if g:
            tablo.append({"kod": kod, "vade": vade.isoformat()[:7], "sabit": yuvarla(g[0]), "reel": yuvarla(g[1]), "enflasyon": yuvarla(basabas(*g))})
    return {"gun": gun.isoformat(), "seri": seri, "tablo": tablo, "yillar": yillara_ayir(tablo, tufe, a12, a24, ays, gun)}


def son_gozlem(fiyat, kupon, tufe, gun):
    """Tablodaki bütün kâğıtların hesaplanabildiği son iş günü (bugünün değeri henüz yayımlanmamış olabilir)."""
    for n in range(15):
        t = gun - timedelta(days=n)
        kodlar = [k for k, (i, v) in TUFELI.items() if i <= t and (v - t).days >= EN_KISA]
        if t.weekday() < 5 and KAGIT in kodlar and all(getiriler(k, fiyat, kupon, tufe, t) for k in kodlar):
            return t
    raise RuntimeError("son 15 günde hesaplanabilen iş günü yok")


def veri(onceki=None, bugun=None):
    import build_site_data as b
    gun = son_is_gunu(bugun or date.today())
    onceki_ay = (gun.replace(day=1) - timedelta(days=1)).replace(day=1)
    # Önceki aydan eskisi saklanır; dosyada boşluk varsa boşluktan itibaren yeniden hesaplanır
    saklanan = [r for r in (onceki or {}).get("seri", []) if r["t"] < onceki_ay.isoformat()]
    bas = max(IHRAC, (date.fromisoformat(saklanan[-1]["t"]) + timedelta(days=1)) if saklanan else IHRAC)

    def seri(kodlar, a, bit=None):
        """Birden çok seri, en çok 300 günlük parçalarla (EVDS yanıt sınırı)."""
        top, bit = {k: {} for k in kodlar}, bit or gun
        while a <= bit:
            d = b.evds_cek(kodlar, a, bit=min(bit, a + timedelta(days=300)))
            if not d:
                raise RuntimeError(f"{kodlar[0]} ve diğerleri alınamadı")
            for k in kodlar:
                top[k].update(dict(d[k]))
            a += timedelta(days=301)
        return top
    kodlar = [k for k, (_, v) in TUFELI.items() if v > gun] + [k for k, v in SABIT.items() if v > gun]
    fiyat, kupon = {}, {}
    for i in range(0, len(kodlar), 4):
        grup = kodlar[i:i + 4]
        fiyat.update({k[3:]: v for k, v in seri([f"TP.{k}" for k in grup], bas).items()})
        for k, v in seri([f"TP.{k}.ORAN" for k in grup], gun - timedelta(days=14)).items():
            if v:
                kupon[k[3:-5]] = v[max(v)]
    fiyat = {k: v for k, v in fiyat.items() if k in kupon}
    eski = {}
    for y in range(gun.year - MEVSIM_YIL - 2, 2026, 5):   # aylık seri: beş yıllık parçalar
        d = b.evds_cek([TUFE_ESKI], date(y, 1, 1), bit=min(date(y + 4, 12, 1), date(2026, 1, 1)))
        if not d:
            raise RuntimeError(f"{TUFE_ESKI} alınamadı")
        eski.update(dict(d[TUFE_ESKI]))
    yeni = seri([TUFE_YENI], date(2025, 1, 1))[TUFE_YENI]
    ortak = max(set(eski) & set(yeni))
    tufe = {**{t: v * eski[ortak] / yeni[ortak] for t, v in yeni.items()}, **eski}
    a = seri([A12, A24, AYS], BASLANGIC if not saklanan else onceki_ay - timedelta(days=62))
    return hesapla(fiyat, kupon, tufe, a[A12], a[A24], a[AYS], son_gozlem(fiyat, kupon, tufe, gun), saklanan)
