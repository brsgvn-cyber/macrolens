"""TL Carry / Risk Primi Rejim Sinyali (ZihniSinir sekmesi, 2026-12-20).

Çıktı: data/fx_regime_signal.json

Formül (Barış'ın tanımı; 2026-12-24'te fark yerine BÖLÜM oldu):
  TR_Real   = TCMB politika faizi (1 hafta repo) - TÜFE yıllık
  US_Real   = Fed politika faizi (hedef aralığın orta noktası) - ABD TÜFE (CPI-U) yıllık
  Real_Diff = TR_Real - US_Real
  CDS_Ratio = TR 5Y CDS / ABD 5Y CDS
  z_X_N     = (X - kayan_ortalama_N(X)) / kayan_std_N(X)        N = 24 veya 36 ay
  Signal_N  = z_Real_N / z_CDS_N   (birimsiz oran, σ değildir)

Payda kuralı: |z_CDS_N| < PAYDA_ESIK (0,25) ise oran tanımsızdır; signal_N null yazılır, neden_N = "payda" olur ve
grafikte çizgi kesilir (sonsuz veya şişmiş değer çizilmez, değer kırpılmaz). 0,25 seçimi: 2020-2026 serisinde eşik
0,20 iken en büyük mutlak oran 24A'da 16,6 ve 36A'da 13,5; 0,25'te ikisi de 8,1'e iner ve 0,30'da değişmez.

Rejim okuması orandan TEK BAŞINA çıkmaz: bölmede (+)/(-) ile (-)/(+) aynı eksi işareti, (+)/(+) ile (-)/(-) aynı artı
işareti verir. Bu yüzden çıkarma formülünün ±1,5σ eşikleri kaldırıldı; rejim iki bileşenin işaretinden okunur (rejim()):
  carry_lehine  z_Real > 0, z_CDS < 0  (sinyal eksi)   reel faiz farkı güçlü, risk primi düşük
  kur_baskisi   z_Real < 0, z_CDS > 0  (sinyal eksi)   reel faiz farkı zayıf, risk primi yüksek
  ikisi_yuksek  z_Real > 0, z_CDS > 0  (sinyal artı)   1'in üstünde reel fark, altında risk primi daha belirgin
  ikisi_dusuk   z_Real < 0, z_CDS < 0  (sinyal artı)   1'in üstünde reel farktaki zayıflık daha belirgin
  notr          |z_Real| < 0,25        (sinyal sıfıra yakın) reel faiz farkı ortalamasında, işaret anlam taşımaz
  tanimsiz      |z_CDS| < 0,25         sinyal yok

İlk N ay ısınma penceresidir: pencere tam dolmadan sinyal üretilmez (NaN yerine null, neden_N = "veri").

Veri ve yayım gecikmesi (geleceği görme hatası olmasın diye her gözlem yalnız yayımlandığı günden itibaren kullanılır):
  - Politika faizi: data/gecmis/tcmb_politika_faizi.csv + site.json politika_faizi_gecmis (yürürlük tarihi).
  - TÜFE yıllık: site.json tahvil10_tufe (TÜİK, EVDS); M ayı verisi M+1 ayının 3'ünden itibaren.
  - Fed: FRED DFEDTARL ve DFEDTARU (günlük). ABD TÜFE: FRED CPIAUCSL; M ayı verisi M+1 ayının 15'inden itibaren
    (BLS yayım günü ayın 10-15'i arasında değişir; 15 temkinli varsayımdır).
  - USD/TL: TCMB EVDS TP.DK.USD.A.YTL (döviz alış, günlük).
  - TR 5Y CDS: data/gecmis/cds_tr_5y_wgb_haftalik.csv (worldgovernmentbonds.com, Aralık 2015'ten haftalık, 2026-12-20'de
    alındı) + cds_tr_5y_gunluk_baris.csv (Barış'ın günlük dışa aktarımı, 2022'den; çakışan günde geçerli) + site geçmişi
    ve günlük cds.json kayıtları. En fazla 21 gün ileri taşınır; 7 günden eski değer proxy işaretlenir.
  - ABD 5Y CDS: data/gecmis/cds_abd_5y_wgb_haftalik.csv (worldgovernmentbonds.com, Nisan 2017'den haftalık). Seyrek ve
    zaman zaman donuk bir seridir: 7 günden eski ya da 3 haftadır değişmeyen değerle hesaplanan satırlar is_cds_proxy: true.
    ABD dosyası yoksa CDS bileşeni yalnız TR CDS'nin z-skorudur ve tüm satırlar proxy işaretlenir.
  - Günlük CDS çekimi (inbox) iki ülke için birden gelmezse geçmiş haftalık yedekle yeniden hesaplanmaz: önceki çıktıda son
    tam çekime kadar olan satırlar aynen korunur, son CDS değerleri oradan taşınır (meta.cds_son_tam_cekim, 2026-12-25).

Bu bir rejim okumasıdır, kur veya faiz için tahmin, hedef ya da seviye değildir.

Kullanım:
  python3 scripts/fx_rejim_sinyali.py                     # haftalık (varsayılan)
  python3 scripts/fx_rejim_sinyali.py --siklik gunluk     # iş günü (24 ay = 504 gün)
  python3 scripts/fx_rejim_sinyali.py --siklik aylik
  python3 scripts/fx_rejim_sinyali.py --tr-cds uzun_tr_cds.csv --abd-cds abd_cds.csv
"""
import argparse
import csv
import io
import json
import math
import os
import sys
import time
import urllib.request
from bisect import bisect_right
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_site_data import evds_parcali  # noqa: E402

FRED_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={s}"
PENCERE_AY = (24, 36)
ADIM_AY = {"gunluk": 21, "haftalik": 52 / 12, "aylik": 1}   # 24 ay: 504 iş günü, 104 hafta, 24 ay
CDS_TASIMA_GUN = 7
PAYDA_ESIK = 0.25   # |z_CDS| bunun altındaysa oran tanımsız sayılır
PAY_ESIK = 0.25     # |z_Real| bunun altındaysa rejim "nötr" okunur


FRED_ONBELLEK_YAZ = True


def fred(seri):
    """FRED serisi; başarılı çekim data/gecmis/fred/<seri>.csv'ye yazılır (sabah akışında yazılmaz, yalnız okunur),
    çekim başarısızsa o kayıt kullanılır."""
    yedek = KOK / "data" / "gecmis" / "fred" / f"{seri}.csv"
    try:
        n = _fred_cek(seri)
    except Exception as e:  # noqa: BLE001
        if not yedek.exists():
            raise
        print(f"{e}; kayıtlı kopya kullanılıyor ({yedek.name})")
        return csv_oku(yedek)
    if not FRED_ONBELLEK_YAZ:
        return n
    yedek.parent.mkdir(parents=True, exist_ok=True)
    yedek.write_text("tarih;deger\n" + "".join(f"{t.isoformat()};{v}\n" for t, v in n), encoding="utf-8")
    return n


def _fred_cek(seri):
    """FRED serisi. FRED_API_KEY varsa resmi API, yoksa anahtarsız CSV (ara sıra 403 verir; üç deneme)."""
    anahtar = os.environ.get("FRED_API_KEY")
    if anahtar:
        url = f"https://api.stlouisfed.org/fred/series/observations?series_id={seri}&api_key={anahtar}&file_type=json"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.loads(r.read().decode("utf-8"))
        return [(date.fromisoformat(o["date"]), float(o["value"])) for o in d.get("observations", []) if o.get("value") not in (None, ".", "")]
    son_hata = None
    for deneme in range(4):
        try:
            req = urllib.request.Request(FRED_CSV.format(s=seri), headers={"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                metin = r.read().decode("utf-8")
            break
        except Exception as e:  # noqa: BLE001
            son_hata = e
            time.sleep(3 * (deneme + 1))
    else:
        raise RuntimeError(f"FRED {seri} alınamadı: {son_hata}")
    out = []
    for satir in csv.reader(io.StringIO(metin)):
        if len(satir) < 2 or satir[0] in ("DATE", "observation_date"):
            continue
        try:
            out.append((date.fromisoformat(satir[0]), float(satir[1])))
        except ValueError:
            continue
    return out


def csv_oku(yol):
    """tarih;deger CSV (başlıklı)."""
    out = []
    with Path(yol).open(encoding="utf-8") as f:
        r = csv.reader(f, delimiter=";")
        next(r, None)
        for s in r:
            if len(s) >= 2 and s[0] and s[1]:
                try:
                    out.append((date.fromisoformat(s[0].strip()), float(s[1].replace(",", "."))))
                except ValueError:
                    continue
    return sorted(out)


def wgb_inbox(os_kok, dosya):
    """macrolenz-os sabah çekimi: inbox/<tarih>/<dosya> (worldgovernmentbonds.com günlük geçmiş, tam seri).
    En yeni tarihli klasördeki geçerli dosya okunur; yoksa boş liste."""
    if not os_kok:
        return [], None
    for k in sorted((Path(os_kok) / "inbox").glob("20*-*-*"), reverse=True):
        f = k / dosya
        if not f.exists():
            continue
        try:
            q = json.loads(f.read_text(encoding="utf-8"))["result"]["quote"]
            n = sorted((date.fromisoformat(x["DATA_VAL"]), float(x["CLOSE_VAL"])) for x in q.values()
                       if x.get("DATA_VAL") and x.get("CLOSE_VAL") is not None)
            n = [(t, v) for t, v in n if t.weekday() < 5]
            if n:
                return n, k.name
        except (ValueError, KeyError, TypeError, OSError):
            continue
    return [], None


def ay_sonra(y, a, n, gun):
    a += n
    y += (a - 1) // 12
    a = (a - 1) % 12 + 1
    return date(y, a, gun)


class Basamak:
    """Yayım/yürürlük tarihli adım serisi: o güne kadar bilinen son değer."""

    def __init__(self, noktalar, tasima_gun=None):
        n = sorted(noktalar)
        self.t = [p[0] for p in n]
        self.v = [p[1] for p in n]
        self.tasima = tasima_gun

    def __call__(self, g):
        i = bisect_right(self.t, g) - 1
        if i < 0:
            return None
        if self.tasima is not None and (g - self.t[i]).days > self.tasima:
            return None
        return self.v[i]

    def ilk(self):
        return self.t[0] if self.t else None


def kayan_z(degerler, n):
    """Tam pencere dolmadan None. Örneklem std (ddof=1). Pencerede eksik değer varsa None."""
    out = [None] * len(degerler)
    for i in range(n - 1, len(degerler)):
        w = degerler[i - n + 1:i + 1]
        if any(x is None for x in w) or degerler[i] is None:
            continue
        m = sum(w) / n
        s = math.sqrt(sum((x - m) ** 2 for x in w) / (n - 1))
        if s > 1e-12:
            out[i] = (degerler[i] - m) / s
    return out


def sinyal(z_real, z_cds):
    """Sinyal = z_Real / z_CDS -> (değer, neden). Eksik girdide (None, "veri"), payda sıfıra yakınsa (None, "payda")."""
    if z_real is None or z_cds is None or not (math.isfinite(z_real) and math.isfinite(z_cds)):
        return None, "veri"
    if abs(z_cds) < PAYDA_ESIK:
        return None, "payda"
    return z_real / z_cds, None


def rejim(z_real, z_cds):
    """Rejim, oranın değerinden değil iki bileşenin işaretinden okunur (bkz. dosya başı)."""
    if z_real is None or z_cds is None:
        return None
    if abs(z_cds) < PAYDA_ESIK:
        return "tanimsiz"
    if abs(z_real) < PAY_ESIK:
        return "notr"
    if z_real > 0:
        return "carry_lehine" if z_cds < 0 else "ikisi_yuksek"
    return "kur_baskisi" if z_cds > 0 else "ikisi_dusuk"


def yuvarla(x, n):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(x, n)


CDS_ALAN = ("cds_tr", "cds_us", "cds_ratio", "is_cds_proxy")


def son_iyi(yol, siklik):
    """Önceki çıktıda günlük CDS'nin tam geldiği son çekim: {"tarih", "tr": [t, v], "abd": [t, v], "satirlar": {date: satır}} ya da None."""
    try:
        d = json.loads(Path(yol).read_text(encoding="utf-8"))
        m, seri = d["meta"], d["seri"]
        if m.get("siklik") != siklik or not seri or "neden_24" not in seri[0]:
            return None
        k = m.get("cds_son_tam_cekim")
        if not k:
            if not m.get("cds_abd_sabah_cekimi"):
                return None
            k = {"tarih": m["cds_abd_sabah_cekimi"], "tr": [m["girdi_son"]["cds_tr"], seri[-1]["cds_tr"]],
                 "abd": [m["girdi_son"]["cds_abd"], seri[-1]["cds_us"]]}
        return {**k, "satirlar": {s["date"]: s for s in seri if s["date"] <= k["tarih"]}}
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return None


def sabitle(satirlar, iyi, alanlar):
    """Son tam çekime kadar olan satırlarda verilen alanlar önceki çıktıdan aynen alınır."""
    for s in satirlar:
        e = (iyi or {}).get("satirlar", {}).get(s["date"])
        if e:
            s.update({k: e[k] for k in alanlar if k in e})


def main(argv=None):
    global FRED_ONBELLEK_YAZ
    ap = argparse.ArgumentParser()
    ap.add_argument("--siklik", choices=["gunluk", "haftalik", "aylik"], default="haftalik")
    ap.add_argument("--site", default=str(KOK / "data" / "site.json"))
    ap.add_argument("--cikti", default=str(KOK / "data" / "fx_regime_signal.json"))
    ap.add_argument("--tr-cds", help="uzun TR 5Y CDS geçmişi, tarih;deger CSV (baz puan); mevcut seriyle birleşir")
    ap.add_argument("--abd-cds", help="ABD 5Y CDS geçmişi, tarih;deger CSV (baz puan)")
    ap.add_argument("--bas", default="2018-06-01")
    ap.add_argument("--os", help="macrolenz-os yolu: inbox/<tarih>/cds_tr5y.json ve cds_us5y.json (sabah çekimi) okunur")
    ap.add_argument("--fred-onbellek-yazma", action="store_true", help="data/gecmis/fred kopyasını güncelleme (sabah akışı)")
    a = ap.parse_args(argv)
    FRED_ONBELLEK_YAZ = not a.fred_onbellek_yazma

    site = json.loads(Path(a.site).read_text(encoding="utf-8"))["turkiye"]
    bas = date.fromisoformat(a.bas)
    bugun = date.today()

    # Politika faizi (yürürlük tarihi)
    pf = csv_oku(KOK / "data" / "gecmis" / "tcmb_politika_faizi.csv")
    for p in site.get("politika_faizi_gecmis", {}).get("degisimler", []):
        pf.append((date.fromisoformat(p["t"]), float(p["v"])))
    politika = Basamak(dict(pf).items())

    # TÜFE yıllık: M ayı, M+1'in 3'ünden itibaren
    tufe = []
    for p in site.get("tahvil10_tufe", {}).get("seri", []):
        if p.get("tufe") is None:
            continue
        y, m = map(int, p["t"].split("-"))
        tufe.append((ay_sonra(y, m, 1, 3), float(p["tufe"])))
    tr_tufe = Basamak(tufe)
    tufe_son_ay = max((p["t"] for p in site.get("tahvil10_tufe", {}).get("seri", []) if p.get("tufe") is not None), default=None)

    # Fed hedef aralığı orta noktası ve ABD TÜFE yıllık
    alt, ust = dict(fred("DFEDTARL")), dict(fred("DFEDTARU"))
    fed = Basamak([(t, (alt[t] + ust[t]) / 2) for t in ust if t in alt])
    cpi = fred("CPIAUCSL")
    cpi_d = {(t.year, t.month): v for t, v in cpi}
    abd_tufe_n, cpi_son_ay = [], None
    for (y, m), v in sorted(cpi_d.items()):
        once = cpi_d.get((y - 1, m))
        if once:
            abd_tufe_n.append((ay_sonra(y, m, 1, 15), (v / once - 1) * 100))
            cpi_son_ay = f"{y}-{m:02d}"
    abd_tufe = Basamak(abd_tufe_n)

    # USD/TL günlük (EVDS)
    kur = evds_parcali("TP.DK.USD.A.YTL", bas)
    if not kur:
        eski = Path(a.cikti)
        print("EVDS USD/TL alınamadı; " + ("önceki dosya korunuyor." if eski.exists() else "çıktı üretilmedi."))
        return 0 if eski.exists() else 1
    usd = Basamak(kur, tasima_gun=5)

    # TR CDS: worldgovernmentbonds.com haftalık (2015'ten) + Barış'ın günlük dışa aktarımı (2022'den, çakışan günde geçerli)
    #         + site geçmişi ve günlük cds.json kayıtları (son günler)
    G = KOK / "data" / "gecmis"
    tr_gunluk = wgb_inbox(a.os, "cds_tr5y.json")[0]
    abd_gunluk, abd_inbox = wgb_inbox(a.os, "cds_us5y.json")   # sabah çekimi (günlük, tam geçmiş) varsa geçerli
    tam_cekim = bool(tr_gunluk and abd_gunluk)
    iyi = None if tam_cekim or a.tr_cds or a.abd_cds else son_iyi(a.cikti, a.siklik)
    cds_d = {}
    for kaynak in (csv_oku(G / "cds_tr_5y_wgb_haftalik.csv"), csv_oku(G / "cds_5y_haftalik.csv"),
                   [(date.fromisoformat(p["t"]), float(p["v"])) for p in site.get("cds_5y_haftalik", {}).get("seri", [])],
                   csv_oku(G / "cds_tr_5y_gunluk_baris.csv"), csv_oku(a.tr_cds) if a.tr_cds else [],
                   tr_gunluk):
        cds_d.update(dict(kaynak))
    if iyi:
        cds_d.setdefault(date.fromisoformat(iyi["tr"][0]), iyi["tr"][1])
    cds_n = sorted(cds_d.items())
    tr_cds = Basamak(cds_n, tasima_gun=21)
    tr_tarih = Basamak([(t, t) for t, _ in cds_n])

    # ABD CDS: worldgovernmentbonds.com haftalık (Nisan 2017'den). Seyrek ve zaman zaman donuk (aynı değer haftalarca);
    # 7 günden eski ya da 3+ hafta değişmeyen değer kullanıldığında satır is_cds_proxy: true işaretlenir.
    abd_yol = a.abd_cds or (G / "cds_abd_5y_wgb_haftalik.csv")
    abd_n = csv_oku(abd_yol) if Path(abd_yol).exists() else []
    if iyi:
        abd_n = sorted({**dict(abd_n), date.fromisoformat(iyi["abd"][0]): iyi["abd"][1]}.items())
    if abd_gunluk:
        abd_d = dict(abd_n)
        abd_d.update(dict(abd_gunluk))
        abd_n = sorted(abd_d.items())
    abd_cds = Basamak(abd_n, tasima_gun=45) if abd_n else None
    donuk = set()
    for i in range(2, len(abd_n)):
        if abd_n[i][1] == abd_n[i - 1][1] == abd_n[i - 2][1]:
            donuk.add(abd_n[i][0])
    abd_tarih = Basamak([(t, t) for t, _ in abd_n]) if abd_n else None

    # Örnekleme günleri (iş günü / hafta sonu cuma / ay sonu) ve son geçerli kur günü
    gunler, g = [], bas
    while g <= bugun:
        if g.weekday() < 5:
            gunler.append(g)
        g += timedelta(days=1)
    if a.siklik == "haftalik":
        h = {}
        for g in gunler:
            h[g.isocalendar()[:2]] = g
        gunler = list(h.values())
    elif a.siklik == "aylik":
        h = {}
        for g in gunler:
            h[(g.year, g.month)] = g
        gunler = list(h.values())
    son_kur = kur[-1][0]
    gunler = [g for g in gunler if g <= son_kur or (a.siklik != "gunluk" and (g - son_kur).days <= 4)]

    satirlar = []
    for g in gunler:
        p, t, f, c, u = politika(g), tr_tufe(g), fed(g), abd_tufe(g), usd(g)
        if None in (p, t, f, c, u):
            continue
        trc = tr_cds(g)
        usc = abd_cds(g) if abd_cds else None
        if usc is not None:
            t_abd = abd_tarih(g)
            proxy = (g - t_abd).days > CDS_TASIMA_GUN or t_abd in donuk
        else:
            proxy = True
        if trc is not None and (g - tr_tarih(g)).days > CDS_TASIMA_GUN:
            proxy = True
        satirlar.append({
            "date": g.isoformat(), "usdtry": u, "tr_policy": p, "tr_cpi": t, "us_fed": f, "us_cpi": c,
            "tr_real": p - t, "us_real": f - c, "real_diff": (p - t) - (f - c),
            "cds_tr": trc, "cds_us": usc, "cds_ratio": (trc / usc) if (trc is not None and usc) else None,
            "is_cds_proxy": proxy,
        })

    sabitle(satirlar, iyi, CDS_ALAN)
    rd = [s["real_diff"] for s in satirlar]
    # CDS bileşeni: ABD CDS dosyası varsa oran (eski/donuk ABD değeriyle hesaplananlar proxy işaretli);
    # ABD CDS hiç yoksa yalnız TR CDS (tüm satırlar proxy). İki tür aynı pencerede karışmaz.
    cds_girdi = [s["cds_ratio"] for s in satirlar] if abd_cds else [s["cds_tr"] for s in satirlar]
    pencereler = {}
    for ay in PENCERE_AY:
        n = round(ay * ADIM_AY[a.siklik])
        zr, zc = kayan_z(rd, n), kayan_z(cds_girdi, n)
        for i, s in enumerate(satirlar):
            sig, neden = sinyal(zr[i], zc[i])
            s[f"z_real_{ay}"], s[f"z_cds_{ay}"], s[f"signal_{ay}"] = yuvarla(zr[i], 3), yuvarla(zc[i], 3), yuvarla(sig, 3)
            s[f"neden_{ay}"], s[f"rejim_{ay}"] = neden, rejim(zr[i], zc[i])
        sabitle(satirlar, iyi, [f"{k}_{ay}" for k in ("z_real", "z_cds", "signal", "neden", "rejim")])
        hesap = [s for s in satirlar if s[f"neden_{ay}"] != "veri"]     # iki z-skoru da var (payda tanımsız olabilir)
        gecerli = [s for s in hesap if s[f"signal_{ay}"] is not None]
        ozet = lambda s: {"date": s["date"], "signal": s[f"signal_{ay}"], "z_real": s[f"z_real_{ay}"], "z_cds": s[f"z_cds_{ay}"],
                          "neden": s[f"neden_{ay}"], "rejim": s[f"rejim_{ay}"]}
        pencereler[f"{ay}A"] = {
            "ay": ay, "gozlem": n, "ilk_sinyal": hesap[0]["date"] if hesap else None, "sinyal_sayisi": len(gecerli),
            "payda_tanimsiz": len(hesap) - len(gecerli), "son": ozet(satirlar[-1]) if hesap else None,
        }

    # Isınma öncesi satırlar grafikte kullanılmaz; dosyayı küçük tutmak için en kısa pencerenin ilk sinyalinden itibaren yazılır
    ilk24 = pencereler["24A"]["ilk_sinyal"]
    yaz = [s for s in satirlar if ilk24 and s["date"] >= ilk24]
    for s in yaz:
        for k in ("usdtry", "tr_policy", "tr_cpi", "us_fed", "us_cpi", "tr_real", "us_real", "real_diff", "cds_tr", "cds_us"):
            s[k] = yuvarla(s[k], 4 if k == "usdtry" else 2)
        s["cds_ratio"] = yuvarla(s["cds_ratio"], 3)

    proxy_hepsi = (not abd_cds) or (all(s["is_cds_proxy"] for s in yaz) if yaz else True)
    proxy_sayisi = sum(1 for s in yaz if s["is_cds_proxy"])
    cds_ilk = tr_cds.ilk()
    cikti = {
        "meta": {
            "ad": "TL Carry / Risk Primi Rejim Sinyali",
            "uretim": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "siklik": a.siklik,
            "pencereler": pencereler,
            "varsayilan_pencere": "24A",
            "formul": "z(reel faiz farkı) / z(CDS oranı)",
            "payda_esik": PAYDA_ESIK,
            "pay_esik": PAY_ESIK,
            "cds_tr_baslangic": cds_ilk.isoformat() if cds_ilk else None,
            "cds_abd_baslangic": abd_n[0][0].isoformat() if abd_n else None,
            "cds_abd_sabah_cekimi": abd_inbox,
            "cds_son_tam_cekim": {"tarih": yaz[-1]["date"], "tr": [cds_n[-1][0].isoformat(), cds_n[-1][1]], "abd": [abd_n[-1][0].isoformat(), abd_n[-1][1]]}
                                 if tam_cekim and yaz else {k: iyi[k] for k in ("tarih", "tr", "abd")} if iyi else None,
            "is_cds_proxy": proxy_hepsi,
            "proxy_satir": proxy_sayisi,
            "son_gozlem": yaz[-1]["date"] if yaz else None,
            "girdi_son": {"tufe_ay": tufe_son_ay, "abd_tufe_ay": cpi_son_ay, "usdtry": son_kur.isoformat(), "cds_tr": cds_n[-1][0].isoformat(),
                          "cds_abd": abd_n[-1][0].isoformat() if abd_n else None},
            "kaynaklar": [
                "TCMB 1 hafta repo (politika faizi, yürürlük tarihi)",
                "TÜİK TÜFE yıllık (TCMB EVDS)",
                "Fed hedef aralığı orta noktası (FRED DFEDTARL, DFEDTARU)",
                "ABD TÜFE, CPI-U (FRED CPIAUCSL)",
                "USD/TL döviz alış (TCMB EVDS TP.DK.USD.A.YTL)",
                "Türkiye 5Y CDS (worldgovernmentbonds.com 2015'ten haftalık; 2022'den günlük kayıt)",
                "ABD 5Y CDS (worldgovernmentbonds.com, Nisan 2017'den haftalık)",
            ],
            "notlar": [
                "TÜFE verisi yayım gününden (ayın 3'ü), ABD TÜFE ayın 15'inden itibaren kullanılır; arada son yayımlanan değer ileri taşınır.",
                "ABD 5Y CDS kaynağı yok: CDS bileşeni yalnız Türkiye 5Y CDS'nin z-skorudur (is_cds_proxy)." if not abd_cds else
                "ABD 5Y CDS seyrek ve zaman zaman donuk bir seridir: 7 günden eski ya da 3 haftadır değişmeyen ABD değeriyle hesaplanan noktalar 'proxy' işaretlidir.",
                f"Sinyal iki z-skorunun bölümüdür. Payda (CDS oranının z-skoru) -{PAYDA_ESIK} ile +{PAYDA_ESIK} arasındayken oran tanımsızdır, değer yazılmaz.".replace("0.25", "0,25"),
                "Eksi sinyal iki zıt durumda oluşur (güçlü reel fark ve düşük risk, ya da zayıf reel fark ve yüksek risk); rejim bileşenlerin işaretinden okunur.",
                "Rejim okumasıdır; kur veya faiz için tahmin, hedef ya da seviye değildir.",
            ],
        },
        "seri": yaz,
    }
    Path(a.cikti).write_text(json.dumps(cikti, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for k, v in pencereler.items():
        print(k, "gözlem", v["gozlem"], "ilk sinyal", v["ilk_sinyal"], "sinyal sayısı", v["sinyal_sayisi"], "son", v["son"])
    print("TR CDS başlangıç", cds_ilk, "| ABD", abd_n[0][0] if abd_n else None, "| proxy satır", proxy_sayisi, "/", len(yaz), "->", a.cikti)
    return 0


if __name__ == "__main__":
    sys.exit(main())
