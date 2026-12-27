#!/usr/bin/env python3
"""Likidite ve finansal koşullar masası: para arzı, kredi, fonlama, rezerv, CDS, GSYH; Finansal Sıkılık Endeksi (FKE) ve Likidite Endeksi.

makro_seriler.guncelle() sabah ve gün içi akışta çağırır; çıktı data/makro_seriler.json "likidite". Veri EVDS'den gelir;
CDS, politika faizi kararları ve günlük net rezerv site.json'daki (turkiye) mevcut akıştan okunur. Eksik gözlem doldurulmaz (None).
Endeksler MacroLenz modelidir, TCMB'nin resmî endeksi değildir. Ağırlık ve referans dönemi yalnız aşağıdaki sabitlerden değişir.
"""
import csv
import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
GECMIS = KOK / "data" / "gecmis"
BAS = date(2018, 12, 1)            # hesap başlangıcı (yıllık büyüme için bir yıl önceden)
ILK_AY = "2020-12"                 # dosyaya yazılan ilk ay (5 yıl ve bir önceki yılın karşılaştırması)
REFERANS = ("2024-12", "2026-11")  # sabit 24 aylık standartlaştırma penceresi (Baris, 2026-12-27; önce 60 aydı); yeni ay geldikçe geçmiş değerler oynamaz

# Ana model CDS içerir (Baris, 2026-12-27). İstemdeki dört bileşenin oranı korunur, hepsi 0,80 ile küçültülür; CDS hariç model yalnız karşılaştırma içindir
AGIRLIK_FKE = {"reel_faiz": 0.24, "marj": 0.20, "reel_kredi": -0.20, "oynaklik": 0.16, "cds": 0.20}
AGIRLIK_FKE_CDSSIZ = {"reel_faiz": 0.30, "marj": 0.25, "reel_kredi": -0.25, "oynaklik": 0.20}
AGIRLIK_LIKIDITE = {"reel_m2": 0.50, "reel_kredi": 0.50}
YATAY = 0.25                       # 3 aylık endeks değişimi bu bandın içindeyse yön "yatay" (standart sapma)

M = {"m1": "TP.HPBITABLO1.2", "m2": "TP.HPBITABLO1.11", "m3": "TP.HPBITABLO1.18"}
KREDI_TL, KREDI_YP = (["TP.HPBITABLO2." + n for n in s] for s in (("24", "33", "36"), ("28", "34", "37")))
KREDI_TL_ARSIV, KREDI_YP_ARSIV = (["TP.KREDI.L0" + n for n in s] for s in (
    ("12", "33", "37", "44", "48", "51", "56", "59", "62"), ("22", "34", "40", "45", "49", "52", "57", "60", "63")))
MEVDUAT, MEVDUAT_ARSIV = ["TP.HPBITABLO2.2", "TP.HPBITABLO2.16"], "TP.MEVDUAT.I114"
YENI_TABLO = date(2024, 6, 28)     # haftalık bülten bu tarihten itibaren yeni tabloda; öncesi arşiv tablosundan
TICARI, MEVDUAT_FAIZ = "TP.KTF18", "TP.TRY.MT06"
FONLAMA, AOFM, SERBEST = "TP.APIFON3", "TP.APIFON4", "TP.PPIBSM"
TUFE, BEKLENTI, USD = "TP.GENENDEKS.T1", "TP.PKAUO.S01.E.U", "TP.DK.USD.A.YTL"
GSYH = "TP.GSYIH20.BY.B1GQ"
BIS = ["TP.BISKREDIGSYIH.QTR1", "TP.BISKREDIGSYIH.QTR2", "TP.BISKREDIGSYIH.QTR3"]
REZERV = {"toplam": "TP.AB.TOPLAM", "altin": "TP.AB.C1", "doviz": "TP.AB.C2"}


AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]


# ---------- Saf hesaplar (tests/test_likidite.py) ----------
def reel_buyume(nominal, enflasyon):
    """Yüzde girer, yüzde çıkar: (1 + nominal) / (1 + enflasyon) - 1."""
    return None if None in (nominal, enflasyon) else ((1 + nominal / 100) / (1 + enflasyon / 100) - 1) * 100


reel_faiz = reel_buyume            # beklenen reel faiz aynı Fisher bağıntısıdır


def aylik_son(seri):
    """{ay: (tarih, değer)}: ay içinde yayımlanan son gözlem."""
    return {t.isoformat()[:7]: (t, v) for t, v in sorted(seri) if v is not None}


def aylik_ort(seri):
    k = {}
    for t, v in seri:
        if v is not None:
            k.setdefault(t.isoformat()[:7], []).append(v)
    return {a: sum(v) / len(v) for a, v in k.items()}


def yil_once(seri, t, tolerans=4):
    """Bir yıl önceki aynı haftanın gözlemi (364 gün, en çok 4 gün kayma); yoksa None."""
    return min(((abs((x - (t - timedelta(days=364))).days), v) for x, v in seri if abs((x - (t - timedelta(days=364))).days) <= tolerans), default=(0, None))[1]


def yillik(seri):
    """{ay: yıllık yüzde değişim}. Ay tamamlanmadıysa da pay ve payda aynı haftadır."""
    r = {}
    for a, (t, v) in aylik_son(seri).items():
        o = yil_once(seri, t)
        if o:
            r[a] = (v / o - 1) * 100
    return r


def kur_etkisiz(tl, usd):
    """{ay: yıllık yüzde}. tl: [(t, TL kredi)], usd: {t: (YP kredinin TL karşılığı, kur)}. YP kısım iki tarihte de bir yıl önceki kurla çevrilir."""
    r, yp = {}, [(t, x[0] / x[1], x[1]) for t, x in usd.items()]
    for a, (t, v) in aylik_son(tl).items():
        o, od, k = yil_once(tl, t), yil_once([(x, d) for x, d, _ in yp], t), yil_once([(x, y) for x, _, y in yp], t)
        if t in usd and None not in (o, od, k):
            r[a] = ((v + usd[t][0] / usd[t][1] * k) / (o + od * k) - 1) * 100
    return r


def oynaklik(kur, en_az=10):
    """{ay: günlük logaritmik getirilerin ay içi örneklem standart sapması, yüzde}. En az 10 gözlem yoksa hesaplanmaz."""
    k, s = {}, sorted(kur)
    for (_, a), (t, b) in zip(s, s[1:]):
        k.setdefault(t.isoformat()[:7], []).append(math.log(b / a) * 100)
    r = {}
    for a, g in k.items():
        if len(g) >= en_az:
            o = sum(g) / len(g)
            r[a] = math.sqrt(sum((x - o) ** 2 for x in g) / (len(g) - 1))
    return r


def olcek(seri, pencere=REFERANS):
    """Referans dönemi ortalaması ve standart sapması. Penceredeki aylardan biri bile eksikse hata: endeks sessizce kaymaz."""
    beklenen = aylar(*pencere)
    x = [seri.get(a) for a in beklenen]
    if any(v is None for v in x):
        raise RuntimeError("referans döneminde eksik ay: " + ", ".join(a for a, v in zip(beklenen, x) if v is None)[:80])
    o = sum(x) / len(x)
    return o, math.sqrt(sum((v - o) ** 2 for v in x) / (len(x) - 1))


def aylar(a, b):
    y, m = map(int, a.split("-"))
    r = []
    while f"{y}-{m:02d}" <= b:
        r.append(f"{y}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return r


def endeks(bilesen, agirlik, pencere=REFERANS):
    """Ağırlıklı standart puan toplamı, kendi ortalama ve sapmasıyla yeniden ölçeklenir. Katkılar endekse toplanır.
    Bir bileşeni eksik ay için endeks hesaplanmaz; ağırlıklar kalan bileşenlere dağıtılmaz."""
    ol = {k: olcek(bilesen[k], pencere) for k in agirlik}
    ortak = sorted(set.intersection(*({a for a, v in bilesen[k].items() if v is not None} for k in agirlik)))
    ham = {a: {k: w * (bilesen[k][a] - ol[k][0]) / ol[k][1] for k, w in agirlik.items()} for a in ortak}
    o, s = olcek({a: sum(h.values()) for a, h in ham.items()}, pencere)
    # Ham toplamın referans ortalaması sıfırdır (bileşenler standart), katkılar yalnız sapmaya bölünür
    return {a: {"v": (sum(h.values()) - o) / s, "katki": {k: x / s for k, x in h.items()}} for a, h in ham.items()}


def yon(fark, esik=YATAY):
    return None if fark is None else "yatay" if abs(fark) < esik else "artıyor" if fark > 0 else "azalıyor"


def politika_ort(degisimler, a, bugun):
    """Ayın takvim günü ağırlıklı politika faizi; cari ayda bugüne kadar."""
    y, m = map(int, a.split("-"))
    g, son, t = [], None, date(y, m, 1)
    while t.month == m and t <= bugun:
        son = next((v for d, v in reversed(degisimler) if d <= t.isoformat()), None)
        g.append(son)
        t += timedelta(days=1)
    return None if not g or None in g else sum(g) / len(g)


def ceyrek(a):
    y, m = a.split("-")
    return f"{y}-Ç{(int(m) + 2) // 3}"


def ceyrekler(gsyh, kredi):
    """gsyh: [(çeyrek başı, bin TL)], kredi: [(t, bin TL)] haftalık. Kredi, çeyreğin son ayındaki son gözlemdir; büyüme aynı çeyrektir."""
    ks, kb, r = aylik_son(kredi), yillik(kredi), []
    for i, (t, v) in enumerate(gsyh):
        if i < 4:
            continue
        a = f"{t.year}-{t.month + 2:02d}"
        g = (v / gsyh[i - 4][1] - 1) * 100
        r.append({"c": ceyrek(a), "a": a, "gsyh": g, "kredi": kb.get(a), "fark": kb[a] - g if a in kb else None,
                  "oran": ks[a][1] / sum(x for _, x in gsyh[i - 3:i + 1]) * 100 if a in ks else None})
    return r


def yz(x, n=1):
    """%3,2 ve eksi için -%3,2"""
    return ("-" if round(x, n) < 0 else "") + "%" + f"{abs(x):.{n}f}".replace(".", ",")


def sy(x, n=2, isaret=False):
    t = f"{x:+.{n}f}" if isaret else f"{x:.{n}f}"
    return re.sub(r"^[+-](?=0(\.0*)?$)", "", t).replace(".", ",")


def ay_ad(a):
    return f"{AY[int(a[5:7]) - 1]} {a[:4]}"


def matris(dfke, dlik):
    """Son 3 aylık değişimlerin işaretine göre dört bölgeden biri; değişim küçükse de en yakın bölge seçilir. Biri eksikse None."""
    if dfke is None or dlik is None:
        return None
    return ("likidite_artiyor" if dlik >= 0 else "likidite_azaliyor") + ("_siki" if dfke >= 0 else "_gevsek")


def okuma(out):
    """Durum paneli ve otomatik yorum. Yalnız hesaplanan değerlerden yazılır; neden sonuç, tahmin ve öneri içermez."""
    s, g, sn = {x["a"]: x for x in out["aylik"]}, out["gun"], out["son"]
    dolu = [x["a"] for x in out["aylik"] if x["fke"] is not None and x["lik"] is not None]
    a = dolu[-1]
    x = s[a]

    def once(ay, n):
        y, m = map(int, ay.split("-"))
        k = y * 12 + m - 1 - n
        return s.get(f"{k // 12}-{k % 12 + 1:02d}", {})

    def fark(alan, n, ay=a):
        o = once(ay, n).get(alan)
        return None if o is None or s[ay].get(alan) is None else s[ay][alan] - o
    f1, f3, f12, l1, l3, l12 = (fark(k, n) for k in ("fke", "lik") for n in (1, 3, 12))
    kisa = {"artıyor": "yükseldi", "azalıyor": "geriledi", "yatay": "yatay"}
    d = []

    def ekle(ad, sonuc, neden, donem, ton=0):
        d.append({"ad": ad, "sonuc": sonuc, "neden": neden, "donem": donem, "ton": ton})
    seviye = "ortalamaya yakın" if abs(x["fke"]) < YATAY else "sıkı" if x["fke"] > 0 else "gevşek"
    if f3 is not None:
        ekle("Finansal koşullar", f"24 aylık {'ortalamaya yakın' if seviye == 'ortalamaya yakın' else 'ortalamadan ' + seviye}; 3 ayda {dict(kisa, artıyor='sıkılaştı', azalıyor='gevşedi')[yon(f3)]}",
             f"FKE {sy(x['fke'], isaret=True)}, 3 aylık değişim {sy(f3, isaret=True)}", a, 0 if seviye == "ortalamaya yakın" else -1 if x["fke"] > 0 else 1)
    if l3 is not None:
        ekle("Likidite", f"24 aylık ortalama{'ya yakın' if abs(x['lik']) < YATAY else 'nın üzerinde' if x['lik'] > 0 else 'nın altında'}; 3 ayda {kisa[yon(l3)]}",
             f"Likidite Endeksi {sy(x['lik'], isaret=True)}, 3 aylık değişim {sy(l3, isaret=True)}", a, 0 if abs(x["lik"]) < YATAY else 1 if x["lik"] > 0 else -1)
    for ad, r, n, son in (("Reel para arzı (M2)", "m2_r", "m2_y", "küçülüyor"), ("Reel kredi", "kr_r", "kr_y", "küçülüyor")):
        ekle(ad, "Yıllık olarak " + ("büyüyor" if x[r] > 0 else son), f"nominal {yz(x[n])}, TÜFE {yz(x['tufe'])}, reel {yz(x[r])}", a, 1 if x[r] > 0 else -1)
    b = max(k["a"] for k in out["aylik"] if k["rf"] is not None)
    ekle("Para politikası", "Beklenen reel faiz " + ("pozitif" if s[b]["rf"] > 0 else "negatif"),
         f"politika faizi {yz(s[b]['pol'])}, 12 ay sonrası TÜFE beklentisi {yz(s[b]['bek'])}, beklenen reel faiz {yz(s[b]['rf'])}", b, 0)
    cg, k3 = out["cds"][-1], once(sn["cds"][:7], 3).get("a")   # üç ay önceki aynı gün veya ondan önceki son gözlem
    ck = [x for t, x in out["cds"] if k3 and t <= f"{k3}{cg[0][7:]}"]
    c3 = cg[1] - ck[-1] if ck else None
    if c3 is not None:
        yatay = abs(c3) < 10
        ekle("Ülke risk primi", "3 ayda " + ("yatay" if yatay else "yükseldi" if c3 > 0 else "geriledi"), f"5 yıllık CDS {sy(cg[1], 0)} bp, 3 aylık değişim {sy(c3, 0, True)} bp", sn["cds"], 0 if yatay else -1 if c3 > 0 else 1)
    n = sn["net"][:7]
    n3 = fark("sh", 3, n)
    if n3 is not None:
        yatay = abs(n3) < 2
        ekle("Döviz rezervi", f"Swap hariç net rezerv {ay_ad(once(n, 3)['a'])} sonuna göre " + ("yatay" if yatay else "arttı" if n3 > 0 else "azaldı"),
             f"swap hariç net {sy(s[n]['sh'], 1)} milyar dolar, değişim {sy(n3, 1, True)} milyar dolar", sn["net"], 0 if yatay else 1 if n3 > 0 else -1)
    q = out["ceyrek"][-1]
    if q["fark"] is not None:
        ekle("Kredi ve ekonomi", "Kredi nominal GSYH'den " + ("hızlı" if q["fark"] > 0 else "yavaş") + " büyüdü",
             f"kredi {yz(q['kredi'])}, nominal GSYH {yz(q['gsyh'])}, fark {sy(q['fark'], 1, True)} puan", q["c"], 0)

    KAT = {"reel_faiz": "beklenen reel faiz", "marj": "ticari kredi marjı", "reel_kredi": "reel kredi büyümesi", "oynaklik": "kur oynaklığı", "cds": "5 yıllık CDS"}
    kt = sorted(x["katki"].items(), key=lambda k: k[1])
    y = [f"{ay_ad(a)} itibarıyla Finansal Sıkılık Endeksi {sy(x['fke'], isaret=True)} standart sapmadadır. Sıfır, {ay_ad(REFERANS[0])} ile {ay_ad(REFERANS[1])} arasındaki ortalamayı gösterir; "
         f"koşullar bu ortalamaya {'yakındır' if seviye == 'ortalamaya yakın' else 'göre daha sıkıdır' if seviye == 'sıkı' else 'göre daha gevşektir'}.",
         f"Endekse en çok sıkılaştırıcı katkı {KAT[kt[-1][0]]} ({sy(kt[-1][1], isaret=True)}), en çok gevşetici katkı {KAT[kt[0][0]]} ({sy(kt[0][1], isaret=True)}) kaleminden gelmiştir."
         if kt[-1][1] > 0 > kt[0][1] else "Bütün bileşenler endekse aynı yönde katkı vermiştir.",
         f"Likidite Endeksi {sy(x['lik'], isaret=True)} düzeyindedir. Yıllık reel M2 büyümesi {yz(x['m2_r'])}, yıllık reel kredi büyümesi {yz(x['kr_r'])} olmuştur."]
    if f12 is not None and l12 is not None:
        y.append(f"Son 12 ayda FKE {sy(f12, isaret=True)}, Likidite Endeksi {sy(l12, isaret=True)} değişmiştir.")
    if x["kr_fx"] is not None:
        y.append(f"Kredi büyümesi nominal olarak {yz(x['kr_y'])}, kur etkisinden arındırıldığında {yz(x['kr_fx'])} düzeyindedir.")
    y.append(f"Bu okuma farklı tarihli verileri bir araya getirir: endeksler {ay_ad(a)}, CDS ve net rezerv {int(sn['cds'][8:])} {ay_ad(sn['cds'])}, GSYH {sn['gsyh']}. "
             "Birlikte hareket eden göstergeler arasında neden sonuç ilişkisi kurulmaz.")
    out["durum"], out["yorum"] = d, y
    out["yon"] = {"ay": a, "fke1": f1, "fke3": f3, "fke12": f12, "lik1": l1, "lik3": l3, "lik12": l12, "matris": matris(f3, l3)}
    out["yon"] = {k: round(z, 3) if isinstance(z, float) else z for k, z in out["yon"].items()}
    return out


def yuvarla(x, n=2):
    if isinstance(x, float):
        return round(x, n)
    if isinstance(x, dict):
        return {k: yuvarla(v, n) for k, v in x.items()}
    return [yuvarla(v, n) for v in x] if isinstance(x, list) else x


# ---------- Veri ----------
def topla(d, kodlar, bitis=None):
    """Aynı tarihte tüm kalemleri olan gözlemlerin toplamı."""
    s = [dict(d[k]) for k in kodlar]
    return {t: sum(x[t] for x in s) for t in sorted(set.intersection(*(set(x) for x in s))) if bitis is None or t < bitis}


def cek():
    import build_site_data as b

    def al(kodlar, bas=BAS, **k):
        d = b.evds_cek(kodlar, bas, **k)
        if not d or not all(d.get(x) for x in kodlar):
            raise RuntimeError("EVDS serisi alınamadı: " + ", ".join(x for x in kodlar if not (d or {}).get(x)))
        return d
    v = al(list(M.values()))
    v.update(al(KREDI_TL + KREDI_YP + MEVDUAT, YENI_TABLO))
    v.update(al(KREDI_TL_ARSIV + KREDI_YP_ARSIV, bit=YENI_TABLO))
    v.update(al([MEVDUAT_ARSIV], bit=YENI_TABLO))
    v.update(al([TICARI, MEVDUAT_FAIZ]))
    # Günlük fonlama serilerinin aylık ortalaması EVDS'de alınır; son günlük gözlem ayrıca istenir
    v["fon_ay"] = al([FONLAMA, AOFM, SERBEST], frekans=5, toplama="avg")
    v["fon_son"] = al([FONLAMA, AOFM, SERBEST], date.today() - timedelta(days=45))
    v.update(al([TUFE, BEKLENTI]))
    v[USD] = b.evds_parcali(USD, BAS)
    if not v[USD]:
        raise RuntimeError("USD/TL alınamadı")
    v.update(al([GSYH]))
    v.update(al(BIS))
    v.update(al(list(REZERV.values())))
    kod = ["TP.AB.A02", "TP.AB.A11", "TP.AB.A14", USD, "TP.SWAPTEKTAR.TOTALSTOKALIMYONLU", "TP.SWAPTEKTAR.TOTALSTOKSATIMYONLU"]
    v["net"] = b.net_rezerv_seri(al(kod, b.KALIBRASYON["tarih"], frekans=2))
    v["net_arsiv"] = net_arsiv(b.KALIBRASYON)
    return v


def net_arsiv(kal, yol=GECMIS / "net_rezerv_aylik.csv"):
    """Ay sonu net rezerv geçmişi: ham tutar ve swap stoku sabittir, kalibrasyon okuma sırasında uygulanır (net_rezerv_seri ile aynı formül)."""
    with Path(yol).open(encoding="utf-8") as f:
        s = [(date.fromisoformat(r["tarih"]), float(r["ham_net_milyar_usd"]), float(r["swap_stoku_milyar_usd"])) for r in csv.DictReader(f, delimiter=";")]
    ham0, stok0 = KALIBRASYON_HAM
    fark = kal["net_rezerv"] - kal["swap_haric_net_rezerv"]
    return [{"t": t.isoformat(), "net": h - ham0 + kal["net_rezerv"], "swap_haric": h - ham0 + kal["net_rezerv"] - fark + (st - stok0)} for t, h, st in s]


# Kalibrasyon gününün (13 Kasım 2026) ham net rezervi ve yurt içi swap stoku, milyar dolar; KALIBRASYON tarihi değişirse yeniden hesaplanır
KALIBRASYON_HAM = ((8088794012.0 - 726338543.0 - 5213415888.0) / 50.1691 / 1e6, 3.87851336)


def cds_noktalar(tr):
    import build_site_data as b
    n = {}
    for d in ("cds_tr_5y_wgb_haftalik.csv", "cds_tr_5y_gunluk_baris.csv"):
        n.update(dict(b.csv_noktalar(GECMIS / d)))
    n.update({p["t"]: p["v"] for p in (tr.get("cds_5y_haftalik") or {}).get("seri", [])})
    g = tr.get("cds_5y") or {}
    if g.get("tarih") and g.get("deger") is not None:
        n[g["tarih"]] = g["deger"]
    return sorted((date.fromisoformat(t), v) for t, v in n.items())


def hesapla(v, tr, bugun=None):
    bugun = bugun or date.today()
    # Kredi ve mevduat: arşiv + yeni tablo
    tl = {**topla(v, KREDI_TL_ARSIV, YENI_TABLO), **topla(v, KREDI_TL)}
    yp = {**topla(v, KREDI_YP_ARSIV, YENI_TABLO), **topla(v, KREDI_YP)}
    kredi = sorted((t, x + yp[t]) for t, x in tl.items() if t in yp)
    mev = {**{t: x for t, x in v[MEVDUAT_ARSIV] if t < YENI_TABLO}, **topla(v, MEVDUAT)}
    kur = dict(v[USD])

    def kur_gun(t):
        return next((kur[t - timedelta(days=i)] for i in range(8) if t - timedelta(days=i) in kur), None)
    ypk = {t: (x, kur_gun(t)) for t, x in yp.items() if kur_gun(t)}

    tufe = {t.isoformat()[:7]: x for t, x in v[TUFE]}
    enf = {a: (x / tufe[o] - 1) * 100 for a, x in tufe.items() if (o := f"{int(a[:4]) - 1}{a[4:]}") in tufe}
    son_tufe = max(tufe)
    bek = {t.isoformat()[:7]: x for t, x in v[BEKLENTI]}
    deg = [(p["t"], p["v"]) for p in tr["politika_faizi_gecmis"]["degisimler"]]
    tum = aylar("2019-12", bugun.isoformat()[:7])
    pol = {a: politika_ort(deg, a, bugun) for a in tum}
    aofm = aylik_ort(v["fon_ay"][AOFM])
    ticari, mevf = aylik_ort(v[TICARI]), aylik_ort(v[MEVDUAT_FAIZ])
    b_m2, b_kr = yillik(v[M["m2"]]), yillik(kredi)
    r_m2 = {a: reel_buyume(x, enf.get(a)) for a, x in b_m2.items()}
    r_kr = {a: reel_buyume(x, enf.get(a)) for a, x in b_kr.items()}
    r_faiz = {a: reel_faiz(pol.get(a), x) for a, x in bek.items()}
    marj = {a: x - mevf[a] for a, x in ticari.items() if a in mevf}
    oyn = oynaklik(v[USD])
    cds = cds_noktalar(tr)
    cds_ort, cds_son = aylik_ort(cds), aylik_son(cds)
    kr_fx = kur_etkisiz(sorted(tl.items()), ypk)

    # Endeksler yalnız tamamlanmış ay için: cari ayda oran ve oynaklık ortalamaları henüz eksiktir
    tam = {a for a in tum if a < bugun.isoformat()[:7]}
    B = {"reel_faiz": r_faiz, "marj": marj, "reel_kredi": r_kr, "oynaklik": oyn, "reel_m2": r_m2, "cds": cds_ort}
    B = {k: {a: x for a, x in s.items() if a in tam} for k, s in B.items()}
    fke, fke_cdssiz, lik = endeks(B, AGIRLIK_FKE), endeks(B, AGIRLIK_FKE_CDSSIZ), endeks(B, AGIRLIK_LIKIDITE)

    # Referans penceresinden önceki aylar 24 aylık ölçeğin çok dışında kalır (ör. 2021 sonu kur oynaklığı); endeks yalnız pencereden itibaren yayımlanır
    fke, fke_cdssiz, lik = ({a: x for a, x in e.items() if a >= REFERANS[0]} for e in (fke, fke_cdssiz, lik))

    ms = {k: aylik_son(v[c]) for k, c in M.items()}
    krs, mvs = aylik_son(kredi), aylik_son(mev.items())
    rz = {k: aylik_son(v[c]) for k, c in REZERV.items()}
    net = {x["t"][:7]: x for x in v["net_arsiv"] + v["net"]}
    fon, srb = aylik_ort(v["fon_ay"][FONLAMA]), aylik_ort(v["fon_ay"][SERBEST])

    def trn(s, a):
        return s[a][1] / 1e9 if a in s else None

    def reel_seviye(s, a):
        return s[a][1] / 1e9 * tufe[son_tufe] / tufe[a] if a in s and a in tufe else None
    satir = []
    for a in tum:
        if a < ILK_AY:
            continue
        satir.append({"a": a, **{k: trn(s, a) for k, s in ms.items()}, **{k + "r": reel_seviye(s, a) for k, s in ms.items()},
                      "m2_y": b_m2.get(a), "m2_r": r_m2.get(a), "kr_y": b_kr.get(a), "kr_r": r_kr.get(a), "kr_fx": kr_fx.get(a), "tufe": enf.get(a),
                      "km": krs[a][1] / mvs[a][1] * 100 if a in krs and a in mvs and krs[a][0] == mvs[a][0] else None,
                      "fon": fon[a] / 1000 if a in fon else None, "srb": srb[a] / 1000 if a in srb else None, "aofm": aofm.get(a),
                      "pol": pol.get(a), "bek": bek.get(a), "rf": r_faiz.get(a), "rf_aofm": reel_faiz(aofm.get(a), bek.get(a)),
                      "tic": ticari.get(a), "mevf": mevf.get(a), "marj": marj.get(a), "oyn": oyn.get(a),
                      "fke": fke[a]["v"] if a in fke else None, "katki": fke[a]["katki"] if a in fke else None,
                      "fke_cdssiz": fke_cdssiz[a]["v"] if a in fke_cdssiz else None, "lik": lik[a]["v"] if a in lik else None,
                      "lik_katki": lik[a]["katki"] if a in lik else None,
                      "cds": cds_son[a][1] if a in cds_son else None,
                      "brut": rz["toplam"][a][1] / 1000 if a in rz["toplam"] else None, "doviz": rz["doviz"][a][1] / 1000 if a in rz["doviz"] else None,
                      "altin": rz["altin"][a][1] / 1000 if a in rz["altin"] else None,
                      "net": net[a]["net"] if a in net else None, "sh": net[a]["swap_haric"] if a in net else None})
    c = ceyrekler(v[GSYH], kredi)
    bis = {ceyrek(f"{t.year}-{t.month:02d}"): {"oran": x, "trend": dict(v[BIS[1]]).get(t), "acik": dict(v[BIS[2]]).get(t)} for t, x in v[BIS[0]]}
    haftalik_cds = {}
    for t, x in cds:
        haftalik_cds[t.isocalendar()[:2]] = (t, x)
    son = {"m": v[M["m2"]][-1][0], "kredi": kredi[-1][0], "mevduat": max(mev), "faiz": v[TICARI][-1][0], "fonlama": v["fon_son"][FONLAMA][-1][0],
           "tufe": son_tufe, "beklenti": max(bek), "kur": v[USD][-1][0], "cds": cds[-1][0], "brut": v[REZERV["toplam"]][-1][0],
           "net": v["net"][-1]["t"], "gsyh": c[-1]["c"], "bis": max(bis)}
    out = yuvarla({"aylik": satir, "ceyrek": [{**x, "bis": bis.get(x["c"])} for x in c if x["a"] >= ILK_AY]}, 3)
    for x in out["ceyrek"]:
        x.pop("a")
    bis_son = {k: x for k, x in bis.items() if k >= "2020-Ç4"}
    out.update({
        "bis": yuvarla([{"c": k, **x} for k, x in sorted(bis_son.items())]),
        "cds": [[t.isoformat(), x] for t, x in haftalik_cds.values() if t.isoformat() >= ILK_AY],
        "gun": yuvarla({"fon": v["fon_son"][FONLAMA][-1][1] / 1000, "aofm": v["fon_son"][AOFM][-1][1], "srb": v["fon_son"][SERBEST][-1][1] / 1000, "pol": deg[-1][1],
                        "pol_onceki": next((x for _, x in reversed(deg) if x != deg[-1][1]), None), "pol_t": next(t for i, (t, x) in enumerate(deg) if all(y == deg[-1][1] for _, y in deg[i:]))}),
        "son": {k: x if isinstance(x, str) else x.isoformat() for k, x in son.items()},
        "model": {"referans": REFERANS, "fke": AGIRLIK_FKE, "fke_cdssiz": AGIRLIK_FKE_CDSSIZ, "likidite": AGIRLIK_LIKIDITE, "yatay": YATAY,
                  "olcek": yuvarla({k: olcek(s) for k, s in B.items()}, 3)},
        "cekildi": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    return okuma(out)


def veri(tr=None):
    if tr is None:
        tr = json.loads((KOK / "data" / "site.json").read_text(encoding="utf-8"))["turkiye"]
    return json.loads(json.dumps(hesapla(cek(), tr)))


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import makro_seriler
    d = json.loads(makro_seriler.CIKTI.read_text(encoding="utf-8"))
    d["likidite"] = veri()
    makro_seriler.yaz(d)
    print("yazıldı", d["likidite"]["aylik"][-2])
