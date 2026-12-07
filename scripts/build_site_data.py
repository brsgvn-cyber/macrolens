#!/usr/bin/env python3
"""MacroLenz Research web sitesi için Türkiye veri dosyasını (data/site.json) üretir.

Kaynak: macrolenz-os deposunun günlük ve haftalık çıktıları; ek olarak TCMB EVDS'den
TP.KTF17.USD (USD ticari kredi faizi, son 3 yıl). EVDS anahtarını bulut ortamının network secret
ayarı ekler; çekim başarısız olursa mevcut data/site.json'daki son seri korunur.

Kullanım:
    python3 scripts/build_site_data.py --os ../macrolenz-os [--cikti data/site.json]

Kurallar (macrolenz-os CLAUDE.md Bölüm 2):
  - Yalnız gerçekleşmiş, kaynaklı ve tarihli değerler yazılır. İleriye dönük seviye yazılmaz.
  - Bulunamayan veri dosyaya hiç yazılmaz (sitede o kutu gizlenir); tahminle doldurulmaz.
  - JSON UTF-8, ensure_ascii=False.
"""
import argparse
import csv
import json
import re
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


def sayi(metin):
    """'36,00' veya '3,75-4,00' gibi metinden ilk sayıyı (üst sınır için son sayıyı) döndürür."""
    if metin is None:
        return None
    parcalar = re.findall(r"\d+(?:[.,]\d+)?", str(metin))
    if not parcalar:
        return None
    return float(parcalar[-1].replace(",", "."))


def oku_json(yol):
    try:
        return json.loads(Path(yol).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def gunluk_klasorler(os_kok):
    """outputs/YYYY-MM-DD klasörlerini yeniden eskiye sıralar."""
    kl = [p for p in (os_kok / "outputs").iterdir() if re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.name)]
    return sorted(kl, key=lambda p: p.name, reverse=True)


def ilk_bulunan(klasorler, dosya, kosul=lambda d: True):
    for k in klasorler:
        d = oku_json(k / "raw" / dosya)
        if d and d.get("durum") in ("tamam", "kismi") and kosul(d):
            return d
    return None


def politika_kararlari(os_kok):
    yol = os_kok / "data" / "faiz" / "politika_kararlari.csv"
    sonuc = {}
    with yol.open(encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter=";"):
            onceki = sonuc.get(r["banka"])
            if onceki and onceki["karar_tarihi"] >= r["karar_tarihi"]:
                continue
            sonuc[r["banka"]] = {
                "deger": sayi(r["politika_faizi"]),
                "metin": r["politika_faizi"],
                "karar_tarihi": r["karar_tarihi"],
                "karar": r["karar"],
                "aciklama": r["aciklama"],
                "sonraki_toplanti": r["sonraki_toplanti"] or None,
                "kaynak": r["kaynak"],
                "url": r["url"],
            }
    return sonuc


def tufe(klasorler, faiz):
    """En yeni TÜFE yıllık değeri: günlük turkey.json (TÜİK açıklaması) veya Faiz Monitörü (EVDS)."""
    adaylar = []
    for k in klasorler:
        d = oku_json(k / "raw" / "turkey.json")
        if not d:
            continue
        for v in d.get("veri", {}).get("dun_aciklanan_resmi_veri", []) or []:
            if str(v.get("gosterge", "")).startswith("TÜFE"):
                m = re.search(r"yıllık %([\d.,]+)", str(v.get("gerceklesen", "")))
                ay = re.search(r"\(([^)]+)\)", v.get("gosterge", ""))
                if m:
                    adaylar.append({
                        "deger": float(m.group(1).replace(",", ".")),
                        "tarih": v.get("veri_tarihi"),
                        "donem": ay.group(1) if ay else None,
                        "kaynak": v.get("kaynak"),
                        "url": v.get("url"),
                    })
        if adaylar:
            break
    if faiz:
        t = faiz.get("turkiye", {}).get("enflasyon_ve_reel_faiz", {}).get("tufe_yillik", {})
        if t.get("durum") == "alindi":
            adaylar.append({"deger": t["son_deger"], "tarih": t["son_tarih"], "donem": None,
                            "kaynak": "TÜİK (TCMB EVDS)", "url": t.get("url")})
    adaylar = [a for a in adaylar if a.get("tarih")]
    return max(adaylar, key=lambda a: a["tarih"]) if adaylar else None


def seri_csv(yol, gun=260):
    try:
        with Path(yol).open(encoding="utf-8") as f:
            satirlar = [(r["tarih"], float(r["deger"])) for r in csv.DictReader(f, delimiter=";")]
    except (OSError, KeyError, ValueError):
        return []
    satirlar.sort()
    return [{"t": t, "v": v} for t, v in satirlar[-gun:]]


EVDS = "https://evds3.tcmb.gov.tr/igmevdsms-dis/series={s}&startDate={a}&endDate={b}&type=json"
USD_KREDI = {
    "kod": "TP.KTF17.USD",
    "ad": "Türkiye USD ticari kredi faizi (ağırlıklı ortalama, akım, haftalık)",
    "kaynak": "TCMB EVDS (TP.KTF17.USD)",
    "url": "https://evds3.tcmb.gov.tr",
}


def evds_seri(kod, gun):
    """EVDS'den seri çeker; [{t: YYYY-MM-DD, v}] döndürür. Hata olursa None."""
    a = (date.today() - timedelta(days=gun)).strftime("%d-%m-%Y")
    b = date.today().strftime("%d-%m-%Y")
    try:
        req = urllib.request.Request(EVDS.format(s=kod, a=a, b=b), headers={"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.loads(r.read().decode("utf-8-sig"))
    except Exception as e:
        print(f"EVDS {kod} alınamadı: {e}")
        return None
    alan = kod.replace(".", "_")
    seri = []
    for it in d.get("items", []):
        v = it.get(alan)
        if v in (None, "", "null"):
            continue
        try:
            seri.append({"t": datetime.strptime(it["Tarih"], "%d-%m-%Y").date().isoformat(), "v": float(v)})
        except (KeyError, ValueError):
            continue
    seri.sort(key=lambda p: p["t"])
    return seri or None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--os", required=True, help="macrolenz-os deposunun yolu")
    ap.add_argument("--cikti", default=str(Path(__file__).resolve().parent.parent / "data" / "site.json"))
    a = ap.parse_args()
    os_kok = Path(a.os).resolve()
    klasorler = gunluk_klasorler(os_kok)

    faiz_dosyalari = sorted(os_kok.glob("outputs/*/faiz_monitoru/raw/faiz_veri.json"))
    faiz = (oku_json(faiz_dosyalari[-1]) or {}).get("veri") if faiz_dosyalari else None

    out = {"olusturma_zamani": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "kaynak_donem": klasorler[0].name if klasorler else None,
           "turkiye": {}, "merkez_bankalari": {}}
    tr = out["turkiye"]

    kararlar = politika_kararlari(os_kok)
    adlar = {"TCMB": "Türkiye", "Fed": "ABD", "ECB": "Euro Bölgesi",
             "İngiltere Merkez Bankası": "İngiltere", "Japonya Merkez Bankası": "Japonya"}
    for banka, k in kararlar.items():
        out["merkez_bankalari"][banka] = {"ulke": adlar.get(banka, banka), **k}
    if "TCMB" in kararlar:
        tr["politika_faizi"] = kararlar["TCMB"]

    t = tufe(klasorler, faiz)
    if t:
        tr["tufe_yillik"] = t

    if faiz:
        b = faiz.get("turkiye", {}).get("enflasyon_ve_reel_faiz", {}).get("tufe_beklenti_12ay", {})
        if b.get("durum") == "alindi":
            tr["tufe_beklenti_12ay"] = {"deger": b["son_deger"], "tarih": b["son_tarih"],
                                        "onceki": b.get("onceki_deger"), "ad": b.get("ad"),
                                        "kaynak": b.get("kaynak"), "url": b.get("url")}

    cds = ilk_bulunan(klasorler, "cds.json")
    if cds:
        v = cds["veri"]
        tr["cds_5y"] = {"deger": v["son_deger"], "tarih": v["son_tarih"], "onceki": v.get("onceki_deger"),
                        "kaynak": "worldgovernmentbonds.com", "url": v.get("url")}
        g = ilk_bulunan(klasorler, "gosterge.json")
        gc = (g or {}).get("veri", {}).get("gostergeler", {}).get("cds", {})
        if gc.get("son_tarih") == v["son_tarih"]:
            tr["cds_5y"]["degisim_1_hafta"] = gc.get("1_hafta_degisim")

    tahvil = ilk_bulunan(klasorler, "tahvil.json")
    if tahvil:
        for ad in ("tr_2y", "tr_10y"):
            s = tahvil["veri"]["seriler"].get(ad, {})
            if s.get("durum") == "alindi":
                tr[ad] = {"deger": s["son_deger"], "tarih": s["son_gozlem_tarihi"], "onceki": s.get("onceki_deger"),
                          "ad": s.get("ad"), "kaynak": "doviz.com", "url": s.get("kaynak_url")}
    gecmis = seri_csv(os_kok / "data" / "tahvil" / "tr_2y.csv")
    if gecmis:
        tr["tr_2y_gecmis"] = {"seri": gecmis, "kaynak": "doviz.com",
                              "url": "https://www.doviz.com/tahvil/tr-2-yillik-tahvil/tarihsel-veri"}

    seri = evds_seri(USD_KREDI["kod"], 3 * 365 + 7)
    if seri:
        tr["usd_kredi"] = {"seri": seri, "deger": seri[-1]["v"], "tarih": seri[-1]["t"],
                           "ad": USD_KREDI["ad"], "kaynak": USD_KREDI["kaynak"], "url": USD_KREDI["url"]}
    else:
        eski = (oku_json(a.cikti) or {}).get("turkiye", {}).get("usd_kredi")
        if eski:
            tr["usd_kredi"] = eski
            print("USD kredi faizi: önceki site.json serisi korundu")

    Path(a.cikti).parent.mkdir(parents=True, exist_ok=True)
    Path(a.cikti).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"yazıldı: {a.cikti}  ({', '.join(tr.keys())})")


if __name__ == "__main__":
    main()
