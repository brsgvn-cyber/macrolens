#!/usr/bin/env python3
"""Örnek grafikler (önizleme) için EVDS verisini çeker.

EVDS erişimi olan ortamda çalıştırılır (anahtarı ortamın network secret ayarı ekler):
    python3 scripts/ornek_grafik_veri.py

Çıktılar:
    data/ornek/evds_katalog.json   seri keşfi (REDK ve politika faizi kodları için)
    data/ornek/ornek_grafik.json   dört örnek grafiğin verisi

Grafikler: 1) TÜFE ve ÜFE bazlı reel efektif döviz kuru (aylık, 2016-01'den) ve aylık
ortalama USD/TL, 2) TCMB brüt altın, döviz ve toplam rezerv (haftalık, 2022-01'den),
3) politika faizi ve yıllık TÜFE (aylık, 2019-01'den), 4) AOFM ve politika faizi
(günlük, 2021-01'den).
"""
import json
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402  (evds_cek, evds_ayikla)

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "data" / "ornek"
TABANLAR = ["https://evds3.tcmb.gov.tr/igmevdsms-dis/", "https://evds3.tcmb.gov.tr/igmevdsms-dis/service/evds/"]
ANAHTAR_KELIMELER = ["reel efektif", "politika faiz", "bir hafta", "1 hafta", "haftalık repo", "fonlama"]
UA = {"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"}
deneme_log = []


def getir(yol):
    """EVDS meta veri uç noktası: iki taban adresi dener, JSON döndürür (olmazsa None)."""
    for taban in TABANLAR:
        url = taban + yol
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                d = json.loads(r.read().decode("utf-8-sig"))
            deneme_log.append({"url": url, "durum": "tamam"})
            return d
        except Exception as e:  # noqa: BLE001
            deneme_log.append({"url": url, "durum": f"hata: {str(e)[:120]}"})
    return None


def liste(d):
    if isinstance(d, list):
        return d
    if isinstance(d, dict):
        for k in ("items", "data", "dataGroups", "series"):
            if isinstance(d.get(k), list):
                return d[k]
    return []


def ad(x):
    return " ".join(str(x.get(k, "")) for k in ("DATAGROUP_NAME", "SERIE_NAME", "TOPIC_TITLE_TR", "name", "NAME")).lower()


def kesif():
    gruplar = liste(getir("datagroups/mode=0&type=json"))
    bulunan = [g for g in gruplar if any(k in ad(g) for k in ANAHTAR_KELIMELER)]
    for kod in ("bie_rktufey", "bie_rkufey", "bie_rkyiufey"):
        if not any(g.get("DATAGROUP_CODE") == kod for g in bulunan):
            bulunan.append({"DATAGROUP_CODE": kod, "DATAGROUP_NAME": "(tahmini grup kodu)"})
    katalog = []
    for g in bulunan[:40]:
        kod = g.get("DATAGROUP_CODE")
        seriler = liste(getir(f"serieList/type=json&code={urllib.parse.quote(str(kod))}")) if kod else []
        katalog.append({
            "grup": kod, "grup_adi": g.get("DATAGROUP_NAME"), "frekans": g.get("FREQUENCY_STR") or g.get("FREQUENCY"),
            "baslangic": g.get("START_DATE"), "bitis": g.get("END_DATE"),
            "seriler": [{"kod": s.get("SERIE_CODE"), "ad": s.get("SERIE_NAME"), "frekans": s.get("FREQUENCY_STR"),
                         "baslangic": s.get("START_DATE"), "bitis": s.get("END_DATE")} for s in seriler],
        })
    return {"toplam_grup": len(gruplar), "eslesen": katalog}


def seri_bul(katalog, *kelimeler, haric=()):
    for g in katalog["eslesen"]:
        for s in g["seriler"]:
            a = f"{g.get('grup_adi') or ''} {s.get('ad') or ''}".lower()
            if all(k in a for k in kelimeler) and not any(h in a for h in haric) and s.get("kod"):
                return s["kod"], s.get("ad")
    return None, None


def nokta(liste_, gun=False):
    return [{"t": t.isoformat() if gun else t.isoformat()[:7], "v": round(v, 4)} for t, v in liste_]


def cek(kodlar, bas, frekans=None, toplama=None):
    url_ek = ""
    if toplama:
        url_ek = "&aggregationTypes=" + "-".join([toplama] * len(kodlar))
    if url_ek:  # evds_cek toplama parametresi almıyor; EVDS sabitini geçici genişlet
        eski = b.EVDS
        b.EVDS = eski + url_ek
        try:
            return b.evds_cek(kodlar, bas, frekans=frekans)
        finally:
            b.EVDS = eski
    return b.evds_cek(kodlar, bas, frekans=frekans)


def cek_parcali(kod, bas, yil_adim=1):
    """EVDS tek istekte yaklaşık 1000 gözlem döndürüyor; günlük seriyi yıllık parçalarla çeker."""
    tum = {}
    y = bas.year
    while y <= date.today().year:
        a = max(bas, date(y, 1, 1)); z = min(date.today(), date(y + yil_adim - 1, 12, 31))
        url = b.EVDS.format(s=kod, a=a.strftime("%d-%m-%Y"), b=z.strftime("%d-%m-%Y"))
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                d = json.loads(r.read().decode("utf-8-sig"))
            for t, v in b.evds_ayikla(d, [kod])[kod]:
                tum[t] = v
        except Exception as e:  # noqa: BLE001
            print(f"EVDS {kod} {y} alınamadı: {e}")
        y += yil_adim
    return sorted(tum.items())


def main():
    CIKTI.mkdir(parents=True, exist_ok=True)
    katalog = kesif()
    katalog["denemeler"] = deneme_log
    (CIKTI / "evds_katalog.json").write_text(json.dumps(katalog, ensure_ascii=False, indent=1), encoding="utf-8")
    sonuc = {"uretim": date.today().isoformat(), "kaynak": "TCMB EVDS", "notlar": []}

    # 1) REDK: katalogdan; bulunamazsa bilinen kodlar denenir.
    redk = {}
    for ad_, kelime, tahmin in (("tufe", "tüfe", ["TP.RK.T1.Y", "TP.RK.T1.Y.2025"]),
                                ("ufe", "üfe", ["TP.RK.U1.Y", "TP.RK.U01.Y", "TP.RK.U1.Y.2025"])):
        haric = ("gelişmekte", "gelişmiş", "birim") + (("tüfe",) if ad_ == "ufe" else ())
        kod, isim = seri_bul(katalog, "reel efektif", kelime, haric=haric)
        adaylar = ([kod] if kod else []) + tahmin
        for k in adaylar:
            v = cek([k], date(2016, 1, 1), frekans=5)
            if v and v[k]:
                redk[ad_] = {"kod": k, "ad": isim, "seri": nokta(v[k])}
                break
        else:
            sonuc["notlar"].append(f"REDK {ad_} bulunamadı, denenen: {adaylar}")
    usd = cek(["TP.DK.USD.A.YTL"], date(2016, 1, 1), frekans=5, toplama="avg")
    if usd:
        redk["usdtl_aylik_ort"] = {"kod": "TP.DK.USD.A.YTL (aylık ortalama)", "seri": nokta(usd["TP.DK.USD.A.YTL"])}
    sonuc["redk"] = redk

    # 2) Rezervler (milyon $, haftalık).
    r = cek(["TP.AB.C1", "TP.AB.C2", "TP.AB.TOPLAM"], date(2022, 1, 1))
    if r:
        sonuc["rezerv"] = {"birim": "milyon ABD doları", "altin": nokta(r["TP.AB.C1"], True),
                           "doviz": nokta(r["TP.AB.C2"], True), "toplam": nokta(r["TP.AB.TOPLAM"], True)}
    else:
        sonuc["notlar"].append("Rezerv serileri alınamadı")

    # 3) ve 4) Politika faizi: katalogdan (bir hafta vadeli repo); AOFM günlük; yıllık TÜFE aylık.
    pkod, pad = seri_bul(katalog, "politika")
    if not pkod:
        pkod, pad = seri_bul(katalog, "bir hafta", "repo")
    if pkod:
        p = cek([pkod], date(2019, 1, 1))
        if p and p[pkod]:
            sonuc["politika_faizi"] = {"kod": pkod, "ad": pad, "seri": nokta(p[pkod], True)}
    if "politika_faizi" not in sonuc:
        sonuc["notlar"].append("Politika faizi serisi EVDS'de bulunamadı; data/gecmis kararlarından kurulacak")
    a = cek_parcali("TP.APIFON4", date(2021, 1, 1))
    if a:
        sonuc["aofm"] = {"kod": "TP.APIFON4", "seri": nokta(a, True)}
    t = b.evds_cek(["TP.FG.J0"], date(2018, 1, 1), formul=3)
    t2 = b.evds_cek(["TP.TUKFIY2025.GENEL"], date(2025, 1, 1), formul=3)
    tufe = {}
    for kaynak in (t, t2):  # yeni bazlı seri eskiyi ezer
        if kaynak:
            for tt, v in next(iter(kaynak.values())):
                tufe[tt.isoformat()[:7]] = round(v, 2)
    sonuc["tufe_yillik"] = [{"t": k, "v": tufe[k]} for k in sorted(tufe) if k >= "2019-01"]

    (CIKTI / "ornek_grafik.json").write_text(json.dumps(sonuc, ensure_ascii=False), encoding="utf-8")
    ozet = {k: (len(v.get("seri", [])) if isinstance(v, dict) and "seri" in v else
                ({kk: len(vv) if isinstance(vv, list) else len(vv.get("seri", [])) for kk, vv in v.items() if kk != "birim"}
                 if isinstance(v, dict) else (len(v) if isinstance(v, list) else v)))
            for k, v in sonuc.items()}
    print(json.dumps(ozet, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
