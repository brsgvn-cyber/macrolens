"""Veri tazeliği: her EVDS serisinin son gözlemi, son başarılı çekimi ve sıradaki yayın tarihi (2026-12-24).

site.json turkiye dışında "tazelik" anahtarına yazılır; sayfada assets/tazelik.js kart notlarını buradan üretir.
  seriler:  {kod: {son, cekildi, hata?}}     son: son gözlem tarihi; cekildi: son başarılı çekim (UTC);
                                             hata: bu serinin son çekimi başarısızsa zamanı (önceki değer korunur)
  kartlar:  {kart kimliği: [satır, ...]}     satır: {ad, son, siklik, kaynak, sonraki?, saat?, tur, cekildi?, hata?}
  tur:      resmi     TCMB Veri Yayımlama Takvimi'ndeki tarih (veya TCMB PPK takvimi)
            tahmini   takvimde yok; yalnız ay düzeyinde, önceki yayın düzeninden
            gunluk    her iş günü yayımlanan seri; sıradaki iş günü
            yok       yayın tarihi bilinmiyor (tarih yazılmaz)

Yayın takvimi EVDS'nin kendi "Veri Yayımlama Takvimi" sayfasının kullandığı uçtan okunur (içinde bulunulan yıl).
Yeni yılın takvimi yayımlanana kadar takvimdeki yayınlar da ay düzeyinde "tahmini" görünür. Takvim alınamazsa
önceki site.json'daki takvim kullanılır. Kesin tarih uydurulmaz.
"""
import json
import re
import urllib.request
from datetime import date, datetime, timedelta, timezone

TAKVIM_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/calendar/yillikYayinlar"
TR_SAAT = timezone(timedelta(hours=3))
AYLAR = {a: i for i, a in enumerate(["oca", "şub", "mar", "nis", "may", "haz", "tem", "ağu", "eyl", "eki", "kas", "ara"], 1)}

# Resmî tatiller (sıradaki iş günü hesabı). Yeni yılın dinî bayramları açıklandıkça eklenir.
SABIT_TATIL = {(1, 1), (4, 23), (5, 1), (5, 19), (7, 15), (8, 30), (10, 29)}
DINI_TATIL = {date(2027, 3, 9), date(2027, 3, 10), date(2027, 3, 11),
              date(2027, 5, 16), date(2027, 5, 17), date(2027, 5, 18), date(2027, 5, 19)}

# Seri kodu öneki -> (sıklık, EVDS takvimindeki yayın kodu, gözlem döneminden yayın ayına gecikme (ay))
# Takvim kodu, serinin kendi veri grubu değil o yayını temsil eden gruptur (ör. haftalık para-banka tabloları bie_hpbitablo2).
YAYIN = [
    ("TP.KTF", "haftalik", "bie_kt100h", None), ("TP.TRY.MT", "haftalik", "bie_kt100h", None), ("TP.USD.MT", "haftalik", "bie_kt100h", None),
    ("TP.AB.TOPLAM", "haftalik", "bie_abres2", None), ("TP.AB.C", "haftalik", "bie_abres2", None),
    ("TP.HPBITABLO", "haftalik", "bie_hpbitablo2", None), ("TP.MKNETHAR", "haftalik", "bie_yiesgyazdeg", None),
    ("TP.PKAUO", "aylik", "bie_pkauo", 0), ("TP.ENFBEK", "aylik", "bie_enfbek", 0),
    ("TP.TUKFIY2025", "aylik", "bie_tukfiy2025", 1), ("TP.GENENDEKS", "aylik", "bie_tukfiy2025", 1),
    ("TP.RK.", "aylik", "bie_rktufey", 1), ("TP.FDVY", "aylik", "bie_fdvy", 2), ("TP.PBD.", "aylik", "bie_pbtablo3", 1),
    ("TP.ODANA6", "aylik", "bie_odeayrsunum6", 2), ("TP.HARICCARIACIK", "aylik", "bie_odeayrsunum6", 2),
    ("TP.KALANVADE", "aylik", "bie_kisavadeborc", 2), ("TP.AB.B4", "aylik", "bie_ulusdovlkd", 1),
    ("TP.KB.", "aylik", "bie_kbgen", 1), ("TP.TSANAYTKVM2021", "aylik", "bie_tsanaymt2021", 2),
    ("TP.UYPUCAY", "ceyreklik", "bie_uypucay", 4), ("TP.BRUTDBDOVKOMP", "ceyreklik", "bie_brutdbsdds", 4),
    ("TP.AB.A", "gunluk", None, None), ("TP.APIFON4", "gunluk", None, None), ("TP.DK.USD", "gunluk", None, None),
    ("TP.TRT020529T18", "gunluk", None, None), ("TP.BISTTLREF", "gunluk", None, None), ("TP.SWAPTEKTAR", "gunluk", None, None),
    # EVDS takviminde olmayan yayınlar: yalnız sıklık bilinir, tarih yazılmaz
    ("TP.ITHALATBEC", "aylik", None, None), ("TP.ODEROLL", "aylik", None, None), ("TP.MEA.", "aylik", None, None),
    ("TP.BISPOLFAIZ", "aylik", None, None), ("TP.FG.B01", "aylik", None, None), ("TP.GSYIH20", "ceyreklik", None, None),
]

K = "TCMB EVDS"
KT = "TÜİK (TCMB EVDS)"
TUFE = ("TÜFE", "TP.TUKFIY2025.GENEL", KT)
USD = ("USD/TL", "TP.DK.USD.A.YTL", K)
# Kart kimliği (canvas veya tablo) -> [(satır adı, seri kodu | "@özel", kaynak)]
KARTLAR = {
    "chartTrfaiz": [("Ticari TL kredi faizi", "TP.KTF18", K), ("Politika faizi", "@ppk", "TCMB"), ("2 yıllık tahvil", "@tr2y", "doviz.com")],
    "chartPrime": [("USD kredi faizi", "TP.KTF17.USD", K), ("Fed ve Prime", "@fred", "FRED")],
    "chartEuro": [("EUR kredi faizi", "TP.KTF17.EUR", K), ("ECB mevduat faizi", "@fred", "FRED"), ("Euro Bölgesi şirket kredisi", "@ecbmir", "ECB")],
    "chartPolTufe": [("AOFM", "TP.APIFON4", K), TUFE, ("Politika faizi", "@ppk", "TCMB")],
    "chartTahvilTufe": [TUFE, ("10 yıllık tahvil", "@tr10y", "doviz.com")],
    "chartYab": [("", "TP.MKNETHAR.M7", K)],
    "chartRedk": [("Reel efektif döviz kuru", "TP.RK.T1.Y", K), USD],
    "chartRezervH": [("", "TP.AB.TOPLAM", K)],
    "chartRezervIthalat": [("İthalat", "TP.ITHALATBEC.9999", KT), ("Brüt rezerv", "TP.AB.TOPLAM", K)],
    "chartFyGsyh": [("Bütçe faiz ve vergi", "TP.KB.GID001", "Hazine ve Maliye Bakanlığı (TCMB EVDS)"), ("GSYH", "TP.GSYIH20.BY.B1GQ", KT)],
    "chartBeklenti": [("Beklentiler", "TP.ENFBEK.PKA12ENF", K), ("Piyasa Katılımcıları Anketi", "TP.PKAUO.S01.E.U", K), TUFE],
    "chartM2": [("M2", "TP.PBD.H09", K), TUFE, ("Politika faizi", "@ppk", "TCMB")],
    "chartTurev": [("", "TP.FDVY47", K)],
    "ch-bg-enf": [("Enflasyon", "TP.TUKFIY2025.GENEL", KT), ("Anket", "TP.PKAUO.S01.E.U", K), ("Politika faizi", "@ppk", "TCMB")],
    "tbl-pka": [("", "TP.PKAUO.S01.E.U", K)],
    "ch-anket-tahvil": [("Tahvil değerleri", "TP.TRT020529T18", K), ("Enflasyon beklentisi", "TP.PKAUO.S01.E.U", K), TUFE],
    "ch-tahvilanket": [("Tahvil değerleri", "TP.TRT020529T18", K), ("Enflasyon beklentisi", "TP.PKAUO.S01.E.U", K)],
    "ch-konutkart": [("", "TP.HPBITABLO6.3", K)],
    "ch-yorunge": [("", "TP.MEA.TOPLAM.TIG08", KT)],
    "ch-butceissizlik": [("Bütçe", "TP.KB.GEL001", "Hazine ve Maliye Bakanlığı (TCMB EVDS)"), ("GSYH", "TP.GSYIH20.BY.B1GQ", KT), ("İşsizlik", "TP.MEA.TOPLAM.TIG08", KT)],
    "ch-reelkur": [("İTO endeksi", "TP.FG.B01.95", "İTO (TCMB EVDS)"), TUFE, ("Dış ticaret ve reel kur", "@reelkur", "OECD ve BIS (FRED)")],
    "ch-tcmb-selale": [("", "TP.AB.A02", K)], "ch-tcmb-ndv": [("", "TP.AB.A02", K)],
    "ch-tcmb-nur": [("Analitik bilanço", "TP.AB.A02", K), ("Swap stoku", "TP.SWAPTEKTAR.TOTALSTOKALIMYONLU", K)],
    "tbl-tcmb-akis": [("Analitik bilanço", "TP.AB.A02", K), ("Brüt rezerv", "TP.AB.TOPLAM", K), ("Swap stoku", "TP.SWAPTEKTAR.TOTALSTOKALIMYONLU", K)],
    "ch-npl": [("", "TP.HPBITABLO6.55", K)],
    "ch-rk": [("Ticari TL kredi faizi", "TP.KTF18", K), TUFE, ("Beklenti", "TP.ENFBEK.PKA12ENF", K)],
    "ch-fd": [("", "TP.FDVY37", K)],
    "ch-ml": [("Kredi faizleri", "TP.KTF18", K), USD],
    "ch-mv": [("Firma mevduatı", "TP.HPBITABLO4.8", K), USD],
    # index.html panelleri: "@ad" data-stamp ya da data-panel adı, diğerleri canvas veya tablo kimliği
    "@realPath": [TUFE, ("10 yıllık tahvil", "@tr10y", "doviz.com")],
    "@implied": [("Mevduat faizleri", "TP.TRY.MT01", K), ("TLREF", "TP.BISTTLREF.ORAN", "Borsa İstanbul (TCMB EVDS)")],
    "@surprise": [TUFE, ("Anket beklentisi", "TP.PKAUO.S01.E.U", K)],
    "@carry": [USD, ("AOFM", "TP.APIFON4", K)],
    "@misery": [TUFE, ("İşsizlik", "TP.MEA.TOPLAM.TIG08", KT), ("GSYH", "TP.GSYIH20.CY.B1GQ", KT), ("Reel efektif döviz kuru", "TP.RK.T1.Y", K)],
    "@twin": [("Ödemeler dengesi", "TP.ODANA6.Q01", K), ("Bütçe", "TP.KB.GEL001", "Hazine ve Maliye Bakanlığı (TCMB EVDS)"), ("GSYH", "TP.GSYIH20.BY.B1GQ", KT)],
    "@ipgdp": [("Sanayi üretimi", "TP.TSANAYTKVM2021.BCD", KT)],
    "@fxRejim": [USD, TUFE, ("Politika faizi", "@ppk", "TCMB")],
    "bopCariChart": [("Ödemeler dengesi", "TP.ODANA6.Q01", K), ("Altın ve enerji hariç cari denge", "TP.HARICCARIACIK.K10", K)],
    "bopKopruChart": [("", "TP.ODANA6.Q01", K)], "bopFinansTablo": [("", "TP.ODANA6.Q01", K)],
    "bopCevirmeTablo": [("Dış borç çevirme oranı", "TP.ODEROLL.K1", K)], "bopDovizTablo": [("Dış borcun döviz dağılımı", "TP.BRUTDBDOVKOMP.G1", K)],
}

_basari, _hata = {}, {}


def simdi():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def kaydet(kod, son, donusmus=False):
    """Başarılı çekim. donusmus: EVDS'de sıklığı dönüştürülmüş istek; aynı serinin ham çekimi varsa onu ezmez."""
    t = son.isoformat() if hasattr(son, "isoformat") else str(son)
    onceki = _basari.get(kod)
    if onceki and (donusmus and not onceki[1] or onceki[1] == donusmus and onceki[0] >= t):
        return
    _basari[kod] = (t, donusmus)
    _hata.pop(kod, None)


def hata(kodlar):
    for k in kodlar:
        if k not in _basari:
            _hata[k] = simdi()


def takvim_cek(anahtar=None):
    """EVDS Veri Yayımlama Takvimi -> {yayın kodu: [[tarih saat, dönem], ...]} (yalnız sitede kullanılan yayınlar)."""
    kullanilan = {y[2] for y in YAYIN if y[2]}
    basliklar = {"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0", **({"key": anahtar} if anahtar else {})}
    with urllib.request.urlopen(urllib.request.Request(TAKVIM_URL, headers=basliklar), timeout=90) as r:
        d = json.loads(r.read().decode("utf-8-sig"))
    out = {}
    for x in d:
        kod = (x.get("yayinBilgi") or {}).get("veriGrubuKodu")
        if kod in kullanilan and re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", x.get("tarih") or ""):
            out.setdefault(kod, []).append([x["tarih"], x.get("donem") or ""])
    if not out:
        raise RuntimeError("takvim boş")
    return {k: sorted(v) for k, v in sorted(out.items())}


def donem_basi(donem, yayin):
    """Takvimdeki dönem metni ('51. Hafta 2026', 'Eki.26', '2026 Kasım', '3Ç - 2026') -> o dönemin gözlem tarihi (EVDS biçimi:
    haftalık Cuma, aylık ayın 1'i, çeyreklik çeyreğin ilk günü). Çeyreklikte yıl yayın tarihinden bulunur (takvimde yıl hatalı olabiliyor)."""
    s = donem.strip().lower().replace("i̇", "i")
    m = re.fullmatch(r"(\d{1,2})\. hafta (\d{4})", s)
    if m:
        try:
            return date.fromisocalendar(int(m.group(2)), int(m.group(1)), 5)
        except ValueError:
            return None
    m = re.search(r"([1-4])\s*\.?\s*(?:ç|çeyrek)", s)
    if m:
        ay = 3 * int(m.group(1)) - 2
        y = yayin.year if ay + 2 < yayin.month else yayin.year - 1
        return date(y, ay, 1)
    ay = next((i for a, i in AYLAR.items() if re.search(rf"(?:^|[^a-zçğıöşü]){a}", s)), None)
    y = re.search(r"(\d{4})", s) or re.search(r"\.(\d{2})$", s)
    if ay and y:
        yil = int(y.group(1))
        return date(yil + 2000 if yil < 100 else yil, ay, 1)
    return None


def is_gunu(d):
    return d.weekday() < 5 and (d.month, d.day) not in SABIT_TATIL and d not in DINI_TATIL


def sonraki_is_gunu(d):
    d += timedelta(days=1)
    while not is_gunu(d):
        d += timedelta(days=1)
    return d


def siradaki_gunluk(an):
    """İş günü serileri: EVDS yayını öğleden sonra; saat 15.00'ten önce bugünün yayını beklenir, sonrasında ertesi iş günü."""
    g = an.date()
    return g if is_gunu(g) and an.hour < 15 else sonraki_is_gunu(g)


def ay_ekle(d, n):
    a = d.year * 12 + d.month - 1 + n
    return date(a // 12, a % 12 + 1, 1)


def tanim(kod):
    return next((y for y in YAYIN if kod.startswith(y[0])), None)


def sonraki_yayin(kod, son, takvim, an):
    """{sonraki, saat?, tur, siklik}. son: elimizdeki son gözlem (date). Dönüş tarihi geçmişte olabilir: yayın yapılmış ama
    veri bizde yoksa sayfa bunu "siteye henüz alınmadı" olarak gösterir."""
    t = tanim(kod)
    if not t:
        return {"tur": "yok", "siklik": None}
    _, siklik, yayin, gecikme = t
    if siklik == "gunluk":
        return {"sonraki": siradaki_gunluk(an).isoformat(), "tur": "gunluk", "siklik": siklik}
    for zaman, donem in (takvim or {}).get(yayin, []):
        g = date.fromisoformat(zaman[:10])
        d = donem_basi(donem, g)
        if d and d > son:
            return {"sonraki": zaman[:10], "saat": zaman[11:], "tur": "resmi", "siklik": siklik}
    if siklik == "haftalik" and yayin:   # takvim bitti (yeni yıl): hafta düzeni sabit, gün tahmini
        g = son + timedelta(days=13)     # sonraki Cuma'yı izleyen Perşembe
        return {"sonraki": g.isoformat(), "tur": "tahmini", "siklik": siklik}
    if gecikme is not None:
        adim = 3 if siklik == "ceyreklik" else 1
        return {"sonraki": ay_ekle(son, adim + gecikme).isoformat()[:7], "tur": "tahmini", "siklik": siklik}
    return {"tur": "yok", "siklik": siklik}


def derle(out, eski, anahtar=None, an=None):
    """out: yeni site.json içeriği (yalnız okunur), eski: önceki site.json. Dönüş: site.json 'tazelik' değeri."""
    an = an or datetime.now(TR_SAAT)
    onceki = (eski or {}).get("tazelik") or {}
    try:
        takvim, takvim_zamani = takvim_cek(anahtar), simdi()
    except Exception as e:  # noqa: BLE001
        print(f"tazelik: yayın takvimi alınamadı, önceki kullanılıyor ({e})")
        takvim, takvim_zamani = onceki.get("takvim") or {}, onceki.get("takvim_cekildi")
    seriler = {k: dict(v) for k, v in (onceki.get("seriler") or {}).items()}
    for k, z in _hata.items():
        if k in seriler:
            seriler[k]["hata"] = z
    for k, (t, _) in _basari.items():
        if tanim(k):
            seriler[k] = {"son": t, "cekildi": simdi()}

    tr = out.get("turkiye") or {}
    ppk = (out.get("merkez_bankalari") or {}).get("TCMB") or {}

    def ozel(ad):
        gunluk = {"tur": "gunluk", "siklik": "gunluk", "sonraki": siradaki_gunluk(an).isoformat()}
        if ad == "@ppk" and ppk.get("karar_tarihi"):
            s = ppk.get("sonraki_toplanti")
            return {"son": ppk["karar_tarihi"], "siklik": "karar", **({"sonraki": s, "tur": "resmi"} if s else {"tur": "yok"})}
        if ad in ("@tr2y", "@tr10y"):
            v = tr.get("tr_" + ad[3:]) or {}
            return {"son": v["tarih"], **gunluk} if v.get("tarih") else None
        if ad == "@fred":
            return {"siklik": "gunluk", "tur": "yok"}
        return {"siklik": "aylik", "tur": "yok"}

    kartlar = {}
    for kart, satirlar in KARTLAR.items():
        cikti = []
        for ad, kod, kaynak in satirlar:
            if kod.startswith("@"):
                b = ozel(kod)
            elif kod in seriler:
                s = seriler[kod]
                b = {**s, **sonraki_yayin(kod, date.fromisoformat(s["son"]), takvim, an)}
            else:
                b = None
            if b:
                cikti.append({"ad": ad, "kaynak": kaynak, **b})
        # En az bir EVDS satırı olmayan kart yazılmaz
        if any(not kod.startswith("@") and kod in seriler for _, kod, _ in satirlar):
            kartlar[kart] = cikti
    return {"uretim": simdi(), "takvim_kaynak": "TCMB EVDS Veri Yayımlama Takvimi", "takvim_cekildi": takvim_zamani,
            "takvim": {k: [x for x in v if x[0][:10] >= (an.date() - timedelta(days=100)).isoformat()] for k, v in takvim.items()},
            "seriler": dict(sorted(seriler.items())), "kartlar": kartlar}
