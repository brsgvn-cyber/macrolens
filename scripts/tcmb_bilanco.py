#!/usr/bin/env python3
"""TCMB analitik bilanço ve net rezerv değişimi (TCMB Bilanço sekmesi, 2026-12-19, Baris isteği).

Kaynak: TCMB EVDS, Merkez Bankası Analitik Bilanço (bie_abanlbil, iş günü, bin TL) ve USD/TL alış kuru.
Kalemler (milyar TL):
- Net dış varlıklar  = Dış varlıklar (TP.AB.A02) - Toplam döviz yükümlülükleri (TP.AB.A10)
- Kamuya net kredi   = Hazine borçları (TP.AB.A05) - Kamu mevduatı (TP.AB.A25)
- Açık piyasa (net)  = Bankacılık sektörüne açılan nakit krediler (TP.AB.A06) - Açık piyasa işlemleri (TP.AB.A24)
- Değerleme hesabı   = TP.AB.A08
- Diğer kalemler     = TMSF kredileri (TP.AB.A061) + Diğer kalemler (TP.AB.A07)
- Net iç varlıklar   = son dört kalemin toplamı
- Rezerv para        = Net dış varlıklar + Net iç varlıklar (= TP.AB.A16; kimlik her gün denetlenir)
Net rezerv değişimi (milyar ABD doları): sitedeki net rezerv ile aynı formül (dış varlıklar - dış yükümlülükler
TP.AB.A11 - bankaların döviz mevduatı TP.AB.A14, USD/TL TP.DK.USD.A.YTL ile); haftalık değişim bu üç kaleme
ayrıştırılır, kur değişiminin etkisi kalemlerin içinde kalır.

Çıktı: data/site.json turkiye.tcmb_bilanco. build_site_data.py her sabah hesapla() çağırır (günlük akış yalnız site.json'u
commit ettiği için ayrı dosya kullanılmaz); EVDS alınamazsa önceki değer korunur.
Deneme: python3 scripts/tcmb_bilanco.py (sonucu ekrana özetler, dosya yazmaz).
"""
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402

KOK = Path(__file__).resolve().parent.parent
KODLAR = ["TP.AB.A02", "TP.AB.A03", "TP.AB.A05", "TP.AB.A06", "TP.AB.A061", "TP.AB.A07", "TP.AB.A08",
          "TP.AB.A10", "TP.AB.A11", "TP.AB.A14", "TP.AB.A16", "TP.AB.A24", "TP.AB.A25"]


def kalemler(s):
    """Bir günün analitik bilançosu (bin TL) -> kalemler (milyar TL)."""
    m = lambda k: s[k] / 1e6
    k = {"dis": m("TP.AB.A02"), "yuk": m("TP.AB.A10"), "haz": m("TP.AB.A05") - m("TP.AB.A25"),
         "api": m("TP.AB.A06") - m("TP.AB.A24"), "deg": m("TP.AB.A08"), "dig": m("TP.AB.A061") + m("TP.AB.A07")}
    k["ndv"] = k["dis"] - k["yuk"]
    k["niv"] = k["haz"] + k["api"] + k["deg"] + k["dig"]
    k["rp"] = k["ndv"] + k["niv"]
    if abs(k["rp"] - m("TP.AB.A16")) > 0.01:
        raise ValueError(f"rezerv para kimliği tutmadı: {k['rp']} / {m('TP.AB.A16')}")
    return k


def onceki_gun(gunler, t):
    """t tarihine eşit ya da ondan önceki en yakın gözlem günü."""
    aday = [g for g in gunler if g <= t]
    return aday[-1] if aday else None


def hesapla():
    bas = date.today() - timedelta(days=430)
    d = b.evds_cek(KODLAR, bas)
    kur = b.evds_cek(["TP.DK.USD.A.YTL"], bas)
    if not d or not kur:
        print("tcmb_bilanco: EVDS alınamadı, önceki değer korunur")
        return None
    gun = {}
    for kod, seri in d.items():
        for t, v in seri:
            gun.setdefault(t, {})[kod] = v
    gunler = sorted(t for t, s in gun.items() if all(k in s for k in KODLAR))
    if len(gunler) < 260:
        print(f"tcmb_bilanco: yetersiz gözlem ({len(gunler)}), önceki değer korunur")
        return None
    K = {t: kalemler(gun[t]) for t in gunler}
    son = gunler[-1]
    ref = {"h1": onceki_gun(gunler, son - timedelta(days=7)), "h4": onceki_gun(gunler, son - timedelta(days=28)),
           "y1": onceki_gun(gunler, son - timedelta(days=364))}
    yuvarla = lambda k: {a: round(v, 1) for a, v in k.items()}
    # Son 52 hafta: en son gözlemle aynı haftanın günü (yoksa o günden önceki en yakın gözlem)
    haftalar = []
    for i in range(52, -1, -1):
        t = onceki_gun(gunler, son - timedelta(days=7 * i))
        if t and (not haftalar or haftalar[-1]["t"] != t.isoformat()):
            haftalar.append({"t": t.isoformat(), **yuvarla(K[t])})
    # Net rezerv haftalık değişimi (milyar ABD doları)
    kd = dict(kur["TP.DK.USD.A.YTL"])
    def usd(t):
        k = kd.get(t) or kd.get(onceki_gun(sorted(kd), t))
        s = gun[t]
        return {"dis": s["TP.AB.A02"] / k / 1e6, "dyuk": s["TP.AB.A11"] / k / 1e6, "bmev": s["TP.AB.A14"] / k / 1e6, "kur": k}
    u1, u0 = usd(son), usd(ref["h1"])
    net_rezerv = {"son_tarih": son.isoformat(), "onceki_tarih": ref["h1"].isoformat(),
                  "kalemler": {"dis": round(u1["dis"] - u0["dis"], 2), "dyuk": round(-(u1["dyuk"] - u0["dyuk"]), 2),
                               "bmev": round(-(u1["bmev"] - u0["bmev"]), 2)},
                  "kur": {"son": u1["kur"], "onceki": u0["kur"]}}
    # Seviye: sitedeki net rezerv (MacroLenz hesaplaması, kalibrasyonlu) ile aynı seri
    g = b.evds_cek(["TP.AB.A02", "TP.AB.A11", "TP.AB.A14", "TP.DK.USD.A.YTL",
                    "TP.SWAPTEKTAR.TOTALSTOKALIMYONLU", "TP.SWAPTEKTAR.TOTALSTOKSATIMYONLU"], b.KALIBRASYON["tarih"], frekans=2)
    nseri = {p["t"]: p for p in (b.net_rezerv_seri(g) if g else [])}
    n1, n0 = nseri.get(son.isoformat()), nseri.get(ref["h1"].isoformat())
    if n1 and n0:
        net_rezerv.update({"son": n1["net"], "onceki": n0["net"], "son_swap_haric": n1["swap_haric"], "onceki_swap_haric": n0["swap_haric"]})
    else:
        net_rezerv = None
        print("tcmb_bilanco: net rezerv seviyesi bulunamadı, net rezerv şelalesi yazılmadı")
    cikti = {"guncelleme": datetime.now(timezone.utc).isoformat(timespec="seconds"), "birim": "milyar TL",
             "son": {"t": son.isoformat(), **yuvarla(K[son])},
             "referans": {a: {"t": t.isoformat(), **yuvarla(K[t])} for a, t in ref.items()},
             "haftalar": haftalar, "net_rezerv_degisim": net_rezerv,
             "kaynak": "TCMB Analitik Bilanço (EVDS bie_abanlbil: TP.AB.A02, A05, A06, A061, A07, A08, A10, A11, A14, A16, A24, A25) ve USD/TL alış kuru (TP.DK.USD.A.YTL)",
             "url": b.EVDS_SAYFA}
    print(f"tcmb_bilanco: {son}, {len(haftalar)} hafta")
    return cikti


if __name__ == "__main__":
    c = hesapla()
    if c:
        print(json.dumps({k: c[k] for k in ("son", "referans", "net_rezerv_degisim")}, ensure_ascii=False, indent=1))
