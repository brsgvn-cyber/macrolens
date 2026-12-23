"""VİOP USD/TL vadeli kontratlarından zımni TL faiz eğrisi (Terminal Görünümü, 2026-12-15).

Baris kararı: sitede VİOP fiyatı veya kur bilgisi YAYIMLANMAZ; yalnız hesaplanan zımni faiz oranı yayımlanır.

Kaynak: VİOP kontrat son fiyatları OYAK Yatırım'ın herkese açık VİOP sayfasından (en az 15 dakika gecikmeli;
Baris'in önerisi, 2026-12-23; robots.txt açık). Sayfa BIST verisinin yeniden yayımlanmasını yasaklar: kontrat fiyatı
hiçbir dosyaya veya çıktıya yazılmaz. USD faizi SOFR (FRED, anahtarsız CSV).

Yöntem (ileri başlangıçlı, kur gerektirmez): en yakın vadeli USD/TL kontratı (F0, vade T0) başlangıç alınır.
Her sonraki kontrat (Fi, vade Ti) için, d = Ti - T0 gün:
    zımni TL faizi = ((Fi / F0) x (1 + SOFR x d / 360) - 1) x 365 / d
Sonuç basit yıllık faizdir. Vade, kontrat ayının son iş günüdür (resmî tatiller dikkate alınmaz).
Hacmi 1 milyon TL'nin altındaki kontratlar (seyrek işlem) dışarıda bırakılır. Seans açılmadan hacimler sıfırsa
en yakın 13 kontratın son fiyatı kullanılır. Geçmiş ve anlık piyasa
fiyatlamasıdır; MacroLenz tahmini değildir.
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


def son_is_gunu(y: int, m: int) -> date:
    d = (date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)
    while d.weekday() >= 5:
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
    k = [x for x in kontratlar if x["vade"] >= bugun]
    if not any(x["hacim"] for x in k):  # seans açılmadı
        return k[:13]
    return [x for x in k if x["hacim"] >= EN_AZ_HACIM_TL]


def zimni_faiz() -> dict | None:
    k = kontrat_sec(viop_usdtry(), date.today())
    if len(k) < 3:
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


if __name__ == "__main__":
    import json
    print(json.dumps(zimni_faiz(), ensure_ascii=False, indent=1))
