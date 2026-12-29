#!/usr/bin/env python3
"""Günlük Hazine Özeti (ana sayfa, 2026-12-20, Baris isteği).

Sitedeki gerçek verilerden her sabah şablonla üretilen kısa, sade dilli bir özet. Amaç yön göstermek değil,
risklere dikkat çekmektir. Kurallar:
- İleriye dönük seviye, hedef veya tahmin yoktur; al/sat önerisi yoktur.
- Her cümle site.json'daki bir veri alanına bağlıdır. Alan yoksa cümle (ya da satır) hiç yazılmaz.
- Risk satırları yalnız ESIKLER'deki eşik aşılırsa görünür.
- Rakamlar gerçekleşmiş ve tarihlidir; farklı tarihli veriler "Veri tarihleri" satırında ayrıca belirtilir.
- TL yazımı, yüzde işareti rakamın solunda (%3,2), em-dash, ok ve tilde yok.

Girdi: build_site_data.py'nin ürettiği site.json sözlüğü, data/pmi.json ve macrolenz-os haftalık takvim CSV'si
(data/takvim/<YYYY-Www>.csv; varsa "Önümüzdeki günlerde izlenecekler" için).
Çıktı: site.json turkiye.hazine_ozeti. Kur, VIX ve emtia canlı olduğu için onların haftalık değişimini ve eşiklerini
sayfa (kaynak/ozet.html) /api/market verisiyle ekler; eşik değerleri buradan (istemci_esikleri) okunur.
Deneme: python3 scripts/hazine_ozeti.py [--os ../macrolenz-os] [--bugun YYYY-AA-GG] (sonucu ekrana yazar, dosyaya yazmaz).
"""
import argparse
import csv
import json
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
TR_SAAT = timezone(timedelta(hours=3))
AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
PMI_AD = "İstanbul Sanayi Odası Türkiye İmalat PMI"

# Risk eşikleri: satır yalnız eşik aşılırsa görünür. Değiştirmek için yalnız bu sözlük düzenlenir.
ESIKLER = {
    "rezerv_brut_hafta": {"deger": -3.0, "aciklama": "Brüt rezerv bir haftada en az 3 milyar dolar azalırsa"},
    "rezerv_swaphar_hafta": {"deger": -2.0, "aciklama": "Swap hariç net rezerv bir haftada en az 2 milyar dolar azalırsa"},
    "rezerv_swaphar_ay": {"deger": -5.0, "aciklama": "Swap hariç net rezerv bir ayda en az 5 milyar dolar azalırsa"},
    "rezerv_swaphar_dusuk": {"deger": 10.0, "aciklama": "Swap hariç net rezerv 10 milyar doların altındaysa"},
    "ndv_ay_yuzde": {"deger": -10.0, "aciklama": "TCMB bilançosunda net dış varlıklar bir ayda en az %10 azalırsa"},
    "kvdb_rezerv": {"deger": 100.0, "aciklama": "Kısa vadeli dış borç (kalan vade) brüt rezervin %100'ünü aşarsa"},
    "cari12_acik": {"deger": -30.0, "aciklama": "12 aylık cari açık 30 milyar doları aşarsa"},
    "cari12_3ay": {"deger": -3.0, "aciklama": "12 aylık cari açık son 3 ayda en az 3 milyar dolar genişlerse"},
    "pmi_genel": {"deger": 50.0, "aciklama": f"{PMI_AD} 50 eşiğinin altındaysa"},
    "pmi_sektor_pay": {"deger": 0.6, "aciklama": "PMI sektörlerinin en az %60'ı 50 eşiğinin altındaysa"},
    "cds_hafta": {"deger": 25.0, "aciklama": "5 yıllık CDS bir haftada en az 25 baz puan artarsa"},
    "tr2y_hafta": {"deger": 100.0, "aciklama": "2 yıllık tahvil faizi bir haftada en az 100 baz puan artarsa"},
    "beklenti_artis": {"deger": 0.25, "aciklama": "12 ay sonrası TÜFE beklentisi bir önceki ankete göre en az 0,25 puan artarsa"},
    "reel_faiz": {"deger": 0.0, "aciklama": "Politika faizi 12 ay sonrası TÜFE beklentisinin altına inerse (ex ante reel faiz negatif)"},
}
REZERV_DUSUS = ("rezerv_brut_hafta", "rezerv_swaphar_hafta", "rezerv_swaphar_ay")   # düşüş eşikleri; rezerv_swaphar_dusuk düzey eşiğidir
# Canlı veriyle sayfada denetlenen eşikler (kaynak/ozet.html)
ISTEMCI_ESIKLERI = {
    "vix_seviye": {"deger": 25.0, "aciklama": "VIX 25'in üzerindeyse"},
    "vix_hafta_yuzde": {"deger": 20.0, "aciklama": "VIX bir haftada en az %20 artarsa"},
    "brent_hafta_yuzde": {"deger": 10.0, "aciklama": "Brent petrol bir haftada en az %10 yükselirse"},
}

# Takvim CSV'sindeki Türkiye olaylarının Türkçe adları (yalnız bu listedekiler yazılır; çevirisi olmayan olay atlanır)
TAKVIM_AD = [
    (r"^foreign exchange reserves|^cbrt fx reserves", "TCMB haftalık rezerv verisi"),
    (r"^(interest rate decision|one-week repo rate|cbrt interest rate)", "TCMB faiz kararı (PPK)"),
    (r"^inflation rate yoy", "Yıllık TÜFE"),
    (r"^inflation rate mom", "Aylık TÜFE"),
    (r"^(istanbul chamber of industry )?manufacturing pmi", PMI_AD),
    (r"^current account", "Cari işlemler dengesi"),
    (r"^balance of trade", "Dış ticaret dengesi"),
    (r"^gdp growth rate yoy", "GSYH büyümesi (yıllık)"),
    (r"^gdp growth rate qoq", "GSYH büyümesi (çeyreklik)"),
    (r"^unemployment rate", "İşsizlik oranı"),
    (r"^industrial production yoy", "Sanayi üretimi (yıllık)"),
    (r"^ppi yoy", "Yıllık ÜFE"),
    (r"^capacity utilization", "Kapasite kullanım oranı"),
    (r"^business confidence", "Reel kesim güven endeksi"),
    (r"^consumer confidence", "Tüketici güven endeksi"),
    (r"^(cbrt )?inflation report", "TCMB Enflasyon Raporu"),
    (r"^(cbrt )?(mpc )?meeting minutes|^monetary policy committee minutes", "PPK toplantı özeti"),
    (r"^budget balance", "Merkezi yönetim bütçe dengesi"),
]
TAKVIM_AY = {"oca": 1, "şub": 2, "sub": 2, "mar": 3, "nis": 4, "may": 5, "haz": 6, "tem": 7,
             "ağu": 8, "agu": 8, "eyl": 9, "eki": 10, "kas": 11, "ara": 12}


# ---------- biçim ----------
def sayi(v, d=2):
    s = f"{abs(v):,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("-" if round(v, d) < 0 else "") + s


def yuzde(v, d=2):
    return ("-" if round(v, d) < 0 else "") + "%" + sayi(abs(v), d)


def isaretli(v, d=2):
    return ("+" if round(v, d) > 0 else "") + sayi(v, d)


def tarih_tr(t, yil=True):
    if not t:
        return ""
    p = str(t)[:10].split("-")
    if len(p) == 2 or (len(p) == 3 and not p[2].isdigit()):
        return f"{AYLAR[int(p[1]) - 1]} {p[0]}"
    s = f"{int(p[2])} {AYLAR[int(p[1]) - 1]}"
    return s + (f" {p[0]}" if yil else "")


def ay_tr(t):
    """'2026-10' veya '2026-Ç3' -> 'Ekim 2026' / '2026 3. çeyrek'."""
    t = str(t)
    if "Ç" in t:
        y, c = t.split("-Ç")
        return f"{y} {c}. çeyrek"
    y, m = t[:7].split("-")
    return f"{AYLAR[int(m) - 1]} {y}"


def g(d, *yol):
    for k in yol:
        if not isinstance(d, dict) or k not in d or d[k] is None:
            return None
        d = d[k]
    return d


def deger_tarihte(seri, t, alan="v"):
    """Seride t tarihinde veya öncesindeki son gözlem."""
    b = None
    for p in seri or []:
        if p.get("t") and p["t"] <= t and p.get(alan) is not None:
            b = p
    return b


# ---------- bölümler ----------
def ne_oldu(tr, tarihler):
    maddeler = []

    # 1) Politika faizi, AOFM ve enflasyon
    p, t, b = tr.get("politika_faizi"), tr.get("tufe_yillik"), tr.get("tufe_beklenti_12ay")
    aofm = (g(tr, "aofm", "seri") or [None])[-1]
    cumleler = []
    if p and p.get("deger") is not None:
        karar = {"sabit": "sabit tutuldu", "indirim": "indirildi", "artırım": "artırıldı"}.get(p.get("karar"), "")
        c = f"TCMB politika faizi {yuzde(p['deger'])}"
        if karar and p.get("karar_tarihi"):
            c += f" ({tarih_tr(p['karar_tarihi'], False)} toplantısında {karar})"
        cumleler.append(c + ".")
        tarihler.append(("Politika faizi", f"{tarih_tr(p.get('karar_tarihi'))} PPK kararı"))
        if aofm and aofm.get("v") is not None:
            fark = aofm["v"] - p["deger"]
            if abs(fark) < 0.005:
                cumleler.append(f"Ağırlıklı ortalama fonlama maliyeti (AOFM) {yuzde(aofm['v'])} ile politika faizine eşit.")
            else:
                cumleler.append(f"Ağırlıklı ortalama fonlama maliyeti (AOFM) {yuzde(aofm['v'])}, politika faizinin "
                                f"{sayi(abs(fark))} puan {'üzerinde' if fark > 0 else 'altında'}.")
            tarihler.append(("AOFM", tarih_tr(aofm["t"])))
    if t and t.get("deger") is not None:
        c = f"{t['donem'] + ' ayı ' if t.get('donem') else ''}yıllık TÜFE {yuzde(t['deger'])}"
        if b and b.get("deger") is not None:
            c += f", piyasa katılımcılarının 12 ay sonrası beklentisi {yuzde(b['deger'])}"
        cumleler.append(c[0].upper() + c[1:] + ".")
        donem_yil = (t.get("tarih") or "")[:4]
        tarihler.append(("TÜFE", f"{t['donem']} {donem_yil if t.get('donem') != 'Aralık' else int(donem_yil) - 1}".strip()
                         if t.get("donem") else tarih_tr(t.get("tarih"))))
        if b and b.get("tarih"):
            tarihler.append(("TÜFE beklentisi", f"{ay_tr(b['tarih'][:7])} Piyasa Katılımcıları Anketi"))
    if cumleler:
        maddeler.append({"baslik": "Politika faizi ve enflasyon", "metin": " ".join(cumleler)})

    # 2) 2 ve 10 yıllık tahvil, eğri
    t2, t10 = tr.get("tr_2y"), tr.get("tr_10y")
    if t2 and t10 and t2.get("deger") is not None and t10.get("deger") is not None:
        egim = (t10["deger"] - t2["deger"]) * 100
        c = [f"2 yıllık tahvil faizi {yuzde(t2['deger'])}, 10 yıllık {yuzde(t10['deger'])}."]
        if egim < 0:
            c.append(f"Getiri eğrisi ters: kısa vade, uzun vadenin {sayi(-egim, 0)} baz puan üzerinde; "
                     "kısa vadeli borçlanma maliyeti uzun vadeye göre yüksek.")
        else:
            c.append(f"Getiri eğrisi pozitif eğimli: 10 yıllık faiz 2 yıllığın {sayi(egim, 0)} baz puan üzerinde.")
        seri = g(tr, "tr_2y_gecmis", "seri") or []
        once = deger_tarihte(seri, (date.fromisoformat(t2["tarih"]) - timedelta(days=7)).isoformat()) if t2.get("tarih") else None
        if once:
            d = (t2["deger"] - once["v"]) * 100
            c.append(f"2 yıllık faiz bir haftada {sayi(abs(d), 0)} baz puan {'yükseldi' if d > 0 else 'geriledi'}." if round(d) != 0
                     else "2 yıllık faiz bir haftada değişmedi.")
        maddeler.append({"baslik": "Tahvil faizleri ve getiri eğrisi", "metin": " ".join(c)})
        tarihler.append(("Tahvil", f"{tarih_tr(t10.get('tarih'))} kapanışı"))

    # 3) CDS (VIX ve emtia haftalık değişimi sayfada canlı veriyle eklenir)
    cds = tr.get("cds_5y")
    if cds and cds.get("deger") is not None:
        c = f"Türkiye 5 yıllık CDS primi {sayi(cds['deger'])} baz puan"
        if cds.get("degisim_1_hafta") is not None:
            d = cds["degisim_1_hafta"]
            c += (f"; bir haftada {sayi(abs(d))} baz puan {'arttı' if d > 0 else 'azaldı'}" if round(d, 2) != 0 else "; bir haftada değişmedi")
        maddeler.append({"baslik": "Risk primi ve küresel piyasalar", "metin": c + ".", "canli_ek": True})
        tarihler.append(("CDS", f"{tarih_tr(cds.get('tarih'))} kapanışı"))
    return maddeler


def riskler(tr, pmi, tarihler):
    E = {k: v["deger"] for k, v in ESIKLER.items()}
    out = []

    # TCMB rezervleri (akış tablosu: brüt, net, swap hariç net; Δ1H ve Δ1A)
    satir = {s["k"]: s for s in (g(tr, "tcmb_bilanco", "akis", "satirlar") or [])}
    brut, sh = satir.get("brut"), satir.get("swap_haric")
    cumle, tetik, yuksek = [], [], False
    if sh and sh.get("son") is not None:
        if sh.get("da1") is not None and sh["da1"] <= E["rezerv_swaphar_ay"]:
            cumle.append(f"Swap hariç net rezerv son bir ayda {sayi(-sh['da1'], 1)} milyar dolar azaldı "
                         f"({tarih_tr(sh['t'], False)} itibarıyla {sayi(sh['son'], 1)} milyar dolar).")
            tetik.append("rezerv_swaphar_ay")
        if sh.get("dh1") is not None and sh["dh1"] <= E["rezerv_swaphar_hafta"]:
            cumle.append(f"Son bir haftadaki düşüş {sayi(-sh['dh1'], 1)} milyar dolar.")
            tetik.append("rezerv_swaphar_hafta")
        if sh["son"] < E["rezerv_swaphar_dusuk"]:
            if "rezerv_swaphar_ay" not in tetik:
                c = f"Swap hariç net rezerv {sayi(sh['son'], 1)} milyar dolar ({tarih_tr(sh['t'], False)})"
                if sh.get("da1") is not None and round(sh["da1"], 1) != 0:
                    c += f"; son bir ayda {sayi(abs(sh['da1']), 1)} milyar dolar {'arttı' if sh['da1'] > 0 else 'azaldı'}"
                cumle.insert(0, c + ".")
            tetik.append("rezerv_swaphar_dusuk")
            yuksek = True
        tarihler.append(("Net rezerv", tarih_tr(sh.get("t"))))
    if brut and brut.get("dh1") is not None and brut["dh1"] <= E["rezerv_brut_hafta"]:
        cumle.append(f"Brüt rezerv {tarih_tr(brut['t'], False)} haftasında {sayi(-brut['dh1'], 1)} milyar dolar geriledi.")
        tetik.append("rezerv_brut_hafta")
    elif "rezerv_swaphar_dusuk" in tetik and brut and brut.get("t_a1") and (sh.get("da1") or 0) > 0 and (brut.get("da1") or 0) <= E["rezerv_brut_hafta"]:
        # Swap hariç net artarken brüt belirgin düştüyse yalnız artışı yazmak yanıltır
        cumle.append(f"Brüt rezerv ise {tarih_tr(brut['t_a1'], False)} ile {tarih_tr(brut['t'], False)} arasında {sayi(-brut['da1'], 1)} milyar dolar geriledi.")
    if brut and brut.get("t"):
        tarihler.append(("Brüt rezerv", f"{tarih_tr(brut['t'])} haftası"))
    if tetik:
        # Düzey ile düşüş ayrı anlatılır (2026-12-29): rezerv artarken düşüş dili kullanılmaz
        if any(k in REZERV_DUSUS for k in tetik):
            cumle.append("Rezervdeki hızlı düşüş, olası bir dış şokta TCMB'nin kullanabileceği tamponu daraltıyor.")
        else:
            cumle.append("Rezerv düzeyi düşük olduğu için, olası bir dış şokta TCMB'nin kullanabileceği tampon sınırlı.")
        out.append({"baslik": "TCMB rezervleri", "metin": " ".join(cumle), "seviye": "yuksek" if yuksek or len(tetik) > 1 else "dikkat",
                    "esikler": tetik})

    # TCMB analitik bilançosu: net dış varlıklar
    ndv, niv = satir.get("ndv"), satir.get("niv")
    if ndv and ndv.get("son") and ndv.get("da1") is not None:
        once = ndv["son"] - ndv["da1"]
        if once > 0:
            oran = ndv["da1"] / once * 100
            if oran <= E["ndv_ay_yuzde"]:
                c = (f"TCMB analitik bilançosunda net dış varlıklar son bir ayda {yuzde(-oran, 1)} azaldı "
                     f"({tarih_tr(ndv['t'], False)}).")
                if niv and niv.get("da1") is not None and niv["da1"] > 0:
                    c += " Aynı dönemde net iç varlıklar arttı; piyasaya verilen TL likidite giderek daha çok iç kaynaklardan sağlanıyor."
                c += " Bu yapı, döviz talebinin sürmesi halinde bilançonun dış şoklara duyarlılığını artırabilir."
                out.append({"baslik": "TCMB bilançosu", "metin": c, "seviye": "dikkat", "esikler": ["ndv_ay_yuzde"]})

    od = g(tr, "odemeler_dengesi", "kpi") or {}
    # Kısa vadeli dış borç / rezerv
    kv = od.get("kvdb_rezerv")
    if kv and kv.get("deger") is not None and kv["deger"] >= E["kvdb_rezerv"]:
        c = (f"Kalan vadesine göre kısa vadeli dış borcun brüt rezerve oranı {yuzde(kv['deger'], 1)} ({ay_tr(kv['donem'])})")
        if kv.get("fark") is not None and round(kv["fark"], 1) != 0:
            c += f"; oran bir ayda {sayi(abs(kv['fark']), 1)} puan {'arttı' if kv['fark'] > 0 else 'azaldı'}"
        c += ". Oranın 100'ün üzerinde olması, dış finansman koşulları sıkılaşırsa ülkenin kırılganlığının yüksek olduğunu gösterir."
        out.append({"baslik": "Kısa vadeli dış borç", "metin": c, "seviye": "yuksek" if kv.get("fark", 0) > 0 else "dikkat",
                    "esikler": ["kvdb_rezerv"]})
        tarihler.append(("Dış borç ve cari denge", ay_tr(kv["donem"])))

    # 12 aylık cari denge
    cari = od.get("cari12")
    seri = g(tr, "odemeler_dengesi", "aylik", "seri") or []
    if cari and cari.get("deger") is not None:
        tetik, c = [], []
        uc_ay = None
        if len(seri) >= 4 and seri[-1].get("cari12") is not None and seri[-4].get("cari12") is not None:
            uc_ay = seri[-1]["cari12"] - seri[-4]["cari12"]
        if cari["deger"] <= E["cari12_acik"]:
            tetik.append("cari12_acik")
        if uc_ay is not None and uc_ay <= E["cari12_3ay"]:
            tetik.append("cari12_3ay")
        if tetik:
            c.append(f"12 aylık cari açık {sayi(-cari['deger'], 1)} milyar dolar ({ay_tr(cari['donem'])}).")
            if uc_ay is not None and round(uc_ay, 1) != 0:
                c.append(f"Açık son üç ayda {sayi(abs(uc_ay), 1)} milyar dolar {'genişledi' if uc_ay < 0 else 'daraldı'}.")
            ck = od.get("cekirdek12")
            if ck and ck.get("enerji12") is not None and ck["enerji12"] < 0:
                c.append(f"Açığın ana kaynağı enerji: 12 aylık enerji dengesi {sayi(ck['enerji12'], 1)} milyar dolar; "
                         "petrol fiyatlarındaki artış cari dengeye doğrudan yansır.")
            c.append("Açığın finansmanı dış kaynak girişine bağlı kaldıkça küresel koşullardaki sıkılaşma risk oluşturur.")
            out.append({"baslik": "Cari denge", "metin": " ".join(c), "seviye": "yuksek" if "cari12_3ay" in tetik else "dikkat",
                        "esikler": tetik})

    # İSO PMI (genel endeks varsa o, yoksa sektör kırılımı)
    if pmi:
        genel = g(pmi, "genel")
        if genel and genel.get("seri") and genel.get("donemler"):
            v, t = genel["seri"][-1], genel["donemler"][-1]
            if v is not None and v < E["pmi_genel"]:
                ay_say = 0
                for x in reversed(genel["seri"]):
                    if x is None or x >= 50:
                        break
                    ay_say += 1
                c = f"{PMI_AD} {ay_tr(t)} ayında {sayi(v, 1)} ile 50 eşiğinin altında"
                c += f"; imalat sanayi {ay_say} aydır daralma bölgesinde." if ay_say > 1 else "; imalat sanayi daralma bölgesinde."
                c += " Bu tablo istihdam ve ihracat tarafında zayıflık riskine işaret ediyor."
                out.append({"baslik": "İmalat sanayi (PMI)", "metin": c, "seviye": "dikkat", "esikler": ["pmi_genel"]})
                tarihler.append(("PMI", ay_tr(t)))
        elif pmi.get("sektorler") and pmi.get("donemler"):
            son = [s["seri"][-1] for s in pmi["sektorler"] if s.get("seri") and s["seri"][-1] is not None]
            alt = sum(1 for x in son if x < 50)
            if son and alt / len(son) >= E["pmi_sektor_pay"]:
                t = pmi["donemler"][-1]
                kac = f"{len(son)} sektörün tamamı" if alt == len(son) else f"{len(son)} sektörden {alt} tanesi"
                c = (f"{PMI_AD} sektör kırılımında {ay_tr(t)} ayında {kac} 50 eşiğinin altında kaldı; "
                     "imalat sanayinde zayıflık geniş tabana yayılmış durumda. Bu tablo istihdam ve ihracat tarafında risk oluşturuyor.")
                out.append({"baslik": "İmalat sanayi (PMI)", "metin": c, "seviye": "dikkat", "esikler": ["pmi_sektor_pay"]})
                tarihler.append(("PMI", ay_tr(t)))

    # Piyasa göstergeleri: CDS, 2 yıllık faiz, beklenti, reel faiz
    cds = tr.get("cds_5y")
    if cds and cds.get("degisim_1_hafta") is not None and cds["degisim_1_hafta"] >= E["cds_hafta"]:
        out.append({"baslik": "Risk primi", "metin": f"Türkiye 5 yıllık CDS primi bir haftada {sayi(cds['degisim_1_hafta'])} baz puan arttı "
                    f"({tarih_tr(cds['tarih'], False)}). Risk primindeki hızlı artış dış borçlanma maliyetini yükseltebilir.",
                    "seviye": "yuksek", "esikler": ["cds_hafta"]})
    t2 = tr.get("tr_2y")
    if t2 and t2.get("tarih"):
        once = deger_tarihte(g(tr, "tr_2y_gecmis", "seri"), (date.fromisoformat(t2["tarih"]) - timedelta(days=7)).isoformat())
        if once and (t2["deger"] - once["v"]) * 100 >= E["tr2y_hafta"]:
            out.append({"baslik": "Kısa vadeli faizler", "metin": f"2 yıllık tahvil faizi bir haftada {sayi((t2['deger'] - once['v']) * 100, 0)} "
                        "baz puan yükseldi. Kısa vadede borçlanma maliyetlerindeki hızlı artış kredi koşullarını sıkılaştırabilir.",
                        "seviye": "dikkat", "esikler": ["tr2y_hafta"]})
    b, p = tr.get("tufe_beklenti_12ay"), tr.get("politika_faizi")
    if b and b.get("deger") is not None and b.get("onceki") is not None and b["deger"] - b["onceki"] >= E["beklenti_artis"]:
        out.append({"baslik": "Enflasyon beklentileri", "metin": f"12 ay sonrası TÜFE beklentisi bir ayda {sayi(b['deger'] - b['onceki'])} puan artarak "
                    f"{yuzde(b['deger'])} oldu ({ay_tr(b['tarih'][:7])}). Beklentilerdeki bozulma dezenflasyon sürecini yavaşlatabilir.",
                    "seviye": "dikkat", "esikler": ["beklenti_artis"]})
    if b and p and b.get("deger") is not None and p.get("deger") is not None and p["deger"] - b["deger"] < E["reel_faiz"]:
        out.append({"baslik": "Reel faiz", "metin": f"Politika faizi ({yuzde(p['deger'])}) 12 ay sonrası enflasyon beklentisinin ({yuzde(b['deger'])}) "
                    "altında; beklentiye göre reel faiz negatif. Bu durum TL varlıklara olan talebi zayıflatabilir.",
                    "seviye": "yuksek", "esikler": ["reel_faiz"]})
    sira = {"yuksek": 0, "dikkat": 1}
    return sorted(out, key=lambda r: sira[r["seviye"]])


def gun_ozeti(risk, tr):
    sakin = []
    cds = tr.get("cds_5y")
    if cds and cds.get("degisim_1_hafta") is not None and abs(cds["degisim_1_hafta"]) < ESIKLER["cds_hafta"]["deger"]:
        sakin.append("CDS")
    t2 = tr.get("tr_2y")
    if t2 and t2.get("tarih"):
        once = deger_tarihte(g(tr, "tr_2y_gecmis", "seri"), (date.fromisoformat(t2["tarih"]) - timedelta(days=7)).isoformat())
        if once and abs(t2["deger"] - once["v"]) * 100 < ESIKLER["tr2y_hafta"]["deger"]:
            sakin.append("tahvil")
    # Gün özetinde tüm risk başlıkları kısa adlarıyla sayılır (tek cümle kalsın diye kısa tutulur)
    KISA = {"TCMB bilançosu": "TCMB bilançosundaki dış varlık kaybı",
            "Kısa vadeli dış borç": "kısa vadeli dış borç yükü", "Cari denge": "cari açık",
            "İmalat sanayi (PMI)": "imalat sanayindeki zayıflık", "Risk primi": "risk primindeki artış",
            "Kısa vadeli faizler": "kısa vadeli faizlerdeki sıçrama", "Enflasyon beklentileri": "enflasyon beklentilerindeki bozulma",
            "Reel faiz": "negatif reel faiz"}
    adlar = [KISA.get(r["baslik"], r["baslik"].lower()) if r["baslik"] != "TCMB rezervleri" else
             "rezervlerdeki düşüş" if any(k in REZERV_DUSUS for k in r["esikler"]) else "düşük rezerv düzeyi" for r in risk]
    bas = ("Türkiye piyasa göstergelerinde (" + " ve ".join(sakin) + ") son bir haftada belirgin bir bozulma görülmüyor"
           if len(sakin) == 2 else "")
    if not adlar:
        return (bas + "; bugün eşiği aşan bir risk başlığı yok." if bas else "Bugün eşiği aşan bir risk başlığı yok.")
    liste = adlar[0] if len(adlar) == 1 else ", ".join(adlar[:-1]) + " ve " + adlar[-1]
    if bas:
        return f"{bas}; buna karşın {liste} dikkat gerektiriyor."
    return f"Bugün {liste} dikkat gerektiriyor."


def takvim_olaylari(os_kok, bugun, gun=7):
    """macrolenz-os haftalık takvim CSV'lerinden önümüzdeki günlerdeki Türkiye olayları (Very High/High ve çevirisi olanlar)."""
    if not os_kok:
        return []
    kl = Path(os_kok) / "data" / "takvim"
    if not kl.is_dir():
        return []
    out, gorulen = [], set()
    for f in sorted(kl.glob("*-W[0-9][0-9].csv"))[-3:]:
        yil = int(f.name[:4])
        try:
            satirlar = list(csv.reader(f.read_text(encoding="utf-8").splitlines(), delimiter=";"))
        except Exception:  # noqa: BLE001
            continue
        for r in satirlar[1:]:
            if len(r) < 4 or r[2].strip() != "TR" or r[1].strip().lower() not in ("very high", "extreme high", "high"):
                continue
            try:
                gg, aa = r[0].strip().split(".")
                ay = TAKVIM_AY[aa.strip().lower()[:3]]
                d = date(yil + (1 if ay == 1 and f.name[5:8] in ("W52", "W53") else 0), ay, int(gg))
            except Exception:  # noqa: BLE001
                continue
            if not (bugun <= d <= bugun + timedelta(days=gun)):
                continue
            ad = next((tr for kal, tr in TAKVIM_AD if re.search(kal, r[3].strip().lower())), None)
            if not ad or (d, ad) in gorulen:
                continue
            gorulen.add((d, ad))
            out.append({"tarih": d.isoformat(), "metin": ad})
    return out


def izlenecekler(site, pmi, os_kok, bugun):
    out = takvim_olaylari(os_kok, bugun)
    adlar = {o["metin"] for o in out}
    tc = g(site, "merkez_bankalari", "TCMB") or {}
    pk = sorted(t for t in [tc.get("sonraki_toplanti"), *(tc.get("toplantilar") or [])]
                if t and t >= bugun.isoformat() and (not tc.get("karar_tarihi") or t > tc["karar_tarihi"]))
    if pk and "TCMB faiz kararı (PPK)" not in adlar:
        out.append({"tarih": pk[0], "metin": "TCMB faiz kararı (PPK)"})
    if "TCMB haftalık rezerv verisi" not in adlar:
        out.append({"tarih": None, "metin": "TCMB haftalık rezerv verisi (her perşembe)"})
    if PMI_AD not in adlar:
        son = (pmi or {}).get("donemler", [None])[-1] if pmi else None
        if son:
            y, m = map(int, son.split("-"))
            yeni = f"{y + (m == 12)}-{(m % 12) + 1:02d}"
            out.append({"tarih": None, "metin": f"{PMI_AD}, {ay_tr(yeni)} verisi (ayın ilk iş günü)"})
    return sorted(out, key=lambda o: (o["tarih"] is None, o["tarih"] or ""))


# Riskometre: bir hafta önceye göre gerçekleşmiş değişim. yon_risk: +1 risk arttı, 0 yatay, -1 risk azaldı.
# 6 gösterge (Baris, 2026-12-20): CDS, 2Y, swap hariç net rezerv, brüt rezerv, VIX, Brent; puan = risk artan gösterge sayısı.
# "yatay" bandı: değişim bu eşikten küçükse. VIX ve Brent sayfada canlı veriyle eklenir (ISTEMCI_RISKOMETRE).
RISKOMETRE_BANT = {"cds": 5.0, "tr2y": 25.0, "swap_haric": 0.5, "brut": 0.5}
ISTEMCI_RISKOMETRE = {"VIX": {"ad": "VIX (küresel oynaklık)", "bant": 5.0, "risk_yon": 1},
                      "BRENT": {"ad": "Brent petrol", "bant": 3.0, "risk_yon": 1}}


def riskometre(tr):
    out = []
    yon = lambda d, bant, risk_yon: 0 if abs(d) < bant else (risk_yon if d > 0 else -risk_yon)
    cds = tr.get("cds_5y")
    if cds and cds.get("degisim_1_hafta") is not None:
        d = cds["degisim_1_hafta"]
        out.append({"ad": "Türkiye 5 yıllık CDS", "degisim": f"{isaretli(d)} baz puan", "yon_risk": yon(d, RISKOMETRE_BANT["cds"], 1),
                    "tarih": tarih_tr(cds.get("tarih"), False)})
    t2 = tr.get("tr_2y")
    if t2 and t2.get("tarih"):
        once = deger_tarihte(g(tr, "tr_2y_gecmis", "seri"), (date.fromisoformat(t2["tarih"]) - timedelta(days=7)).isoformat())
        if once:
            d = (t2["deger"] - once["v"]) * 100
            out.append({"ad": "2 yıllık tahvil faizi", "degisim": f"{isaretli(d, 0)} baz puan", "yon_risk": yon(d, RISKOMETRE_BANT["tr2y"], 1),
                        "tarih": tarih_tr(t2["tarih"], False)})
    satir = {s["k"]: s for s in (g(tr, "tcmb_bilanco", "akis", "satirlar") or [])}
    for k, ad in (("swap_haric", "Swap hariç net rezerv"), ("brut", "Brüt rezerv")):
        s = satir.get(k)
        if s and s.get("dh1") is not None:
            d = s["dh1"]
            out.append({"ad": ad, "degisim": f"{isaretli(d, 1)} milyar dolar", "yon_risk": yon(d, RISKOMETRE_BANT[k], -1),
                        "tarih": tarih_tr(s.get("t"), False)})
    return out


def hesapla(site, os_kok=None, bugun=None, pmi=None):
    tr = site.get("turkiye") or {}
    if pmi is None:
        try:
            pmi = json.loads((KOK / "data" / "pmi.json").read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            pmi = None
    bugun = bugun or datetime.now(TR_SAAT).date()
    tarihler = []
    madde = ne_oldu(tr, tarihler)
    risk = riskler(tr, pmi, tarihler)
    # aynı ada sahip tarihleri tekilleştir (ilk gelen kalır)
    tek, goruldu = [], set()
    for ad, t in tarihler:
        if ad not in goruldu and t:
            goruldu.add(ad)
            tek.append({"ad": ad, "tarih": t})
    return {
        "tarih": bugun.isoformat(),
        "uretim": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "gun_ozeti": gun_ozeti(risk, tr),
        "ne_oldu": madde,
        "riskler": risk,
        "izlenecekler": izlenecekler(site, pmi, os_kok, bugun),
        "riskometre": riskometre(tr),
        "istemci_riskometre": ISTEMCI_RISKOMETRE,
        "veri_tarihleri": tek,
        "esikler": ESIKLER,
        "istemci_esikleri": ISTEMCI_ESIKLERI,
        "not": "Bu özet sitedeki verilerden her sabah otomatik derlenir. Yön veya seviye tahmini ve yatırım tavsiyesi içermez.",
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--os", default=None)
    ap.add_argument("--bugun", default=None)
    a = ap.parse_args()
    s = json.loads((KOK / "data" / "site.json").read_text(encoding="utf-8"))
    print(json.dumps(hesapla(s, a.os, date.fromisoformat(a.bugun) if a.bugun else None), ensure_ascii=False, indent=1))
