#!/usr/bin/env python3
"""Günlük eurobond bülteninden Türkiye Cumhuriyeti USD eurobond getirilerini ayıklar (kullanım hakkı: Baris teyidi, 2026-12-13).

build_site_data.py her sabah site_verisi() ile çağırır (2026-12-23); alınamazsa önceki değer korunur.

Kullanım:
    python3 eurobond.py <çıktı.json>                 en yeni bülteni gedik.com'dan bulur ve indirir
    python3 eurobond.py <çıktı.json> --pdf <bülten.pdf>   yerel PDF'ten ayıklar (ağ erişimi yok)

Gereken: pdftotext (poppler-utils). PDF ve HTML depoya yazılmaz; yalnız getiri verisi JSON olarak yazılır.
Kaynak: robots.txt (gedik.com) User-Agent * için Allow: /; bülten dipnotu verinin Bloomberg kaynaklı olduğunu belirtir.
"""
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
from datetime import date, datetime
from pathlib import Path

SAYFA = "https://gedik.com/yurt-disi-piyasa-bultenleri/eurobond-fiyat-bulteni"
UA = {"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"}
PDF_RE = re.compile(r"https://cdn\.gedik\.com/cdn/bulletin/(\d{4})/(\d{2})/(\d{2})/Eurobond_Bulten_[^\"' ]+?\.pdf")
TARIH_RE = re.compile(r"\d{2}/\d{2}/\d{4}")


def indir(url, zaman=60):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=zaman) as r:
        return r.read()


def en_yeni_pdf():
    """Bülten sayfasındaki PDF bağlantılarından tarihi en yeni olanı döndürür: (url, date)."""
    html = indir(SAYFA).decode("utf-8", "replace")
    adaylar = {(m.group(0), date(int(m.group(1)), int(m.group(2)), int(m.group(3)))) for m in PDF_RE.finditer(html)}
    if not adaylar:
        raise RuntimeError("Bülten sayfasında PDF bağlantısı bulunamadı (sayfa yapısı değişmiş olabilir)")
    return max(adaylar, key=lambda a: a[1])


def metne_cevir(pdf_yolu):
    return subprocess.run(["pdftotext", "-layout", str(pdf_yolu), "-"], check=True,
                          capture_output=True, text=True).stdout


def bulten_tarihi(metin):
    m = re.search(r"Günlük Eurobond Bülteni\s+(\d{2})\.(\d{2})\.(\d{4})", metin)
    return date(int(m.group(3)), int(m.group(2)), int(m.group(1))) if m else None


def ayikla(metin):
    """'TÜRKİYE CUMHURİYETİ' satırlarından USD cinsi tahvilleri çıkarır.

    Satır düzeni: Tanım | ISIN | Tahvil Tipi | Nominal | Kupona Kalan Gün | Vade | Kupon | İhraç (Milyar) |
    Alış Getiri | Alış Fiyatı | Satış Fiyatı | Satış Getiri | Ortalama Kirli Fiyat | Para Birimi | Moody's
    """
    satirlar, gorulen = [], set()
    for satir in metin.splitlines():
        if not satir.strip().startswith("TÜRKİYE CUMHURİYETİ"):
            continue
        t = satir.split()
        vade_i = next((i for i, x in enumerate(t) if TARIH_RE.fullmatch(x)), None)
        if vade_i is None or len(t) < vade_i + 9:
            continue
        isin = t[2]
        kupon, ihrac, alis_g, _alis_f, _satis_f, satis_g, _kirli, para = t[vade_i + 1:vade_i + 9]
        if para != "USD" or isin in gorulen:
            continue
        gorulen.add(isin)
        satirlar.append({
            "isin": isin,
            "vade": datetime.strptime(t[vade_i], "%d/%m/%Y").date().isoformat(),
            "kupon": float(kupon),
            "ihrac_milyar": float(ihrac),
            "alis_getiri": float(alis_g),
            "satis_getiri": float(satis_g),
            "orta_getiri": round((float(alis_g) + float(satis_g)) / 2, 3),
        })
    return sorted(satirlar, key=lambda r: r["vade"])


def site_verisi(eski=None):
    """site.json turkiye.eurobond biçimi: {tarih, tahviller:[{isin, vade, kupon, getiri}]}; getiri = alış ve satış ortalaması.
    Bülten öncekinden eskiyse ya da tahvil sayısı belirgin düşükse (tablo düzeni değişmiş olabilir) hata verir."""
    url, sayfa_tarihi = en_yeni_pdf()
    with tempfile.TemporaryDirectory() as d:
        pdf = Path(d) / "bulten.pdf"
        pdf.write_bytes(indir(url))
        metin = metne_cevir(pdf)
    t = (bulten_tarihi(metin) or sayfa_tarihi).isoformat()
    liste = [{"isin": x["isin"], "vade": x["vade"], "kupon": x["kupon"], "getiri": x["orta_getiri"]} for x in ayikla(metin)]
    if eski and t < eski["tarih"]:
        raise RuntimeError(f"bülten ({t}) sitedeki veriden ({eski['tarih']}) eski")
    if len(liste) < (0.8 * len(eski["tahviller"]) if eski else 10):
        raise RuntimeError(f"yalnız {len(liste)} tahvil ayıklandı")
    if any(not 0 < x["getiri"] < 25 for x in liste):
        raise RuntimeError("getiri aralık dışında")
    return {"tarih": t, "tahviller": liste}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cikti = Path(sys.argv[1])
    url = None
    if "--pdf" in sys.argv:
        pdf = Path(sys.argv[sys.argv.index("--pdf") + 1])
        metin = metne_cevir(pdf)
    else:
        url, _ = en_yeni_pdf()
        with tempfile.TemporaryDirectory() as d:
            pdf = Path(d) / "bulten.pdf"
            pdf.write_bytes(indir(url))
            metin = metne_cevir(pdf)
    tahviller = ayikla(metin)
    if not tahviller:
        raise RuntimeError("Hiç Türkiye Cumhuriyeti USD tahvili ayıklanamadı (tablo düzeni değişmiş olabilir)")
    t = bulten_tarihi(metin)
    sonuc = {
        "kaynak": "Gedik Yatırım Günlük Eurobond Bülteni (veri kaynağı: Bloomberg)",
        "bulten_tarihi": t.isoformat() if t else None,
        "bulten_url": url,
        "kapsam": "Türkiye Cumhuriyeti, USD cinsi eurobondlar; getiriler % (gerçekleşmiş, bülten anı)",
        "tahviller": tahviller,
    }
    cikti.parent.mkdir(parents=True, exist_ok=True)
    cikti.write_text(json.dumps(sonuc, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(tahviller)} tahvil, bülten {sonuc['bulten_tarihi']}, yazıldı {cikti}")


if __name__ == "__main__":
    main()
