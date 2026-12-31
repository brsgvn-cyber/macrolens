"""VİOP USD/TL vadeli kontratlarından zımni TL faiz eğrisi (Terminal Görünümü, 2026-12-15).

Baris kararı: sitede VİOP fiyatı veya kur bilgisi YAYIMLANMAZ; yalnız hesaplanan zımni faiz oranı yayımlanır.

Kaynak: VİOP kontrat son fiyatları OYAK Yatırım'ın herkese açık VİOP sayfasından (en az 15 dakika gecikmeli;
Baris'in önerisi, 2026-12-23; robots.txt açık). Sayfa BIST verisinin yeniden yayımlanmasını yasaklar: kontrat fiyatı
hiçbir dosyaya veya çıktıya yazılmaz. USD faizi SOFR (FRED, anahtarsız CSV).

Yöntem (ileri başlangıçlı, kur gerektirmez): en yakın vadeli USD/TL kontratı (F0, vade T0) başlangıç alınır.
Her sonraki kontrat (Fi, vade Ti) için, d = Ti - T0 gün:
    zımni TL faizi = ((Fi / F0) x (1 + SOFR x d / 360) - 1) x 365 / d
Sonuç basit yıllık faizdir. Vade, kontrat ayının son iş günüdür; yarım gün ve tatil sayılmaz
(VİOP sözleşme kuralı). Ay sonuna denk gelen sabit tatil 28 Ekim (yarım gün) ve 29 Ekim'dir; dinî bayram ay sonuna
gelirse listeye eklenmelidir (2027'de yok).
Hacmi 1 milyon TL'nin altındaki kontratlar (seyrek işlem) dışarıda bırakılır.

Zaman (2026-12-24): sayfa sabah fiyatları sıfırlar, vadeler gün içinde işlem gördükçe dolar. Bu yüzden eğri yalnız
seans kapandıktan sonra (15.15-24.00 UTC, 18.15-03.00 TSİ) alınır; .github/workflows/zimni.yml her iş günü akşamı
çalıştırır. Sabah akışı (build_site_data.py) akşamki değeri korur.
    python3 scripts/terminal_zimni.py --site data/site.json   dosyayı günceller
    python3 scripts/terminal_zimni.py --dene                  yalnız kaynak erişimini sınar, yazmaz

Geçmiş ve anlık piyasa
fiyatlamasıdır; MacroLenz tahmini değildir.

Önceki eğri (Baris, 2026-12-23): her akşam hesaplanan oranlar `gecmis` listesine tarihle eklenir (kontrat fiyatı
yazılmaz) ve bir ay öncesine en yakın kayıt `onceki` olarak bugünkü başlangıç vadesine çevrilir. Kayıt bir ayı
doldurana kadar en eski kayıt gösterilir; sitede tarihi açıkça yazılır.
"""
from __future__ import annotations

import re
import urllib.request
from datetime import date, datetime, timedelta, timezone

AY_AD = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
EN_AZ_HACIM_TL = 1_000_000
KONTRAT_USD = 1000
VIOP_URL = "https://www.oyakyatirim.com.tr/viop"
SOFR_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=SOFR&cosd={a}"


AY_SONU_TATIL = {(10, 28), (10, 29)}  # (ay, gün); 28 Ekim yarım gün


SABIT_TATIL = {(1, 1), (4, 23), (5, 1), (5, 19), (7, 15), (8, 30), (10, 29)}  # borsa kapalı; sayfa önceki günün fiyatını tutabilir


def son_is_gunu(y: int, m: int) -> date:
    d = (date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)
    while d.weekday() >= 5 or (d.month, d.day) in AY_SONU_TATIL:
        d -= timedelta(days=1)
    return d


def sofr() -> tuple[float, str]:
    a = (date.today() - timedelta(days=20)).isoformat()
    with urllib.request.urlopen(SOFR_URL.format(a=a), timeout=30) as r:
        satir = [s.split(",") for s in r.read().decode().strip().splitlines()[1:]]
    satir = [(t, float(v)) for t, v in satir if v not in ("", ".")]
    t, v = satir[-1]
    return v / 100, t


def _sayi(x: str) -> float:
    return float(x.replace(".", "").replace(",", "."))


def kontratlari_ayikla(sayfa: str) -> list[dict]:
    """Standart (ay sonu vadeli) USD/TL kontratları. Sütunlar: kod, açıklama, fiyat, değişim, alış, satış, hacim (bin adet)."""
    out = []
    for satir in re.findall(r"<tr[^>]*>(.*?)</tr>", sayfa, re.S):
        h = [re.sub(r"<[^>]+>", " ", c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", satir, re.S)]
        m = re.fullmatch(r"F_USDTRY(\d{2})(\d{2})", h[0]) if len(h) == 7 else None
        if not m or not _sayi(h[2]):
            continue
        ay, y, fiyat = int(m.group(1)), 2000 + int(m.group(2)), _sayi(h[2])
        out.append({"vade": son_is_gunu(y, ay), "etiket": f"{AY_AD[ay - 1]} {y}", "fiyat": fiyat,
                    "hacim": _sayi(h[6]) * 1000 * KONTRAT_USD * fiyat})
    return sorted(out, key=lambda x: x["vade"])


def viop_usdtry() -> list[dict]:
    with urllib.request.urlopen(VIOP_URL, timeout=30) as r:
        return kontratlari_ayikla(r.read().decode("utf-8"))


def kontrat_sec(kontratlar: list[dict], bugun: date) -> list[dict]:
    # Vadesi bugün dolan kontrat uzlaşma fiyatına yaklaşır, diğer vadelerle aynı anın fiyatı değildir; başlangıç alınmaz
    k = [x for x in kontratlar if x["vade"] > bugun]
    return [x for x in k if x["hacim"] >= EN_AZ_HACIM_TL]


GECMIS_GUN = 60  # saklanan takvim günü
TAM_SAYFA = 12  # fiyatı dolu kontrat sayısı bundan azsa sayfa eksiktir, önceki eğri korunur
EN_AZ_NOKTA = 3  # düşük hacimli günde eğri daha az vadeyle de yayımlanır; bundan azıyla yayımlanmaz
EN_AZ_FARK_GUN = 5  # daha yeni kayıt "önceki eğri" sayılmaz


def bir_ay_once(g: date) -> date:
    y, m = (g.year, g.month - 1) if g.month > 1 else (g.year - 1, 12)
    return date(y, m, min(g.day, ((date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)).day))


def kayit(z: dict) -> dict:
    """Eğrinin geçmişe yazılan özeti: yalnız hesaplanan oranlar."""
    return {"tarih": z["olusturma_zamani"][:10], "baslangic_vadesi": z["baslangic_vadesi"], "sofr": z["sofr"],
            "oranlar": {n["vade"]: n["zimni_tl"] for n in z["noktalar"]}}


def yeniden_bazla(k: dict, baslangic: str) -> dict[str, float]:
    """Kayıtlı oranları başka bir başlangıç vadesine çevirir (kontrat fiyatı gerekmez).

    Fi/F0 = (1 + i x d/365) / (1 + SOFR x d/360); iki vadenin oranı yeni başlangıçtan itibaren zımni faizi verir.
    """
    if baslangic == k["baslangic_vadesi"]:
        return dict(k["oranlar"])
    if baslangic not in k["oranlar"]:
        return {}
    t0, s = date.fromisoformat(k["baslangic_vadesi"]), k["sofr"] / 100

    def fiyat_orani(vade: str) -> float:
        d = (date.fromisoformat(vade) - t0).days
        return (1 + k["oranlar"][vade] / 100 * d / 365) / (1 + s * d / 360)

    out = {}
    for vade in k["oranlar"]:
        d = (date.fromisoformat(vade) - date.fromisoformat(baslangic)).days
        if d > 0:
            out[vade] = round((fiyat_orani(vade) / fiyat_orani(baslangic) * (1 + s * d / 360) - 1) * 365 / d * 100, 2)
    return out


def gecmis_ekle(z: dict, eski: dict | None) -> dict:
    """Bugünkü eğriyi geçmişe ekler, bir ay öncesine en yakın kaydı `onceki` alanına koyar."""
    bugun = date.fromisoformat(z["olusturma_zamani"][:10])
    kayitlar = {k["tarih"]: k for k in (eski or {}).get("gecmis", [])}
    if eski and eski.get("noktalar"):
        kayitlar.setdefault(eski["olusturma_zamani"][:10], kayit(eski))
    kayitlar[bugun.isoformat()] = kayit(z)
    sinir = (bugun - timedelta(days=GECMIS_GUN)).isoformat()
    z["gecmis"] = [kayitlar[t] for t in sorted(kayitlar) if t >= sinir]
    hedef, son_vade = bir_ay_once(bugun), z["noktalar"][-1]["vade"]
    adaylar = []
    for k in z["gecmis"]:
        t = date.fromisoformat(k["tarih"])
        oran = {v: o for v, o in yeniden_bazla(k, z["baslangic_vadesi"]).items() if v <= son_vade}
        if (bugun - t).days >= EN_AZ_FARK_GUN and len(oran) >= 3:
            adaylar.append((abs((t - hedef).days), k["tarih"], oran))
    z.pop("onceki", None)
    if adaylar:
        uzaklik, tarih, oran = min(adaylar, key=lambda a: a[:2])
        z["onceki"] = {"tarih": tarih, "bir_ay": uzaklik <= 5, "oranlar": oran}
    return z


def seans_kapandi(simdi: datetime) -> bool:
    u = simdi.astimezone(timezone.utc)
    return (u.hour, u.minute) >= (15, 15)


def zimni_faiz() -> dict | None:
    if not seans_kapandi(datetime.now(timezone.utc)):
        print("zimni faiz: seans kapanmadan alınmaz; önceki değer korunur")
        return None
    sayfa = viop_usdtry()
    if len(sayfa) < TAM_SAYFA:
        print(f"zimni faiz: sayfada yalnız {len(sayfa)} kontratın fiyatı var, sayfa eksik; önceki değer korunur")
        return None
    k = kontrat_sec(sayfa, date.today())
    if len(k) < EN_AZ_NOKTA + 1:
        print(f"zimni faiz: yalnız {len(k)} kontrat yeterli işlem gördü; önceki değer korunur")
        return None
    r_usd, sofr_tarih = sofr()
    baz = k[0]
    noktalar = []
    for x in k[1:]:
        d = (x["vade"] - baz["vade"]).days
        i = ((x["fiyat"] / baz["fiyat"]) * (1 + r_usd * d / 360) - 1) * 365 / d
        noktalar.append({"vade": x["vade"].isoformat(), "etiket": x["etiket"], "gun": d, "zimni_tl": round(i * 100, 2)})
    return {
        "olusturma_zamani": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "baslangic_vadesi": baz["vade"].isoformat(), "baslangic_etiket": baz["etiket"],
        "sofr": round(r_usd * 100, 2), "sofr_tarih": sofr_tarih,
        "noktalar": noktalar,
        "kaynak": "VİOP USD/TL vadeli kontratları (Borsa İstanbul; OYAK Yatırım, 15 dakika gecikmeli), SOFR (FRED); MacroLenz hesabı. Kontrat fiyatı yayımlanmaz.",
    }


def main() -> int:
    import argparse
    import json
    from pathlib import Path
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", help="güncellenecek site.json")
    ap.add_argument("--dene", action="store_true", help="yalnız kaynak erişimini sınar")
    a = ap.parse_args()
    if a.dene:
        k = viop_usdtry()
        print(f"OYAK sayfası: fiyatı olan {len(k)} kontrat; SOFR tarihi {sofr()[1]}")
        return 0
    if not a.site:
        ap.error("--site veya --dene gerekli")
    simdi = datetime.now(timezone.utc)
    if not seans_kapandi(simdi):
        print("::warning::Çalışma seans kapanış aralığının dışında başladı; eğri alınmadı")
        return 0
    yol = Path(a.site)
    ham = yol.read_text(encoding="utf-8")
    site = json.loads(ham)
    t = site["turkiye"].setdefault("terminal", {})
    eski = t.get("zimni")
    if any(k["tarih"] == simdi.date().isoformat() for k in (eski or {}).get("gecmis", [])):
        print("Bugünün eğrisi zaten kayıtlı")
        return 0
    if (simdi.month, simdi.day) in SABIT_TATIL:
        print("Borsa bugün kapalı; eğri alınmadı")
        return 0
    z = zimni_faiz()
    if not z:
        return 1
    # Dinî bayramda sayfa son işlem gününün fiyatlarını tutar: oranlar aynıysa yeni gün diye kaydedilmez
    if eski and kayit(z)["oranlar"] == kayit(eski)["oranlar"]:
        print("Oranlar son kayıtla aynı, yeni işlem yok; eğri alınmadı")
        return 0
    t["zimni"] = gecmis_ekle(z, eski)
    yol.write_text(json.dumps(site, ensure_ascii=False, indent=1) + ("\n" if ham.endswith("\n") else ""), encoding="utf-8")
    print(f"Yazıldı: {len(z['noktalar'])} vade, geçmişte {len(z['gecmis'])} gün")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
