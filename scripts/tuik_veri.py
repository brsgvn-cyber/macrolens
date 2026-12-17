#!/usr/bin/env python3
"""TÜİK grafik verisi (2026-12-17, Baris isteği: "TÜİK grafikleri hazırlansın").

Girdi: macrolenz-os deposundaki data/tuik/*.json. Bu dosyaları macrolenz-os'ta GitHub Actions
(tuik-veri.yml) TÜİK'in resmî SDMX API'sinden hafta içi her gün günceller.
Çıktı: data/tuik.json
- dis_ticaret.aylik: ihracat ve ithalat birim değer endeksleri (ABD doları bazlı, 2015=100),
  miktar endeksleri (2015=100) ve dış ticaret hadleri = ihracat birim değer / ithalat birim değer x 100.
- kisi_basi: Türkiye kişi başı GSYH, cari fiyatlarla, ABD doları ve TL (yıllık).
Bir girdi okunamazsa önceki data/tuik.json korunur.

Kullanım: python3 scripts/tuik_veri.py --os ../macrolenz-os
"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "data" / "tuik.json"


def seri(os_kok, ad, birim=None):
    """data/tuik/<ad>.json içinden tek seri: {dönem: değer}. birim verilirse UNIT_MEASURE süzülür."""
    d = json.loads((os_kok / "data" / "tuik" / f"{ad}.json").read_text(encoding="utf-8"))
    secilen = [s for s in d["seriler"] if birim is None or s["anahtar"].get("UNIT_MEASURE") == birim]
    if len(secilen) != 1:
        raise ValueError(f"{ad}: {len(secilen)} seri (1 bekleniyordu)")
    return {t: v for t, v in secilen[0]["gozlemler"] if v is not None}


def hesapla(os_kok):
    ihr_bde, ith_bde = seri(os_kok, "ihracat_birim_deger"), seri(os_kok, "ithalat_birim_deger")
    ihr_mik, ith_mik = seri(os_kok, "ihracat_miktar"), seri(os_kok, "ithalat_miktar")
    aylar = sorted(set(ihr_bde) & set(ith_bde))
    aylik = []
    for t in aylar:
        aylik.append({"d": t, "ihr_bde": round(ihr_bde[t], 2), "ith_bde": round(ith_bde[t], 2),
                      "hadler": round(ihr_bde[t] / ith_bde[t] * 100, 2),
                      "ihr_mik": round(ihr_mik[t], 2) if t in ihr_mik else None,
                      "ith_mik": round(ith_mik[t], 2) if t in ith_mik else None})
    usd, tl = seri(os_kok, "kisi_basi_gsyh", "USD"), seri(os_kok, "kisi_basi_gsyh", "TRY")
    kisi = [{"y": int(y), "usd": round(usd[y]), "tl": round(tl[y]) if y in tl else None} for y in sorted(usd)]
    if not aylik or not kisi:
        raise ValueError("boş seri")
    return {
        "kaynak": "TÜİK",
        "olusturma_zamani": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dis_ticaret": {"son_ay": aylik[-1]["d"], "aylik": aylik,
                        "kaynak": "TÜİK Dış Ticaret Endeksleri (DF_IHRACAT_BIRIM_DEGER_V1, DF_ITHALAT_BIRIM_DEGER_ENDEKSI_V1, DF_IHRACAT_MIKTAR_ENDEKS_V1, DF_ITHALAT_MIKTAR_ENDEKS_V1)"},
        "kisi_basi": {"son_yil": kisi[-1]["y"], "yillik": kisi,
                      "kaynak": "TÜİK Bölgesel Gayrisafi Yurt İçi Hasıla, Türkiye toplamı (DF_UH_BH_KISI_BASI)"},
    }


def guncelle(os_kok):
    veri = hesapla(Path(os_kok).resolve())
    CIKTI.write_text(json.dumps(veri, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return veri


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--os", required=True, help="macrolenz-os deposunun yolu")
    a = ap.parse_args()
    v = guncelle(a.os)
    print(f"data/tuik.json: dış ticaret son ay {v['dis_ticaret']['son_ay']}, kişi başı GSYH son yıl {v['kisi_basi']['son_yil']}")


if __name__ == "__main__":
    main()
