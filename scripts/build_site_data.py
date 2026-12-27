#!/usr/bin/env python3
"""MacroLenz Research web sitesi için Türkiye veri dosyasını (data/site.json) üretir.

Kaynak: macrolenz-os deposunun günlük ve haftalık çıktıları; ek olarak TCMB EVDS'den kredi faizleri
(TP.KTF17.USD, TP.KTF17.EUR, TP.KTF18), yıllık TÜFE (TP.FG.J0, TP.TUKFIY2025.GENEL), 12 ay sonrası
TÜFE beklentileri (TP.ENFBEK.*), firmaların türev pozisyonu (TP.FDVY47, TP.FDVY50), brüt rezerv
(TP.AB.TOPLAM), ithalat (TP.ITHALATBEC.9999) ve net rezerv hesabı için analitik bilanço ve swap
serileri. EVDS anahtarını bulut ortamının network secret ayarı ekler; çekim başarısız olursa mevcut
data/site.json'daki son değer korunur.

Kullanım:
    python3 scripts/build_site_data.py --os ../macrolenz-os [--cikti data/site.json]

    python3 scripts/build_site_data.py --yalniz-evds
        Gün içi güncelleme (2026-12-24, .github/workflows/evds.yml): macrolenz-os olmadan yalnız EVDS kaynaklı bölümleri
        yeniler; macrolenz-os'tan gelen değerler (CDS, tahvil, karar tablosu) site.json'daki haliyle kalır.
        Yeni gözlem yoksa site.json değiştirilmez. ZihniSinir sinyali, carry ve eurobond bu kipte üretilmez.

EVDS erişimi: bulut ortamında anahtarı network secret ekler; GitHub Actions'ta EVDS_API_KEY ortam değişkeni istek
başlığında (key) gönderilir, adrese veya günlüğe yazılmaz.

Kurallar (macrolenz-os CLAUDE.md Bölüm 2):
  - Yalnız gerçekleşmiş, kaynaklı ve tarihli değerler yazılır. İleriye dönük seviye yazılmaz.
  - Bulunamayan veri dosyaya hiç yazılmaz (sitede o kutu gizlenir); tahminle doldurulmaz.
  - JSON UTF-8, ensure_ascii=False.
"""
import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


def sayi(metin):
    """'36,00' veya '3,75-4,00' gibi metinden ilk sayıyı (üst sınır için son sayıyı) döndürür."""
    if metin is None:
        return None
    parcalar = re.findall(r"\d+(?:[.,]\d+)?", str(metin))
    if not parcalar:
        return None
    return float(parcalar[-1].replace(",", "."))


def oku_json(yol):
    try:
        return json.loads(Path(yol).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def gunluk_klasorler(os_kok):
    """outputs/YYYY-MM-DD klasörlerini yeniden eskiye sıralar."""
    kl = [p for p in (os_kok / "outputs").iterdir() if re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.name)]
    return sorted(kl, key=lambda p: p.name, reverse=True)


def ilk_bulunan(klasorler, dosya, kosul=lambda d: True):
    for k in klasorler:
        d = oku_json(k / "raw" / dosya)
        if d and d.get("durum") in ("tamam", "kismi") and kosul(d):
            return d
    return None


def politika_kararlari(os_kok):
    yol = os_kok / "data" / "faiz" / "politika_kararlari.csv"
    sonuc = {}
    with yol.open(encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter=";"):
            onceki = sonuc.get(r["banka"])
            if onceki and onceki["karar_tarihi"] >= r["karar_tarihi"]:
                continue
            sonuc[r["banka"]] = {
                "deger": sayi(r["politika_faizi"]),
                "metin": r["politika_faizi"],
                "karar_tarihi": r["karar_tarihi"],
                "karar": r["karar"],
                "aciklama": r["aciklama"],
                "sonraki_toplanti": r["sonraki_toplanti"] or None,
                "kaynak": r["kaynak"],
                "url": r["url"],
            }
    return sonuc


def tufe(klasorler, faiz):
    """En yeni TÜFE yıllık değeri: günlük turkey.json (TÜİK açıklaması) veya Faiz Monitörü (EVDS)."""
    adaylar = []
    for k in klasorler:
        d = oku_json(k / "raw" / "turkey.json")
        if not d:
            continue
        for v in d.get("veri", {}).get("dun_aciklanan_resmi_veri", []) or []:
            if str(v.get("gosterge", "")).startswith("TÜFE"):
                m = re.search(r"yıllık %([\d.,]+)", str(v.get("gerceklesen", "")))
                ay = re.search(r"\(([^)]+)\)", v.get("gosterge", ""))
                if m:
                    adaylar.append({
                        "deger": float(m.group(1).replace(",", ".")),
                        "tarih": v.get("veri_tarihi"),
                        "donem": ay.group(1) if ay else None,
                        "kaynak": v.get("kaynak"),
                        "url": v.get("url"),
                    })
        if adaylar:
            break
    if faiz:
        t = faiz.get("turkiye", {}).get("enflasyon_ve_reel_faiz", {}).get("tufe_yillik", {})
        if t.get("durum") == "alindi":
            adaylar.append({"deger": t["son_deger"], "tarih": t["son_tarih"], "donem": None,
                            "kaynak": "TÜİK (TCMB EVDS)", "url": t.get("url")})
    adaylar = [a for a in adaylar if a.get("tarih")]
    return max(adaylar, key=lambda a: a["tarih"]) if adaylar else None


def seri_csv(yol, gun=260):
    try:
        with Path(yol).open(encoding="utf-8") as f:
            satirlar = [(r["tarih"], float(r["deger"])) for r in csv.DictReader(f, delimiter=";")]
    except (OSError, KeyError, ValueError):
        return []
    satirlar.sort()
    return [{"t": t, "v": v} for t, v in satirlar[-gun:]]


EVDS = "https://evds3.tcmb.gov.tr/igmevdsms-dis/series={s}&startDate={a}&endDate={b}&type=json"
GECMIS = Path(__file__).resolve().parent.parent / "data" / "gecmis"
KTF18 = {
    "kod": "TP.KTF18",
    "ad": "Türkiye ticari TL kredi faizi (KMH ve kart hariç, akım, haftalık)",
    "kaynak": "TCMB EVDS (TP.KTF18)",
    "url": "https://evds3.tcmb.gov.tr",
}
USD_KREDI = {
    "kod": "TP.KTF17.USD",
    "ad": "Türkiye USD ticari kredi faizi (ağırlıklı ortalama, akım, haftalık)",
    "kaynak": "TCMB EVDS (TP.KTF17.USD)",
    "url": "https://evds3.tcmb.gov.tr",
}

EUR_KREDI = {
    "kod": "TP.KTF17.EUR",
    "ad": "Türkiye EUR ticari kredi faizi (ağırlıklı ortalama, akım, haftalık)",
    "kaynak": "TCMB EVDS (TP.KTF17.EUR)",
    "url": "https://evds3.tcmb.gov.tr",
}
EVDS_SAYFA = "https://evds3.tcmb.gov.tr"
# Net rezerv kalibrasyonu: macrolenz-tcmb-rezerv/ayarlar.json ile aynı tutulur (e-posta raporuyla aynı seviye).
KALIBRASYON = {"tarih": date(2026, 11, 13), "net_rezerv": 41.29, "swap_haric_net_rezerv": 28.51}


def tazelik_modulu():
    """tazelik.py (çekim kaydı). Akış betiği `python3 -I` ile çalıştırdığı için klasör burada eklenir."""
    k = str(Path(__file__).resolve().parent)
    if k not in sys.path:
        sys.path.insert(0, k)
    import tazelik
    return tazelik


def evds_json(url, zaman=90):
    """EVDS isteği; geçici hatada iki kez daha dener. Anahtar yalnız başlıkta gider."""
    basliklar = {"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"}
    if os.environ.get("EVDS_API_KEY"):
        basliklar["key"] = os.environ["EVDS_API_KEY"]
    for deneme in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=basliklar), timeout=zaman) as r:
                return json.loads(r.read().decode("utf-8-sig"))
        except Exception as e:  # noqa: BLE001
            if deneme == 2 or getattr(e, "code", None) in (400, 401, 403, 404):
                raise
            time.sleep(3 * (deneme + 1))


def evds_seri(kod, gun):
    """EVDS'den seri çeker; [{t: YYYY-MM-DD, v}] döndürür. Hata olursa None."""
    a = (date.today() - timedelta(days=gun)).strftime("%d-%m-%Y")
    b = date.today().strftime("%d-%m-%Y")
    try:
        d = evds_json(EVDS.format(s=kod, a=a, b=b), 60)
    except Exception as e:
        print(f"EVDS {kod} alınamadı: {e}")
        tazelik_modulu().hata([kod])
        return None
    alan = kod.replace(".", "_")
    seri = []
    for it in d.get("items", []):
        v = it.get(alan)
        if v in (None, "", "null"):
            continue
        try:
            seri.append({"t": datetime.strptime(it["Tarih"], "%d-%m-%Y").date().isoformat(), "v": float(v)})
        except (KeyError, ValueError):
            continue
    seri.sort(key=lambda p: p["t"])
    if seri:
        tazelik_modulu().kaydet(kod, seri[-1]["t"])
    return seri or None


def hafta(t):
    d = date.fromisoformat(t)
    return (d - timedelta(days=d.weekday())).isoformat()


def haftalik(noktalar, gun=3 * 365 + 7):
    """[(tarih, deger)] -> her haftanın son gözlemi, son `gun` gün. Sonraki kaynak öncekini ezer."""
    sinir = (date.today() - timedelta(days=gun)).isoformat()
    h = {}
    for t, v in sorted(noktalar):
        if t >= sinir:
            h[hafta(t)] = (t, v)
    return [{"t": t, "v": v} for t, v in sorted(h.values())]


def csv_noktalar(yol):
    try:
        with Path(yol).open(encoding="utf-8") as f:
            r = csv.reader(f, delimiter=";")
            next(r)
            return [(a, float(b)) for a, b in r if a and b]
    except (OSError, ValueError, StopIteration):
        return []


def evds_tarih(s):
    """EVDS tarih biçimleri: '19-11-2026' (günlük/haftalık), '2026-10' (aylık; ayın ilk günü), '2026-Q3' (üç aylık)."""
    s = s.strip()
    if re.fullmatch(r"\d{2}-\d{2}-\d{4}", s):
        g, a, y = s.split("-")
        return date(int(y), int(a), int(g))
    if re.fullmatch(r"\d{4}-Q[1-4]", s):  # üç aylık: çeyreğin ilk ayı (2026-Q3 -> 2026-07-01)
        y, c = s.split("-Q")
        return date(int(y), 3 * int(c) - 2, 1)
    if re.fullmatch(r"\d{4}-\d{1,2}", s):
        y, a = s.split("-")
        return date(int(y), int(a), 1)
    for bicim in ("%Y-%m-%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, bicim).date()
        except ValueError:
            pass
    raise ValueError(f"tanınmayan EVDS tarihi: {s!r}")


def evds_ayikla(d, kodlar):
    """EVDS JSON yanıtı -> {kod: [(date, değer)]}. Formüllü isteklerde alan adı 'TP_X-3' biçiminde olabilir."""
    out = {k: [] for k in kodlar}
    for it in d.get("items", []):
        try:
            t = evds_tarih(it["Tarih"])
        except (KeyError, ValueError):
            continue
        anahtarlar = [k for k in it if k not in ("Tarih", "UNIXTIME", "YEARWEEK")]
        for kod in kodlar:
            alan = kod.replace(".", "_")
            k = next((x for x in anahtarlar if x == alan or x.startswith(alan + "-")), None)
            if k is None and len(kodlar) == 1 and anahtarlar:
                k = anahtarlar[0]
            v = it.get(k) if k else None
            if v in (None, "", "null"):
                continue
            try:
                out[kod].append((t, float(v)))
            except (TypeError, ValueError):
                continue
    return {k: sorted(v) for k, v in out.items()}


def evds_cek(kodlar, bas, frekans=None, formul=None, toplama=None, bit=None):
    """Bir veya birkaç EVDS serisi. Hata olursa None (çağıran önceki site.json değerini korur)."""
    url = EVDS.format(s="-".join(kodlar), a=bas.strftime("%d-%m-%Y"), b=(bit or date.today()).strftime("%d-%m-%Y"))
    if frekans:
        url += f"&frequency={frekans}"
    if formul:
        url += "&formulas=" + "-".join([str(formul)] * len(kodlar))
    if toplama:
        url += "&aggregationTypes=" + "-".join([toplama] * len(kodlar))
    try:
        d = evds_json(url)
    except Exception as e:
        print(f"EVDS {'-'.join(kodlar)} alınamadı: {e}")
        tazelik_modulu().hata(kodlar)
        return None
    sonuc = evds_ayikla(d, kodlar)
    if not any(sonuc.values()):
        print(f"EVDS {'-'.join(kodlar)}: boş yanıt")
        return None
    for k, v in sonuc.items():
        if v:
            tazelik_modulu().kaydet(k, v[-1][0], donusmus=bool(frekans))
    return sonuc


def evds_parcali(kod, bas):
    """EVDS tek istekte yaklaşık 1000 gözlem döndürür; günlük seri yıllık parçalarla çekilir. Bir yıl bile alınamazsa None."""
    tum = {}
    for y in range(bas.year, date.today().year + 1):
        d = evds_cek([kod], max(bas, date(y, 1, 1)), bit=min(date.today(), date(y, 12, 31)))
        if d is None:
            return None
        tum.update(dict(d[kod]))
    return sorted(tum.items()) or None


def ek_grafikler(eski_tr):
    """Reel efektif döviz kuru, haftalık brüt rezerv bileşenleri ve AOFM (ana sayfa grafikleri, 2026-12-10)."""
    g = {}
    nk = lambda s, gun=False: [{"t": t.isoformat() if gun else ay(t), "v": round(v, 4)} for t, v in s]
    # REDK (TCMB, 2025=100) ve aynı ayın ortalama USD/TL kuru (REDK 100 eşdeğeri hesabı için)
    r = evds_cek(["TP.RK.T1.Y", "TP.RK.U01.Y"], date(2016, 1, 1), frekans=5)
    k = evds_cek(["TP.DK.USD.A.YTL"], date(2016, 1, 1), frekans=5, toplama="avg")
    if r and r["TP.RK.T1.Y"] and r["TP.RK.U01.Y"] and k:
        g["redk"] = {"taban": "2025", "tufe": {"kod": "TP.RK.T1.Y", "seri": nk(r["TP.RK.T1.Y"])},
                     "ufe": {"kod": "TP.RK.U01.Y", "seri": nk(r["TP.RK.U01.Y"])},
                     "usdtl_aylik_ort": {"kod": "TP.DK.USD.A.YTL", "seri": nk(k["TP.DK.USD.A.YTL"])},
                     "kaynak": "TCMB EVDS (TP.RK.T1.Y, TP.RK.U01.Y, TP.DK.USD.A.YTL)",
                     "url": "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/istatistikler/doviz+kurlari/reel+efektif+doviz+kuruu"}
    elif eski_tr.get("redk"):
        g["redk"] = eski_tr["redk"]
    # Brüt rezerv: altın, döviz, toplam (haftalık, milyon ABD doları), Ocak 2022'den
    rz = evds_cek(["TP.AB.C1", "TP.AB.C2", "TP.AB.TOPLAM"], date(2022, 1, 1))
    if rz and rz["TP.AB.TOPLAM"]:
        g["rezerv_haftalik"] = {"birim": "milyon ABD doları", "altin": nk(rz["TP.AB.C1"], True), "doviz": nk(rz["TP.AB.C2"], True),
                                "toplam": nk(rz["TP.AB.TOPLAM"], True), "kaynak": "TCMB EVDS (TP.AB.TOPLAM, TP.AB.C1, TP.AB.C2)", "url": EVDS_SAYFA}
    elif eski_tr.get("rezerv_haftalik"):
        g["rezerv_haftalik"] = eski_tr["rezerv_haftalik"]
    # TCMB ağırlıklı ortalama fonlama maliyeti (günlük), 2019'dan
    a = evds_parcali("TP.APIFON4", date(2019, 1, 1))
    if a:
        g["aofm"] = {"seri": nk(a, True), "kaynak": "TCMB EVDS (TP.APIFON4)", "url": EVDS_SAYFA}
    elif eski_tr.get("aofm"):
        g["aofm"] = eski_tr["aofm"]
    return g


def ay(t):
    return t.isoformat()[:7] if isinstance(t, date) else str(t)[:7]


def aylik_son(noktalar):
    """[(tarih, değer)] -> {YYYY-MM: ayın son gözlemi}."""
    h = {}
    for t, v in sorted(noktalar, key=lambda x: str(x[0])):
        h[ay(t)] = v
    return h


def tufe_yillik_aylik(bas):
    """Yıllık TÜFE (%), aylık: eski seri TP.FG.J0 (2003=100) ve yeni seri TP.TUKFIY2025.GENEL (2025=100),
    EVDS formül 3 (yıllık yüzde değişim). İkisi de varsa yeni seri geçerlidir."""
    h = {}
    for kod in ("TP.FG.J0", "TP.TUKFIY2025.GENEL"):
        r = evds_cek([kod], bas, formul=3)
        if r:
            for t, v in r[kod]:
                h[ay(t)] = round(v, 2)
    return h


def rezerv_hesaplari(eski_tr):
    """Brüt rezerv (TP.AB.TOPLAM, haftalık), brüt rezervin karşıladığı ithalat (ay) ve net rezerv (MacroLenz)."""
    sonuc = {}
    r = evds_cek(["TP.AB.TOPLAM"], date(2014, 1, 1), frekans=3)
    brut = r["TP.AB.TOPLAM"] if r else []
    if brut:
        son, onceki = brut[-1], brut[-2] if len(brut) > 1 else None
        sonuc["brut_rezerv"] = {
            "deger": round(son[1] / 1000, 2), "tarih": son[0].isoformat(),
            "onceki": round(onceki[1] / 1000, 2) if onceki else None,
            "onceki_tarih": onceki[0].isoformat() if onceki else None,
            "ad": "TCMB resmi brüt rezervleri (haftalık)", "kaynak": "TCMB EVDS (TP.AB.TOPLAM)", "url": EVDS_SAYFA}
    elif eski_tr.get("brut_rezerv"):
        sonuc["brut_rezerv"] = eski_tr["brut_rezerv"]

    ith = evds_cek(["TP.ITHALATBEC.9999"], date(2014, 1, 1))
    if brut and ith:
        ith_ay = aylik_son(ith["TP.ITHALATBEC.9999"])     # bin ABD doları
        brut_ay = aylik_son(brut)                          # milyon ABD doları, ay sonu
        aylar = sorted(ith_ay)
        seri = []
        for i, m in enumerate(aylar):
            if i < 11 or m not in brut_ay:
                continue
            son12 = [ith_ay[x] for x in aylar[i - 11:i + 1]]
            ort = sum(son12) / 12 / 1000                   # milyon ABD doları
            if ort > 0:
                seri.append({"t": m, "v": round(brut_ay[m] / ort, 2), "rezerv": round(brut_ay[m] / 1000, 2),
                             "ithalat_ort": round(ort / 1000, 2)})
        sinir = f"{date.today().year - 10}-{date.today().month:02d}"
        seri = [p for p in seri if p["t"] >= sinir]
        if seri:
            sonuc["rezerv_ithalat"] = {"seri": seri, "kaynak": "TCMB EVDS (TP.AB.TOPLAM, TP.ITHALATBEC.9999); MacroLenz hesaplaması",
                                       "url": EVDS_SAYFA}
    if "rezerv_ithalat" not in sonuc and eski_tr.get("rezerv_ithalat"):
        sonuc["rezerv_ithalat"] = eski_tr["rezerv_ithalat"]

    kodlar = ["TP.AB.A02", "TP.AB.A11", "TP.AB.A14", "TP.DK.USD.A.YTL",
              "TP.SWAPTEKTAR.TOTALSTOKALIMYONLU", "TP.SWAPTEKTAR.TOTALSTOKSATIMYONLU"]
    g = evds_cek(kodlar, KALIBRASYON["tarih"], frekans=2)
    net = net_rezerv_seri(g) if g else []
    if net:
        son, onceki = net[-1], net[-2] if len(net) > 1 else None
        sonuc["net_rezerv"] = {
            "deger": son["net"], "swap_haric": son["swap_haric"], "tarih": son["t"],
            "onceki": onceki["net"] if onceki else None, "onceki_swap_haric": onceki["swap_haric"] if onceki else None,
            "onceki_tarih": onceki["t"] if onceki else None,
            "kalibrasyon_tarihi": KALIBRASYON["tarih"].isoformat(),
            "kaynak": "TCMB analitik bilanço ve swap verisi (EVDS); MacroLenz hesaplaması", "url": EVDS_SAYFA}
    elif eski_tr.get("net_rezerv"):
        sonuc["net_rezerv"] = eski_tr["net_rezerv"]
    return sonuc


def net_rezerv_seri(g):
    """macrolenz-tcmb-rezerv (hesap.py) ile aynı formül: dış varlıklar eksi dış yükümlülükler eksi bankaların
    döviz/altın mevduatı (bin TL), USD/TL ile milyar dolara çevrilir ve kalibrasyon gününe göre ofsetlenir."""
    gun = {}
    for kod, seri in g.items():
        for t, v in seri:
            gun.setdefault(t, {})[kod] = v
    def ham(s):
        a, y, b, k = (s.get(c) for c in ("TP.AB.A02", "TP.AB.A11", "TP.AB.A14", "TP.DK.USD.A.YTL"))
        return None if None in (a, y, b, k) or not k else (a - y - b) / k / 1_000_000
    def stok(s):
        al, sat = s.get("TP.SWAPTEKTAR.TOTALSTOKALIMYONLU"), s.get("TP.SWAPTEKTAR.TOTALSTOKSATIMYONLU")
        return None if al is None or sat is None else (sat - al) / 1000
    capa = gun.get(KALIBRASYON["tarih"])
    if not capa or ham(capa) is None or stok(capa) is None:
        print("Net rezerv: kalibrasyon günü verisi eksik")
        return []
    ofset = ham(capa) - KALIBRASYON["net_rezerv"]
    swap_fark = KALIBRASYON["net_rezerv"] - KALIBRASYON["swap_haric_net_rezerv"]
    out = []
    for t in sorted(gun):
        s = gun[t]
        h, st = ham(s), stok(s)
        if h is None or st is None:
            continue
        n = h - ofset
        out.append({"t": t.isoformat(), "net": round(n, 2), "swap_haric": round(n - (swap_fark - (st - stok(capa))), 2)})
    return out


def evds_veya_eski(tanim, gun, eski_tr, anahtar):
    seri = evds_seri(tanim["kod"], gun)
    if seri:
        return {"seri": seri, "deger": seri[-1]["v"], "tarih": seri[-1]["t"],
                "ad": tanim["ad"], "kaynak": tanim["kaynak"], "url": tanim["url"]}
    if eski_tr.get(anahtar):
        print(f"{tanim['kod']}: önceki site.json serisi korundu")
        return eski_tr[anahtar]
    return None


def sayfa_verileri(tr, eski_tr):
    """Anket tablosu, yabancı hisse/DİBS, M2 ve politika faizi, Kurumsal Bankacılık Radarı (2026-12-11, Baris onayı).
    Her parça EVDS'den alınamazsa önceki site.json değeri korunur."""
    import sayfa_verileri as sv
    iso = lambda d: {k: [(t.isoformat(), v) for t, v in s] for k, s in (d or {}).items()}
    bugun = date.today()

    def tut(anahtar, deger, kap=tr):
        if deger:
            kap[anahtar] = deger
        elif (eski_tr if kap is tr else eski_tr.get("kurumsal", {})).get(anahtar):
            kap[anahtar] = (eski_tr if kap is tr else eski_tr["kurumsal"])[anahtar]

    a = evds_cek(sv.ANKET_KODLAR, date(bugun.year - 2, 1, 1))
    tut("anket", sv.anket(iso(a)) if a else None)
    y = evds_cek(["TP.MKNETHAR.M7", "TP.MKNETHAR.M8"], date(2025, 6, 1))
    tut("yabanci_menkul", sv.yabanci(iso(y).get("TP.MKNETHAR.M7", []), iso(y).get("TP.MKNETHAR.M8", [])) if y else None)
    m2 = evds_cek(sv.M2_KODLAR, date(2019, 1, 1))
    te = evds_cek([sv.TUFE_ESKI], date(2019, 1, 1))
    ty = evds_cek([sv.TUFE_YENI], date(2025, 1, 1))
    pol = [(p["t"], p["v"]) for p in tr.get("politika_faizi_gecmis", {}).get("degisimler", [])]
    tufe = sv.tufe_zincir(iso(te).get(sv.TUFE_ESKI, []), iso(ty).get(sv.TUFE_YENI, [])) if te and ty else None
    tut("m2_faiz", sv.m2_faiz(iso(m2).get("TP.PBD.H09", []), tufe, pol) if m2 and tufe and pol else None)

    kur = {p["t"]: p["v"] for p in (tr.get("redk") or eski_tr.get("redk") or {}).get("usdtl_aylik_ort", {}).get("seri", [])}
    k = tr["kurumsal"] = {}
    n = evds_cek(sv.NPL_KODLAR, date(2024, 6, 1))
    tut("npl", sv.npl(iso(n)) if n else None, k)
    f = evds_cek(sv.FDVY_KODLAR, date(2019, 1, 1))
    tut("doviz_poz", sv.doviz_poz(iso(f)) if f else None, k)
    tl, usd = evds_parcali("TP.KTF18", date(2019, 1, 1)), evds_parcali("TP.KTF17.USD", date(2019, 1, 1))
    tut("maliyet", sv.maliyet([(t.isoformat(), v) for t, v in tl], [(t.isoformat(), v) for t, v in usd], kur) if tl and usd and kur else None, k)
    mv = evds_cek(sv.MEVDUAT_KODLAR, date(2024, 6, 1))
    tut("mevduat", sv.mevduat(iso(mv), kur) if mv and kur else None, k)
    bu = evds_cek(sv.BUTCE_KODLAR, date(2006, 1, 1))
    gs = evds_cek([sv.GSYH_KOD], date(2005, 1, 1))
    tut("faiz_yuku", sv.faiz_yuku(iso(bu), iso(gs).get(sv.GSYH_KOD, []) if gs else []) if bu else None)
    k["kaynak"] = "TCMB EVDS (bie_hpbitablo6, bie_fdvy, TP.KTF18, TP.KTF17.USD, bie_hpbitablo3, bie_hpbitablo4)"


def beklenti_esitle(tr):
    """12 ay sonrası TÜFE beklentisinin tek kaynaktan, son geçerli gözlemle gösterilmesi (2026-12-20, Baris onayı).
    Piyasa Katılımcıları Anketi tablosu (TP.PKAUO.S01.E.U) ile kart/grafik serisi (TP.ENFBEK.PKA12ENF ve
    Faiz Monitörü) aynı anket sorusudur ama farklı günlerde güncellenir. Tablo daha yeni bir ay içeriyorsa
    kart değeri ve grafik serisi o aya taşınır; böylece kart, ex-ante reel faiz, grafik ve tablo aynı dönemi gösterir."""
    a = tr.get("anket") or {}
    aylar = a.get("aylar") or []
    satir = next((s for g in a.get("gruplar", []) for s in g.get("satirlar", [])
                  if s.get("kod") == "TP.PKAUO.S01.E.U"), None)
    if not satir or not aylar:
        return
    gozlem = [(m, v) for m, v in zip(aylar, satir.get("deger", [])) if v is not None]
    if not gozlem:
        return
    son_ay, son_v = gozlem[-1]
    b = tr.get("tufe_beklenti_12ay") or {}
    if not b.get("tarih") or str(b["tarih"])[:7] < son_ay:
        onceki = gozlem[-2][1] if len(gozlem) > 1 else b.get("onceki")
        tr["tufe_beklenti_12ay"] = {**b, "deger": son_v, "tarih": son_ay + "-01", "onceki": onceki,
                                    "ad": b.get("ad") or "12 ay sonrası yıllık TÜFE beklentisi (Piyasa Katılımcıları Anketi)",
                                    "kaynak": "TCMB EVDS (Piyasa Katılımcıları Anketi, TP.PKAUO.S01.E.U)",
                                    "url": b.get("url") or EVDS_SAYFA}
    seri = (tr.get("beklenti_12ay") or {}).get("seri", {}).get("piyasa")
    if seri is not None:
        var = {o["t"] for o in seri}
        for m, v in gozlem:
            if m not in var and (not seri or m > seri[-1]["t"]):
                seri.append({"t": m, "v": v})


def terminal_verisi(tr, eski_tr, gun_ici=False):
    """Terminal Görünümü ek verileri (2026-12-15): mevduat faiz eğrisi, TLREF, enflasyon sürpriz z-skoru.
    Her parça EVDS'den alınamazsa önceki site.json değeri korunur."""
    import sayfa_verileri as sv
    import terminal_veri as tv
    iso = lambda d: {k: [(t.isoformat(), v) for t, v in s] for k, s in (d or {}).items()}
    bugun = date.today()
    eski = eski_tr.get("terminal", {}) or {}
    t = tr["terminal"] = {}
    m = evds_cek(tv.MEVDUAT_KODLAR, bugun - timedelta(days=120))
    t["mevduat_egrisi"] = (tv.mevduat_egrisi(iso(m)) if m else None) or eski.get("mevduat_egrisi")
    r = evds_cek([tv.TLREF_KOD], bugun - timedelta(days=20))
    t["tlref"] = (tv.tlref(iso(r)) if r else None) or eski.get("tlref")
    te = evds_cek([sv.TUFE_ESKI], date(2012, 12, 1))
    ty = evds_cek([sv.TUFE_YENI], date(2025, 1, 1))
    b = evds_cek([tv.BEKLENTI_KOD], date(2013, 1, 1))
    zin = sv.tufe_zincir(iso(te).get(sv.TUFE_ESKI, []), iso(ty).get(sv.TUFE_YENI, [])) if te and ty else None
    t["enf_surpriz"] = (tv.enf_surpriz(zin, iso(b).get(tv.BEKLENTI_KOD, [])) if zin and b else None) or eski.get("enf_surpriz")
    if gun_ici:   # PPF sepeti sabah, VİOP zımni faiz akşam (zimni.yml) güncellenir
        t.update({k: eski[k] for k in ("ppf", "zimni") if eski.get(k)})
        for k in [k for k, v in t.items() if not v]:
            del t[k]
        return
    # PPF fon sepeti (2026-12-15, Baris kararı: her sabah TEFAS'tan). Alınamazsa önceki değer korunur.
    t["ppf"] = ppf_verisi() or eski.get("ppf")
    # VİOP vadeli kurlardan zımni TL faizi (yalnız oran yayımlanır, kontrat fiyatı yayımlanmaz)
    try:
        import terminal_zimni as tz
        z = tz.zimni_faiz()
        t["zimni"] = tz.gecmis_ekle(z, eski.get("zimni")) if z else eski.get("zimni")
    except Exception as e:
        print(f"zimni faiz: alınamadı ({e}); önceki değer korunur")
        t["zimni"] = eski.get("zimni")
    for k in [k for k, v in t.items() if not v]:
        del t[k]
    if not t:
        del tr["terminal"]


def ppf_verisi():
    """Banka PPF sepeti (TI1, TZL, GTL, YLB, TKM): TEFAS fiyatları ve EVDS gösterge USD/TL ile 52 haftalık getiri."""
    try:
        import sys
        sys.path.insert(0, str(Path(__file__).resolve().parent / "ppf"))
        import ppf_fon as pf
        fon = pf.tefas_cek()
        kur = pf.evds_kur_cek(min(fon) - timedelta(days=10))
        out = pf.hesapla(fon, kur)
        print(f"ppf: {out['son_tarih']}, sepet USD 52h %{out['sepet']['usd_52h']}")
        return out
    except Exception as e:  # ağ veya veri hatası: önceki site.json değeri korunur
        print(f"ppf: alınamadı ({e}); önceki değer korunur")
        return None


def kredi_serileri(tr, eski_tr):
    """TL, USD ve EUR ticari kredi faizleri (haftalık, son 3 yıl)."""
    for anahtar, tanim in (("usd_kredi", USD_KREDI), ("tl_kredi", KTF18), ("eur_kredi", EUR_KREDI)):
        v = evds_veya_eski(tanim, 3 * 365 + 7, eski_tr, anahtar)
        if v:
            tr[anahtar] = v


def tahvil_tufe(tr, eski_tr, t10):
    """10 yıllık tahvil faizi (ay sonu; t10: {ay: değer}) ve yıllık TÜFE, aylık, 2015'ten."""
    tufe_ay = tufe_yillik_aylik(date(2014, 1, 1))
    # İki seriden biri alınamazsa eksik aylar önceki dosyadan tamamlanır (yalnız arşiv serisi gelirse grafik geriye gitmesin)
    tufe_ay = {**{p["t"]: p["tufe"] for p in (eski_tr.get("tahvil10_tufe") or {}).get("seri", []) if p.get("tufe") is not None}, **tufe_ay}
    aylar = sorted(m for m in set(t10) | set(tufe_ay) if m >= "2015-01")
    if aylar:
        tr["tahvil10_tufe"] = {
            "seri": [{"t": m, "tahvil": t10.get(m), "tufe": tufe_ay.get(m)} for m in aylar],
            "kaynak_tahvil": "doviz.com (ay sonu)", "url_tahvil": "https://www.doviz.com/tahvil/tr-10-yillik-tahvil/tarihsel-veri",
            "kaynak_tufe": "TÜİK (TCMB EVDS, TP.FG.J0 ve TP.TUKFIY2025.GENEL)", "url_tufe": EVDS_SAYFA}


def beklenti_ve_turev(tr, eski_tr):
    # 12 ay sonrası TÜFE beklentileri: piyasa katılımcıları, reel sektör, hanehalkı (aylık, 2015'ten)
    BKL = {"TP.ENFBEK.PKA12ENF": "piyasa", "TP.ENFBEK.IYA12ENF": "reel", "TP.ENFBEK.HBA12ENF": "hanehalki"}
    bk = evds_cek(list(BKL), date(2015, 1, 1))
    if bk and any(bk.values()):
        tr["beklenti_12ay"] = {"seri": {BKL[k]: [{"t": ay(t), "v": v} for t, v in s] for k, s in bk.items()},
                               "kaynak": "TCMB EVDS (TP.ENFBEK.PKA12ENF, IYA12ENF, HBA12ENF)", "url": EVDS_SAYFA}
    elif eski_tr.get("beklenti_12ay"):
        tr["beklenti_12ay"] = eski_tr["beklenti_12ay"]

    # Finansal kesim dışındaki firmalar: türev varlıklar ve yükümlülükler (milyon ABD doları -> milyar)
    tv = evds_cek(["TP.FDVY47", "TP.FDVY50"], date(2015, 1, 1))
    if tv and tv["TP.FDVY47"] and tv["TP.FDVY50"]:
        v47, v50 = aylik_son(tv["TP.FDVY47"]), aylik_son(tv["TP.FDVY50"])
        tr["turev_pozisyon"] = {"seri": [{"t": m, "varlik": round(v47[m] / 1000, 2), "yukumluluk": round(v50[m] / 1000, 2),
                                          "net": round((v47[m] - v50[m]) / 1000, 2)} for m in sorted(set(v47) & set(v50))],
                                "kaynak": "TCMB EVDS (TP.FDVY47 türev varlıklar, TP.FDVY50 türev yükümlülükler)", "url": EVDS_SAYFA}
    elif eski_tr.get("turev_pozisyon"):
        tr["turev_pozisyon"] = eski_tr["turev_pozisyon"]


AY_AD = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]


def tufe_esitle(tr):
    """Yıllık TÜFE kartı: EVDS serisinde karttakinden yeni bir ay varsa kart o aya taşınır (2026-12-24).
    Kart tarihi açıklama günüdür (dönem ayını izleyen ay); günlük rapor haberi yazmadıysa kart eski ayda kalıyordu."""
    seri = [p for p in (tr.get("tahvil10_tufe") or {}).get("seri", []) if p.get("tufe") is not None]
    if not seri:
        return
    son = seri[-1]
    y, m = map(int, son["t"].split("-"))
    izleyen = f"{y + (m == 12)}-{m % 12 + 1:02d}"
    kart = tr.get("tufe_yillik") or {}
    kart_ay = str(kart.get("tarih") or "")[:7]
    if kart.get("donem") and kart_ay >= izleyen or kart.get("tarih") == son["t"] + "-01":
        return
    if kart_ay and kart_ay > izleyen:
        return
    tr["tufe_yillik"] = {"deger": son["tufe"], "tarih": son["t"] + "-01", "donem": None, "kaynak": "TÜİK (TCMB EVDS)", "url": EVDS_SAYFA}


def evds_bolumleri(tr, eski_tr, t10, gun_ici=False):
    """Yalnız EVDS'ye bağlı bölümler; sabah akışı ve gün içi güncelleme aynı kodu kullanır.
    Alınamayan her parça önceki site.json değerini korur."""
    tahvil_tufe(tr, eski_tr, t10)
    tufe_esitle(tr)
    beklenti_ve_turev(tr, eski_tr)
    tr.update(rezerv_hesaplari(eski_tr))
    tr.update(ek_grafikler(eski_tr))
    sayfa_verileri(tr, eski_tr)
    beklenti_esitle(tr)
    terminal_verisi(tr, eski_tr, gun_ici)
    try:  # TCMB Bilanço sekmesi: analitik bilanço ve net rezerv değişimi (alınamazsa önceki değer korunur)
        import tcmb_bilanco
        tb = tcmb_bilanco.hesapla()
    except Exception as e:  # noqa: BLE001
        tb = None
        print(f"tcmb_bilanco atlandı: {e}")
    if tb or eski_tr.get("tcmb_bilanco"):
        tr["tcmb_bilanco"] = tb or eski_tr["tcmb_bilanco"]
    try:  # Ödemeler Dengesi ve Ülke Bilançosu sekmesi (alınamazsa önceki değer korunur)
        import odemeler_dengesi
        od = odemeler_dengesi.hesapla()
    except Exception as e:  # noqa: BLE001
        od = None
        print(f"odemeler_dengesi atlandı: {e}")
    if od or eski_tr.get("odemeler_dengesi"):
        tr["odemeler_dengesi"] = od or eski_tr["odemeler_dengesi"]


# Karşılaştırmada yok sayılan zaman damgaları: yalnız bunlar değiştiyse yeni veri yoktur
DAMGA = {"olusturma_zamani", "guncelleme", "uretim", "cekildi", "takvim_cekildi"}


def damgasiz(x):
    if isinstance(x, dict):
        return {k: (bool(v) if k == "hata" else damgasiz(v)) for k, v in x.items() if k not in DAMGA}
    return [damgasiz(v) for v in x] if isinstance(x, list) else x


def site_yaz(yol, out):
    Path(yol).parent.mkdir(parents=True, exist_ok=True)
    Path(yol).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def gun_ici_guncelle(cikti):
    """--yalniz-evds: 0 yazıldı veya yeni veri yok, 2 EVDS'ye hiç erişilemedi (dosyaya dokunulmaz)."""
    tz = tazelik_modulu()
    eski = oku_json(cikti)
    if not eski:
        print("site.json okunamadı")
        return 2
    out = json.loads(json.dumps(eski))
    tr, eski_tr = out["turkiye"], eski["turkiye"]
    out["olusturma_zamani"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    # Erişim yoklaması: anahtar veya ağ sorunu varsa yüzlerce istek denenmez
    if not evds_cek(["TP.AB.TOPLAM"], date.today() - timedelta(days=60)):
        print("EVDS'ye erişilemedi; site.json değiştirilmedi")
        return 2
    kredi_serileri(tr, eski_tr)
    evds_bolumleri(tr, eski_tr, {p["t"]: p["tahvil"] for p in (eski_tr.get("tahvil10_tufe") or {}).get("seri", []) if p.get("tahvil") is not None}, gun_ici=True)
    try:
        import makro_seriler
        yol = Path(makro_seriler.CIKTI)
        once = yol.read_text(encoding="utf-8") if yol.exists() else None
        makro_seriler.guncelle(tr)
        if once and damgasiz(json.loads(once)) == damgasiz(oku_json(yol)):
            yol.write_text(once, encoding="utf-8")
    except Exception as e:  # noqa: BLE001
        print(f"makro_seriler atlandı: {e}")
    try:   # özet yeni değerlerle yeniden derlenir; takvim macrolenz-os'tan geldiği için sabahki liste korunur
        import hazine_ozeti
        oz = hazine_ozeti.hesapla(out)
        bugun = datetime.now(tz.TR_SAAT).date().isoformat()
        izle = [o for o in (eski_tr.get("hazine_ozeti") or {}).get("izlenecekler", []) if not o.get("tarih") or o["tarih"] >= bugun]
        # Tarihi geçen kalemin yerine genel satır (ör. "her perşembe") gelir
        adlar = {re.split(r"[,(]", o["metin"])[0].strip() for o in izle}
        izle += [o for o in oz["izlenecekler"] if re.split(r"[,(]", o["metin"])[0].strip() not in adlar]
        tr["hazine_ozeti"] = {**oz, "izlenecekler": sorted(izle, key=lambda o: (o["tarih"] is None, o["tarih"] or ""))}
    except Exception as e:  # noqa: BLE001
        print(f"hazine_ozeti atlandı: {e}")
    out["tazelik"] = tz.derle(out, eski, os.environ.get("EVDS_API_KEY"))
    if damgasiz(out) == damgasiz(eski):
        print("yeni EVDS gözlemi yok; site.json değiştirilmedi")
        return 0
    es = (eski.get("tazelik") or {}).get("seriler", {})
    yeni = [f"{k} {v['son']}" for k, v in out["tazelik"]["seriler"].items() if v["son"] != es.get(k, {}).get("son")]
    print(f"yeni gözlem ({len(yeni)} seri):", ", ".join(yeni[:20]) or "yok (yayın takvimi veya durum değişti)")
    site_yaz(cikti, out)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--os", help="macrolenz-os deposunun yolu")
    ap.add_argument("--yalniz-evds", action="store_true", help="gün içi: yalnız EVDS bölümlerini yenile (macrolenz-os gerekmez)")
    ap.add_argument("--cikti", default=str(Path(__file__).resolve().parent.parent / "data" / "site.json"))
    a = ap.parse_args()
    # Akış betiği `python3 -I` ile çalıştırır; -I betik klasörünü sys.path'e eklemez, yardımcı modüller buradan bulunur.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    if a.yalniz_evds:
        sys.exit(gun_ici_guncelle(a.cikti))
    if not a.os:
        ap.error("--os gerekli (veya --yalniz-evds)")
    os_kok = Path(a.os).resolve()
    klasorler = gunluk_klasorler(os_kok)

    faiz_dosyalari = sorted(os_kok.glob("outputs/*/faiz_monitoru/raw/faiz_veri.json"))
    faiz = (oku_json(faiz_dosyalari[-1]) or {}).get("veri") if faiz_dosyalari else None

    out = {"olusturma_zamani": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "kaynak_donem": klasorler[0].name if klasorler else None,
           "turkiye": {}, "merkez_bankalari": {}}
    tr = out["turkiye"]

    kararlar = politika_kararlari(os_kok)
    adlar = {"TCMB": "Türkiye", "Fed": "ABD", "ECB": "Euro Bölgesi",
             "İngiltere Merkez Bankası": "İngiltere", "Japonya Merkez Bankası": "Japonya"}
    for banka, k in kararlar.items():
        out["merkez_bankalari"][banka] = {"ulke": adlar.get(banka, banka), **k}
    if "TCMB" in kararlar:
        tr["politika_faizi"] = kararlar["TCMB"]

    t = tufe(klasorler, faiz)
    if t:
        tr["tufe_yillik"] = t

    if faiz:
        b = faiz.get("turkiye", {}).get("enflasyon_ve_reel_faiz", {}).get("tufe_beklenti_12ay", {})
        if b.get("durum") == "alindi":
            tr["tufe_beklenti_12ay"] = {"deger": b["son_deger"], "tarih": b["son_tarih"],
                                        "onceki": b.get("onceki_deger"), "ad": b.get("ad"),
                                        "kaynak": b.get("kaynak"), "url": b.get("url")}

    cds = ilk_bulunan(klasorler, "cds.json")
    if cds:
        v = cds["veri"]
        tr["cds_5y"] = {"deger": v["son_deger"], "tarih": v["son_tarih"], "onceki": v.get("onceki_deger"),
                        "kaynak": "worldgovernmentbonds.com", "url": v.get("url")}
        g = ilk_bulunan(klasorler, "gosterge.json")
        gc = (g or {}).get("veri", {}).get("gostergeler", {}).get("cds", {})
        if gc.get("son_tarih") == v["son_tarih"]:
            tr["cds_5y"]["degisim_1_hafta"] = gc.get("1_hafta_degisim")
            if gc.get("1_hafta_once_tarih") and gc.get("1_hafta_once_deger") is not None:
                tr["cds_5y"]["hafta_once_tarih"] = gc["1_hafta_once_tarih"]
                tr["cds_5y"]["hafta_once_deger"] = gc["1_hafta_once_deger"]

    tahvil = ilk_bulunan(klasorler, "tahvil.json")
    if tahvil:
        for ad in ("tr_2y", "tr_10y"):
            s = tahvil["veri"]["seriler"].get(ad, {})
            if s.get("durum") == "alindi":
                tr[ad] = {"deger": s["son_deger"], "tarih": s["son_gozlem_tarihi"], "onceki": s.get("onceki_deger"),
                          "ad": s.get("ad"), "kaynak": "doviz.com", "url": s.get("kaynak_url")}
    gecmis = seri_csv(os_kok / "data" / "tahvil" / "tr_2y.csv")
    if gecmis:
        tr["tr_2y_gecmis"] = {"seri": gecmis, "kaynak": "doviz.com",
                              "url": "https://www.doviz.com/tahvil/tr-2-yillik-tahvil/tarihsel-veri"}

    eski = oku_json(a.cikti) or {}
    eski_tr = eski.get("turkiye", {})
    kredi_serileri(tr, eski_tr)

    # Türkiye 2 yıllık tahvil, haftalık 3 yıl: doviz.com başlangıç verisi + macrolenz-os günlük kaydı
    t2 = haftalik(csv_noktalar(GECMIS / "tr_2y_haftalik.csv") + csv_noktalar(os_kok / "data" / "tahvil" / "tr_2y.csv"))
    if t2:
        tr["tr_2y_haftalik"] = {"seri": t2, "kaynak": "doviz.com",
                                "url": "https://www.doviz.com/tahvil/tr-2-yillik-tahvil/tarihsel-veri"}

    # Türkiye 5 yıllık CDS, haftalık 3 yıl: worldgovernmentbonds.com başlangıç verisi + günlük cds.json kayıtları
    cds_n = csv_noktalar(GECMIS / "cds_5y_haftalik.csv")
    for k in sorted(klasorler, key=lambda p: p.name):
        d = oku_json(k / "raw" / "cds.json")
        v = (d or {}).get("veri") or {}
        if d and d.get("durum") == "tamam" and v.get("son_tarih"):
            cds_n.append((v["son_tarih"], float(v["son_deger"])))
            if v.get("onceki_tarih"):
                cds_n.append((v["onceki_tarih"], float(v["onceki_deger"])))
    cs = haftalik(cds_n)
    if cs:
        tr["cds_5y_haftalik"] = {"seri": cs, "kaynak": "worldgovernmentbonds.com",
                                 "url": "https://www.worldgovernmentbonds.com/cds-historical-data/turkey/5-year/"}

    # TCMB politika faizi (bir hafta repo) yürürlük tarihleri: TCMB sayfası + yeni PPK kararları
    pol = csv_noktalar(GECMIS / "tcmb_politika_faizi.csv")
    if "TCMB" in kararlar and kararlar["TCMB"]["deger"] is not None:
        k = kararlar["TCMB"]
        yururluk = (date.fromisoformat(k["karar_tarihi"]) + timedelta(days=1)).isoformat()
        if not pol or yururluk > pol[-1][0]:
            pol.append((yururluk, k["deger"]))
    if pol:
        tr["politika_faizi_gecmis"] = {"degisimler": [{"t": t, "v": v} for t, v in sorted(pol)],
                                       "kaynak": "TCMB (bir hafta vadeli repo)",
                                       "url": "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Temel+Faaliyetler/Para+Politikasi/Merkez+Bankasi+Faiz+Oranlari/1+Hafta+Repo"}

    # Sonraki toplantı: karar tablosunda yoksa resmi takvimden (data/gecmis/toplanti_takvimi.csv)
    takvim = {}
    try:
        with (GECMIS / "toplanti_takvimi.csv").open(encoding="utf-8") as f:
            for r in csv.DictReader(f, delimiter=";"):
                takvim.setdefault(r["banka"], []).append((r["karar_tarihi"], r["kaynak"]))
    except OSError:
        pass
    bugun = date.today().isoformat()
    for banka, k in out["merkez_bankalari"].items():
        gelecek = sorted(x for x in takvim.get(banka, []) if x[0] >= bugun)
        k["toplantilar"] = [t for t, _ in gelecek]
        if gelecek:
            k["takvim_url"] = gelecek[0][1]
        if (not k.get("sonraki_toplanti") or k["sonraki_toplanti"] < bugun) and gelecek:
            k["sonraki_toplanti"] = gelecek[0][0]
        # Toplantı günü geçtiği halde karar tablosuna satır eklenmediyse sabah akışı uyarılır (2026-12-23)
        gecen = sorted(t for t, _ in takvim.get(banka, []) if t < bugun)
        if gecen and gecen[-1] > k["karar_tarihi"]:
            print(f"KARAR EKSİK: {banka} {gecen[-1]} toplantısı politika_kararlari.csv'de yok (tablodaki son karar {k['karar_tarihi']})")

    # Türkiye 10 yıllık tahvil faizi (ay sonu): başlangıç verisi + macrolenz-os günlük kaydı
    t10 = aylik_son(csv_noktalar(GECMIS / "tr_10y_aylik.csv") + csv_noktalar(os_kok / "data" / "tahvil" / "tr_10y.csv"))
    evds_bolumleri(tr, eski_tr, t10)
    try:  # Reel kur ve dış ticaret karşılama oranı (data/reelkur_ticaret.json; alınamazsa önceki dosya korunur)
        import reelkur_ticaret
        reelkur_ticaret.guncelle()
    except Exception as e:  # noqa: BLE001
        print(f"reelkur_ticaret atlandı: {e}")
    try:  # TÜİK grafikleri (macrolenz-os data/tuik, GitHub Actions ile güncellenir; alınamazsa önceki data/tuik.json korunur)
        import tuik_veri
        tuik_veri.guncelle(os_kok)
    except Exception as e:  # noqa: BLE001
        print(f"tuik_veri atlandı: {e}")

    try:  # Konteyner navlun endeksleri (data/navlun.json; haftalık, alınamazsa önceki dosya korunur)
        import navlun
        navlun.guncelle()
    except Exception as e:  # noqa: BLE001
        print(f"navlun atlandı: {e}")
    try:  # Barro, ikiz açık, işsizlik-istihdam, sanayi üretimi (data/makro_seriler.json; alınamazsa önceki dosya korunur)
        import makro_seriler
        makro_seriler.guncelle(tr)
    except Exception as e:  # noqa: BLE001
        print(f"makro_seriler atlandı: {e}")
    try:  # Carry getirisi ve seçim takvimi (data/carry.json; alınamazsa önceki dosya korunur)
        sys.path.insert(0, str(Path(__file__).resolve().parent / "carry"))
        import carry_getirisi
        carry_getirisi.guncelle(Path(__file__).resolve().parent.parent / "data" / "carry.json",
                                [(p["t"], p["v"]) for p in tr.get("politika_faizi_gecmis", {}).get("degisimler", [])])
    except Exception as e:  # noqa: BLE001
        print(f"carry atlandı: {e}")
    try:  # Türkiye USD eurobond getirileri (günlük bülten; alınamazsa önceki değer korunur)
        import eurobond
        tr["eurobond"] = eurobond.site_verisi(eski_tr.get("eurobond"))
    except Exception as e:  # noqa: BLE001
        print(f"eurobond alınamadı, önceki değer korundu: {e}")
        if eski_tr.get("eurobond"):
            tr["eurobond"] = eski_tr["eurobond"]

    try:  # Günlük Hazine Özeti (ana sayfa): yukarıdaki verilerden şablonla, en sonda üretilir (alınamazsa önceki korunur)
        import hazine_ozeti
        tr["hazine_ozeti"] = hazine_ozeti.hesapla(out, os_kok)
    except Exception as e:  # noqa: BLE001
        print(f"hazine_ozeti atlandı: {e}")
        if eski_tr.get("hazine_ozeti"):
            tr["hazine_ozeti"] = eski_tr["hazine_ozeti"]

    try:  # Grafik notları: son gözlem, son çekim ve sıradaki yayın tarihi (alınamazsa önceki korunur)
        out["tazelik"] = tazelik_modulu().derle(out, eski, os.environ.get("EVDS_API_KEY"))
    except Exception as e:  # noqa: BLE001
        print(f"tazelik atlandı: {e}")
        if eski.get("tazelik"):
            out["tazelik"] = eski["tazelik"]

    site_yaz(a.cikti, out)
    print(f"yazıldı: {a.cikti}  ({', '.join(tr.keys())})")

    # ZihniSinir rejim sinyali (data/fx_regime_signal.json, 2026-12-21): yeni site.json + sabah CDS çekimi (TR, ABD).
    # Hata olursa önceki dosya korunur; site.json etkilenmez.
    try:
        import fx_rejim_sinyali
        fx_rejim_sinyali.main(["--site", str(a.cikti), "--os", str(os_kok), "--fred-onbellek-yazma"])
    except Exception as e:  # noqa: BLE001
        print(f"fx_rejim_sinyali atlandı: {e}")


if __name__ == "__main__":
    main()
