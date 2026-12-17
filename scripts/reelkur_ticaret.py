#!/usr/bin/env python3
"""Reel kur ile ihracatın ithalatı karşılama oranı (2026-12-17, Baris isteği).

Seriler
- İhracat ve ithalat (mal, aylık, USD): OECD, FRED XTEXVA01TRM667S ve XTIMVA01TRM667S.
- TÜFE bazlı reel efektif kur (geniş sepet, 2020=100): BIS, FRED RBTRBIS.
- TÜFE: TÜİK, EVDS TP.FG.J0 (2003=100), 2026'dan TP.TUKFIY2025.GENEL (2025=100) zinciri; 2003 öncesi OECD FRED TURCPIALLMINMEI ile zincirlenir.
- İTO İstanbul Ücretliler Geçinme Endeksi (1995=100): EVDS TP.FG.B01.95.

Yöntem
- Karşılama oranı (yıllık) = yıl içi ihracat toplamı / ithalat toplamı x 100 (son yıl: verisi olan aylar).
- İTO'ya göre reel kur (aylık) = RBTRBIS x (İTO / TÜFE); BIS endeksindeki Türkiye fiyatı yerine İTO konur.
  2020 ortalaması 100 olacak biçimde yeniden ölçeklenir. Yıllık değerler aylık ortalamadır (son yıl: verisi olan aylar).

Çıktı: data/reelkur_ticaret.json. Kullanım: python3 scripts/reelkur_ticaret.py
Bir kaynak alınamazsa dosya değiştirilmez (önceki veri korunur).
"""
import csv
import io
import json
import sys
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "data" / "reelkur_ticaret.json"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={s}"
BAS_YIL = 1999


def fred(kod):
    req = urllib.request.Request(FRED.format(s=kod), headers={"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        metin = r.read().decode("utf-8")
    out = {}
    for satir in csv.DictReader(io.StringIO(metin)):
        try:
            out[satir["observation_date"][:7]] = float(satir[kod])
        except (ValueError, KeyError):
            continue
    if not out:
        raise RuntimeError(f"FRED {kod} boş")
    return out


def evds_aylik(kod, bas):
    d = b.evds_cek([kod], bas)
    if not d or not d.get(kod):
        raise RuntimeError(f"EVDS {kod} alınamadı")
    return {t.isoformat()[:7]: v for t, v in d[kod] if v is not None}


def hesapla():
    ihr, ith, redk = fred("XTEXVA01TRM667S"), fred("XTIMVA01TRM667S"), fred("RBTRBIS")
    tufe_oecd = fred("TURCPIALLMINMEI")
    tufe_tuik = evds_aylik("TP.FG.J0", date(2003, 1, 1))
    ito = evds_aylik("TP.FG.B01.95", date(1996, 1, 1))

    # TÜFE zinciri: TÜİK 2003=100, 2003 öncesi OECD serisinin Ocak 2003 oranıyla
    k = tufe_tuik["2003-01"] / tufe_oecd["2003-01"]
    tufe = {m: v * k for m, v in tufe_oecd.items() if m < "2003-01"}
    tufe.update(tufe_tuik)
    # TÜİK 2025=100 yeni seri (TP.FG.J0 Ocak 2026'da bitti): ortak son ayın oranıyla zincirlenir
    yeni = evds_aylik("TP.TUKFIY2025.GENEL", date(2025, 1, 1))
    ortak = max(m for m in yeni if m in tufe_tuik)
    k2 = tufe_tuik[ortak] / yeni[ortak]
    tufe.update({m: v * k2 for m, v in yeni.items() if m > ortak})

    aylar = sorted(m for m in redk if m in ito and m in tufe and m >= "1996-01")
    ham = {m: redk[m] * ito[m] / tufe[m] for m in aylar}
    taban = [ham[m] for m in aylar if m.startswith("2020-")]
    olcek = 100 / (sum(taban) / len(taban))
    redk_ito = {m: v * olcek for m, v in ham.items()}

    yillar = []
    son_yil = max(int(m[:4]) for m in ihr)
    for y in range(BAS_YIL, son_yil + 1):
        tm = [m for m in ihr if m.startswith(f"{y}-") and m in ith]
        rm = [m for m in redk if m.startswith(f"{y}-")]
        im = [m for m in redk_ito if m.startswith(f"{y}-")]
        if not tm:
            continue
        yillar.append({
            "y": y,
            "oran": round(sum(ihr[m] for m in tm) / sum(ith[m] for m in tm) * 100, 1),
            "ihr_mlr": round(sum(ihr[m] for m in tm) / 1e9, 1), "ith_mlr": round(sum(ith[m] for m in tm) / 1e9, 1),
            "redk_tufe": round(sum(redk[m] for m in rm) / len(rm), 1) if rm else None,
            "redk_ito": round(sum(redk_ito[m] for m in im) / len(im), 1) if im else None,
            "ay_ticaret": len(tm), "ay_redk": len(rm), "ay_ito": len(im),
        })
    return {
        "uretim": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "son_ay": {"ticaret": max(m for m in ihr if m in ith), "redk": max(redk), "ito": max(ito), "tufe": max(tufe)},
        "yillik": yillar,
        "kaynak": "OECD ve BIS (FRED üzerinden: XTEXVA01TRM667S, XTIMVA01TRM667S, RBTRBIS), İTO İstanbul Ücretliler Geçinme Endeksi (1995=100) ve TÜİK TÜFE (TCMB EVDS: TP.FG.B01.95, TP.FG.J0 ve TP.TUKFIY2025.GENEL; 2003 öncesi OECD TURCPIALLMINMEI)",
    }


def guncelle():
    """build_site_data.py'den çağrılır; hata olursa önceki dosya korunur."""
    try:
        v = hesapla()
    except Exception as e:  # noqa: BLE001
        print(f"reelkur_ticaret: alınamadı, önceki dosya korundu ({e})")
        return False
    CIKTI.write_text(json.dumps(v, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"yazıldı: {CIKTI} (son yıl {v['yillik'][-1]})")
    return True


if __name__ == "__main__":
    sys.exit(0 if guncelle() else 1)
