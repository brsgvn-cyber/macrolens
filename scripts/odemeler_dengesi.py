#!/usr/bin/env python3
"""Ödemeler Dengesi ve Ülke Bilançosu sekmesi verisi (2026-12-20, Baris isteği).

Akış (aylık) -> Köprü (12 aylık birikimli finansman) -> Stok (çeyreklik UYP, dış borç).
Tüm seriler TCMB EVDS'den, milyon ABD doları; çıktıda milyar ABD doları (oranlar yüzde).

Aylık (EVDS bie_odana6, Ödemeler Dengesi Analitik Sunum, BPM6):
  Cari denge TP.ODANA6.Q01; mal dengesi Q04; hizmet dengesi = Q07 - Q04; birincil gelir dengesi = Q10 - Q07;
  ikincil gelir dengesi Q11 (Q01 = Q10 + Q11 her ay denetlenir); sermaye hesabı Q12.
  Finans hesabı BPM6 işaretiyle (net varlık edinimi - net yükümlülük oluşumu); sitede net giriş (+) olarak gösterilir:
    doğrudan yatırım = Q15 - Q14, portföy = Q17 - Q16 (yabancıların hisse Q18, borç senedi Q19),
    finansal türevler = Q38 - Q37, diğer yatırımlar = Q25 - Q20
    (merkez bankası Q26 - Q21, genel hükümet Q27 - Q22, bankalar Q28 - Q23, diğer sektörler Q29 - Q24).
  Net hata ve noksan Q31; resmi rezervler Q34 (+ artış).
  Kimlik: cari + sermaye + finansman girişleri + NHN = resmi rezerv değişimi (her ay denetlenir).
Çekirdek cari (bie_hariccariacik): altın ve enerji hariç cari denge TP.HARICCARIACIK.K10 (altın net K4, enerji net K7).
Kısa vadeli dış borç / rezerv (aylık): kalan vadeye göre kısa vadeli dış borç TP.KALANVADE.K20 /
  TCMB resmi rezerv varlıkları TP.AB.B4 (ay sonu).
Dış borç çevirme oranları (aylık, bie_oderoll): bankalar TP.ODEROLL.K1 (tahvil dahil K3), diğer sektörler K2 (tahvil dahil K4).
Çeyreklik: net uluslararası yatırım pozisyonu TP.UYPUCAY.K1 (varlık K2, yükümlülük K40);
  brüt dış borç döviz ve vade kırılımı bie_brutdbdovkomp (kısa vade G8-G14, uzun vade G15-G21; orijinal vade).

Çekirdek cari ve finansman köprüsü TCMB serilerinden türetilmiş bilgilendirme hesaplarıdır; tahmin değildir.
İleriye dönük hiçbir değer yazılmaz. Seri alınamazsa ilgili alan yazılmaz (sitede "-" ve dipnot).

Çıktı: data/site.json turkiye.odemeler_dengesi. build_site_data.py her sabah hesapla() çağırır (günlük akış yalnız
site.json'u commit eder); EVDS alınamazsa önceki değer korunur.
Deneme: python3 scripts/odemeler_dengesi.py (özet basar, dosya yazmaz).
"""
import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402

BOP = ["TP.ODANA6.Q%02d" % i for i in (1, 4, 7, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
                                       26, 27, 28, 29, 31, 34, 37, 38)]
CEKIRDEK = ["TP.HARICCARIACIK.K1", "TP.HARICCARIACIK.K4", "TP.HARICCARIACIK.K7", "TP.HARICCARIACIK.K10"]
KVDB = ["TP.KALANVADE.K20", "TP.AB.B4"]
ROLL = ["TP.ODEROLL.K1", "TP.ODEROLL.K2", "TP.ODEROLL.K3", "TP.ODEROLL.K4"]
UYP = ["TP.UYPUCAY.K1", "TP.UYPUCAY.K2", "TP.UYPUCAY.K40"]
DOV = ["TP.BRUTDBDOVKOMP.G%d" % i for i in range(1, 22)]
GRAFIK_AY = 36


def ay(t):
    return f"{t.year}-{t.month:02d}"


def ceyrek(t):
    return f"{t.year}-Ç{(t.month - 1) // 3 + 1}"


def tablo(d, kodlar):
    """{kod: [(date, v)]} -> {date: {kod: v}} (yalnız tüm kodların bulunduğu dönemler)."""
    g = {}
    for k in kodlar:
        for t, v in (d or {}).get(k, []):
            g.setdefault(t, {})[k] = v
    return {t: s for t, s in sorted(g.items()) if all(k in s for k in kodlar)}


def mlr(v, n=2):
    return None if v is None else round(v / 1000, n)


def evds_bolum(kodlar, bas, ad):
    """Kodları 13'lük parçalarla çeker (URL uzunluğu); bir parça bile alınamazsa None."""
    tum = {}
    for i in range(0, len(kodlar), 13):
        d = b.evds_cek(kodlar[i:i + 13], bas)
        if not d:
            print(f"odemeler_dengesi: {ad} alınamadı")
            return None
        tum.update(d)
    return tum


def aylik_akis(bas):
    d = evds_bolum(BOP, bas, "ödemeler dengesi")
    if not d:
        return None
    T = tablo(d, BOP)
    q = lambda s, i: s["TP.ODANA6.Q%02d" % i]
    satirlar = []
    for t, s in T.items():
        r = {"t": ay(t), "cari": q(s, 1), "mal": q(s, 4), "hizmet": q(s, 7) - q(s, 4), "birincil": q(s, 10) - q(s, 7),
             "ikincil": q(s, 11), "sermaye": q(s, 12),
             "dy": q(s, 15) - q(s, 14), "portfoy": q(s, 17) - q(s, 16), "port_hisse": q(s, 18), "port_borc": q(s, 19),
             "turev": q(s, 38) - q(s, 37), "diger": q(s, 25) - q(s, 20),
             "dg_mb": q(s, 26) - q(s, 21), "dg_hukumet": q(s, 27) - q(s, 22), "dg_banka": q(s, 28) - q(s, 23),
             "dg_sektor": q(s, 29) - q(s, 24), "nhn": q(s, 31), "rezerv": q(s, 34)}
        if abs(r["cari"] - q(s, 10) - q(s, 11)) > 2:
            raise ValueError(f"cari denge kimliği tutmadı: {r['t']}")
        fark = r["cari"] + r["sermaye"] + r["dy"] + r["portfoy"] + r["turev"] + r["diger"] + r["nhn"] - r["rezerv"]
        if abs(fark) > 5:
            raise ValueError(f"ödemeler dengesi kimliği tutmadı: {r['t']} fark {fark:.0f}")
        satirlar.append(r)
    return satirlar


def toplam12(satirlar, alan, i):
    """i. aydaki 12 aylık birikimli toplam (milyon $); 12 ay yoksa None."""
    if i < 11:
        return None
    pencere = satirlar[i - 11:i + 1]
    return sum(r[alan] for r in pencere)


def hesapla():
    bugun = date.today()
    bas = date(bugun.year - 6, 1, 1)
    akis = aylik_akis(bas)
    if not akis or len(akis) < 24:
        print("odemeler_dengesi: aylık akış yetersiz, önceki değer korunur")
        return None
    cikti = {"guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds"), "birim": "milyar ABD doları",
             "kaynak_url": b.EVDS_SAYFA, "eksik": []}

    # ---------- Aylık akış ve 12 aylık birikimli ----------
    n = len(akis) - 1
    son_ay, onceki = akis[n]["t"], akis[n - 1]["t"]
    cek = tablo(evds_bolum(CEKIRDEK, bas, "çekirdek cari"), CEKIRDEK)
    cek_ay = {ay(t): s for t, s in cek.items()}
    cek_seri = [cek_ay.get(r["t"], {}).get("TP.HARICCARIACIK.K10") for r in akis]

    def c12(i):
        p = cek_seri[i - 11:i + 1] if i >= 11 else []
        return sum(p) if len(p) == 12 and None not in p else None

    grafik = []
    for i in range(max(0, n - GRAFIK_AY + 1), n + 1):
        r = akis[i]
        grafik.append({"t": r["t"], "mal": mlr(r["mal"]), "hizmet": mlr(r["hizmet"]), "birincil": mlr(r["birincil"]),
                       "ikincil": mlr(r["ikincil"]), "cari": mlr(r["cari"]), "cari12": mlr(toplam12(akis, "cari", i), 1),
                       "cekirdek12": mlr(c12(i), 1)})
    cikti["aylik"] = {"son": son_ay, "onceki": onceki, "seri": grafik,
                      "kaynak": "TCMB EVDS, Ödemeler Dengesi Analitik Sunum (bie_odana6) ve Altın ve Enerji Hariç Cari İşlemler (bie_hariccariacik)"}

    kpi = {}
    c_son, c_onc = toplam12(akis, "cari", n), toplam12(akis, "cari", n - 1)
    kpi["cari12"] = {"donem": son_ay, "deger": mlr(c_son, 1), "onceki": mlr(c_onc, 1), "fark": mlr(c_son - c_onc, 1),
                     "aylik": mlr(akis[n]["cari"]), "siklik": "aylik",
                     "kaynak": "TP.ODANA6.Q01, son 12 ay toplamı"}
    k_son, k_onc = c12(n), c12(n - 1)
    if k_son is not None and k_onc is not None:
        kpi["cekirdek12"] = {"donem": son_ay, "deger": mlr(k_son, 1), "onceki": mlr(k_onc, 1), "fark": mlr(k_son - k_onc, 1),
                             "aylik": mlr(cek_seri[n]), "siklik": "aylik",
                             "altin12": mlr(sum(cek_ay[r["t"]]["TP.HARICCARIACIK.K4"] for r in akis[n - 11:n + 1]), 1),
                             "enerji12": mlr(sum(cek_ay[r["t"]]["TP.HARICCARIACIK.K7"] for r in akis[n - 11:n + 1]), 1),
                             "kaynak": "TP.HARICCARIACIK.K10 (altın ve enerji hariç cari denge), son 12 ay toplamı"}
    else:
        cikti["eksik"].append("cekirdek12")

    # ---------- Köprü ve finansman kalitesi (12 aylık birikimli) ----------
    alanlar = ["cari", "sermaye", "dy", "portfoy", "port_hisse", "port_borc", "turev", "diger",
               "dg_mb", "dg_hukumet", "dg_banka", "dg_sektor", "nhn", "rezerv"]
    t12 = {a: toplam12(akis, a, n) for a in alanlar}
    son_r = akis[n]
    finansman = t12["dy"] + t12["portfoy"] + t12["turev"] + t12["diger"]
    acik = -t12["cari"] if t12["cari"] < 0 else None
    oran = lambda v: round(100 * v / acik, 1) if acik else None
    satirlar = [
        ("cari", "Cari işlemler dengesi", son_r["cari"], t12["cari"], None),
        ("dy", "Doğrudan yatırımlar (net giriş)", son_r["dy"], t12["dy"], oran(t12["dy"])),
        ("portfoy", "Portföy yatırımları (net giriş)", son_r["portfoy"], t12["portfoy"], oran(t12["portfoy"])),
        ("port_hisse", "  Yurt dışı yerleşik: hisse senedi", son_r["port_hisse"], t12["port_hisse"], None),
        ("port_borc", "  Yurt dışı yerleşik: borç senedi", son_r["port_borc"], t12["port_borc"], None),
        ("diger", "Diğer yatırımlar (net giriş, türev dahil)", son_r["diger"] + son_r["turev"], t12["diger"] + t12["turev"],
         oran(t12["diger"] + t12["turev"])),
        ("dg_banka", "  Bankalar", son_r["dg_banka"], t12["dg_banka"], None),
        ("dg_sektor", "  Diğer sektörler (reel sektör dahil)", son_r["dg_sektor"], t12["dg_sektor"], None),
        ("dg_kamu", "  Genel hükümet ve merkez bankası", son_r["dg_hukumet"] + son_r["dg_mb"], t12["dg_hukumet"] + t12["dg_mb"], None),
        ("sermaye", "Sermaye hesabı", son_r["sermaye"], t12["sermaye"], oran(t12["sermaye"])),
        ("nhn", "Net hata ve noksan", son_r["nhn"], t12["nhn"], oran(t12["nhn"])),
        ("rezerv", "Resmi rezerv değişimi (+ artış)", son_r["rezerv"], t12["rezerv"], None),
    ]
    cikti["finansman"] = {
        "donem": son_ay, "satirlar": [{"k": k, "ad": a, "aylik": mlr(m), "t12": mlr(t, 1), "karsilama": o} for k, a, m, t, o in satirlar],
        "karsilama_toplam": oran(finansman), "karsilama_dy": oran(t12["dy"]),
        "cari_fazla": acik is None,
        "kaynak": "TCMB EVDS bie_odana6 (Q12, Q14-Q29, Q31, Q34, Q37, Q38); net giriş = net yükümlülük oluşumu - net varlık edinimi"}
    # Sinyal notu: yalnız gerçekleşmiş 12 aylık yapıyı betimler, ileriye dönük ifade içermez
    if acik:
        kalici = oran(t12["dy"]) or 0
        oynak = oran(t12["portfoy"] + t12["diger"] + t12["turev"]) or 0
        nhn = oran(t12["nhn"]) or 0
        if kalici >= 50:
            nitelik = "Finansmanın ağırlığı doğrudan yatırımda; yapı görece kalıcı kaynaklara dayanıyor."
        elif nhn >= 30:
            nitelik = "Kaynağı belirsiz net hata ve noksan kalemi finansmanda belirgin yer tutuyor."
        else:
            nitelik = "Finansman ağırlıkla portföy ve kredi kaynaklı; küresel risk iştahına duyarlılık yüksek kalabilir."
        yuzde = lambda v: ("-%" if v < 0 else "%") + f"{abs(v):.0f}"
        metin = (f"Son 12 ayda cari açığın karşılanma payları: doğrudan yatırım {yuzde(kalici)}, "
                 f"portföy ve diğer yatırımlar {yuzde(oynak)}, net hata ve noksan {yuzde(nhn)}. ")
        if t12["rezerv"] < 0:
            metin += "Açığın kalan bölümü resmi rezervlerdeki azalışla kapandı. "
        cikti["finansman"]["sinyal"] = metin + nitelik
    else:
        cikti["finansman"]["sinyal"] = "Son 12 ayda cari denge fazla verdi; karşılama oranı bu dönemde anlamlı değil."

    cikti["kopru"] = {"donem": son_ay, "bas": akis[n - 11]["t"], "adimlar": [
        {"k": "cari", "ad": "Cari denge", "v": mlr(t12["cari"], 1)},
        {"k": "dy", "ad": "Doğrudan yatırım", "v": mlr(t12["dy"], 1)},
        {"k": "portfoy", "ad": "Portföy", "v": mlr(t12["portfoy"], 1)},
        {"k": "diger", "ad": "Diğer yatırımlar*", "v": mlr(t12["diger"] + t12["turev"] + t12["sermaye"], 1)},
        {"k": "nhn", "ad": "NHN", "v": mlr(t12["nhn"], 1)}],
        "rezerv": mlr(t12["rezerv"], 1),
        "dipnot": "* Finansal türevler ve sermaye hesabı dahil. Adımların toplamı resmi rezerv değişimine eşittir (TCMB kimliği)."}

    # ---------- Kısa vadeli dış borç / rezerv (aylık) ----------
    kv = tablo(evds_bolum(KVDB, bas, "kısa vadeli dış borç"), KVDB)
    if len(kv) >= 2:
        ts = sorted(kv)
        o = [100 * kv[t]["TP.KALANVADE.K20"] / kv[t]["TP.AB.B4"] for t in ts[-2:]]
        kpi["kvdb_rezerv"] = {"donem": ay(ts[-1]), "deger": round(o[1], 1), "onceki": round(o[0], 1), "fark": round(o[1] - o[0], 1),
                              "borc": mlr(kv[ts[-1]]["TP.KALANVADE.K20"], 1), "rezerv": mlr(kv[ts[-1]]["TP.AB.B4"], 1),
                              "siklik": "aylik", "kaynak": "TP.KALANVADE.K20 / TP.AB.B4 (ay sonu)"}
    else:
        cikti["eksik"].append("kvdb_rezerv")

    # ---------- Net UYP (çeyreklik) ----------
    u = tablo(evds_bolum(UYP, date(bugun.year - 3, 1, 1), "UYP"), UYP)
    if len(u) >= 2:
        ts = sorted(u)
        a, p = u[ts[-1]], u[ts[-2]]
        kpi["uyp"] = {"donem": ceyrek(ts[-1]), "deger": mlr(a["TP.UYPUCAY.K1"], 1), "onceki": mlr(p["TP.UYPUCAY.K1"], 1),
                      "fark": mlr(a["TP.UYPUCAY.K1"] - p["TP.UYPUCAY.K1"], 1),
                      "varlik": mlr(a["TP.UYPUCAY.K2"], 1), "yukumluluk": mlr(a["TP.UYPUCAY.K40"], 1), "siklik": "ceyreklik",
                      "kaynak": "TP.UYPUCAY.K1 (varlıklar K2, yükümlülükler K40)"}
    else:
        cikti["eksik"].append("uyp")

    # ---------- Vade ve döviz riski ----------
    risk = {}
    r = tablo(evds_bolum(ROLL, bas, "çevirme oranları"), ROLL)
    if len(r) >= 13:
        ts = sorted(r)
        sec = lambda t: {k.split(".")[-1]: round(r[t][k], 1) for k in ROLL}
        risk["cevirme"] = {"donem": ay(ts[-1]), "onceki_donem": ay(ts[-2]), "yil_once_donem": ay(ts[-13]),
                           "son": sec(ts[-1]), "onceki": sec(ts[-2]), "yil_once": sec(ts[-13]),
                           "kaynak": "TCMB EVDS Dış Borç Çevirme Oranları (bie_oderoll: TP.ODEROLL.K1-K4)"}
    else:
        cikti["eksik"].append("cevirme")
    dv = tablo(evds_bolum(DOV, date(bugun.year - 3, 1, 1), "dış borç döviz kırılımı"), DOV)
    if len(dv) >= 2:
        ts = sorted(dv)
        def kirilim(s):
            g = lambda i: s["TP.BRUTDBDOVKOMP.G%d" % i]
            return {"kisa": {"usd": mlr(g(9), 1), "eur": mlr(g(10), 1), "tl": mlr(g(13), 1), "diger": mlr(g(11) + g(12) + g(14), 1), "toplam": mlr(g(8), 1)},
                    "uzun": {"usd": mlr(g(16), 1), "eur": mlr(g(17), 1), "tl": mlr(g(20), 1), "diger": mlr(g(18) + g(19) + g(21), 1), "toplam": mlr(g(15), 1)},
                    "toplam": mlr(g(1), 1)}
        risk["doviz"] = {"donem": ceyrek(ts[-1]), "onceki_donem": ceyrek(ts[-2]), "son": kirilim(dv[ts[-1]]), "onceki": kirilim(dv[ts[-2]]),
                         "kaynak": "TCMB EVDS Brüt Dış Borç Döviz Dağılımı (bie_brutdbdovkomp: TP.BRUTDBDOVKOMP.G1-G21; orijinal vade)"}
        # 12 ay içinde vadesi dolan borcun toplam brüt dış borçtaki payı: iki tutar da aynı çeyrek sonundan (EVDS çeyreği ilk ayıyla tarihler)
        q = date(ts[-1].year, ts[-1].month + 2, 1)
        if q in kv and "kvdb_rezerv" in kpi:
            kisa, toplam = kv[q]["TP.KALANVADE.K20"], dv[ts[-1]]["TP.BRUTDBDOVKOMP.G1"]
            kpi["kvdb_rezerv"]["vade_payi"] = {"donem": ceyrek(ts[-1]), "borc": mlr(kisa, 1), "toplam": mlr(toplam, 1), "pay": round(100 * kisa / toplam, 1)}
    else:
        cikti["eksik"].append("doviz")
    cikti["kpi"] = kpi
    cikti["risk"] = risk
    cikti["meta"] = {"aylik_son": son_ay,
                     "ceyreklik_son": (kpi.get("uyp") or {}).get("donem") or (risk.get("doviz") or {}).get("donem")}
    print(f"odemeler_dengesi: aylık {son_ay}, çeyreklik {cikti['meta']['ceyreklik_son']}, eksik {cikti['eksik'] or 'yok'}")
    return cikti


if __name__ == "__main__":
    c = hesapla()
    if c:
        print(json.dumps({k: c[k] for k in ("kpi", "kopru", "meta", "eksik")}, ensure_ascii=False, indent=1))
        print(c["finansman"]["sinyal"])
        for s in c["finansman"]["satirlar"]:
            print(s)
        print(json.dumps(c["risk"], ensure_ascii=False))
