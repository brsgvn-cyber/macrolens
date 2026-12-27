"""12 ay önce beklenen ve gerçekleşen: yıllık enflasyon, politika faizi, reel politika faizi (2026-12-27).

Beklenti: TCMB Piyasa Katılımcıları Anketi, 12 ay sonrası (EVDS). M ayının beklentisi, bir yıl önceki aynı ayın anketidir.
Gerçekleşen: yıllık TÜFE (TÜİK, EVDS) ve ay sonunda yürürlükte olan politika faizi (site.json politika_faizi_gecmis ve
data/gecmis/tcmb_politika_faizi.csv). Reel faiz = (1 + faiz) / (1 + enflasyon) - 1.
makro_seriler.py çağırır; çıktı data/makro_seriler.json "beklenti_gercek". Sayılar (kaç anket üst üste vb.) her seferinde veriden sayılır.
"""
import json
from datetime import date
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
ENF, FAIZ = "TP.PKAUO.S01.E.U", "TP.PKAUO.S04.D.U"
GRAFIK_BAS = "2022-01"


def reel(faiz, enf):
    return None if faiz is None or enf is None else round(((1 + faiz / 100) / (1 + enf / 100) - 1) * 100, 3)


def yil_ekle(ay, n):
    return f"{int(ay[:4]) + n}{ay[4:]}"


def say(satirlar, gercek, beklenen):
    """Beklentinin üstünde gerçekleşen anketler: toplam, son 24 ve kesintisiz son seri."""
    fark = [s[gercek] > s[beklenen] for s in satirlar if s[gercek] is not None and s[beklenen] is not None]
    seri = next((i for i, x in enumerate(reversed(fark)) if not x), len(fark))
    return {"toplam": len(fark), "ustunde": sum(fark), "son24": sum(fark[-24:]), "seri": seri}


def hesapla(tufe, enf, faiz, kararlar):
    """tufe, enf, faiz: {YYYY-AA: değer}; kararlar: [(yürürlük tarihi, oran)]."""
    kararlar = sorted(kararlar)
    satirlar = []
    for ay in sorted(tufe):
        anket = yil_ekle(ay, -1)
        if anket not in enf:
            continue
        r = next((v for t, v in reversed(kararlar) if t <= ay + "-31"), None)
        satirlar.append({"month": ay, "infActual": tufe[ay], "infExpected": enf[anket], "rateActual": r, "rateExpected": faiz.get(anket),
                         "realActual": reel(r, tufe[ay]), "realExpected": reel(faiz.get(anket), enf[anket])})
    son = max(m for m in enf if m in faiz)
    o = {"enflasyon": say(satirlar, "infActual", "infExpected"), "faiz": say(satirlar, "rateActual", "rateExpected"),
         "reel": say(satirlar, "realActual", "realExpected")}
    n = o["enflasyon"]["seri"]
    o["enflasyon"]["seri_bas"] = satirlar[-n]["month"] if n else None
    return {"monthlyData": [s for s in satirlar if s["month"] >= GRAFIK_BAS], "ozet": o, "ilk_anket": yil_ekle(satirlar[0]["month"], -1),
            "son_anket": {"month": son, "hedef": yil_ekle(son, 1), "inf": enf[son], "rate": faiz[son], "real": reel(faiz[son], enf[son])}}


def veri():
    import build_site_data as b
    d = b.evds_cek([ENF, FAIZ], date(2013, 1, 1))
    tufe = b.tufe_yillik_aylik(date(2014, 1, 1))
    if not d or not d[ENF] or not d[FAIZ] or not tufe:
        raise RuntimeError("anket veya TÜFE serisi alınamadı")
    kararlar = dict(b.csv_noktalar(KOK / "data" / "gecmis" / "tcmb_politika_faizi.csv"))
    site = json.loads((KOK / "data" / "site.json").read_text(encoding="utf-8"))
    kararlar.update({p["t"]: p["v"] for p in site["turkiye"].get("politika_faizi_gecmis", {}).get("degisimler", [])})
    ay = lambda s: {t.isoformat()[:7]: v for t, v in s}
    return hesapla(tufe, ay(d[ENF]), ay(d[FAIZ]), kararlar.items())
