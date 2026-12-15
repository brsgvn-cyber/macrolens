"""VİOP USD/TL vadeli kontratlarından zımni TL faiz eğrisi (Terminal Görünümü, 2026-12-15).

Baris kararı: sitede VİOP fiyatı veya kur bilgisi YAYIMLANMAZ; yalnız hesaplanan zımni faiz oranı yayımlanır.

Kaynak: VİOP kontrat son fiyatları borsapy kütüphanesiyle (İş Yatırım VİOP sayfası, yaklaşık 15 dakika gecikmeli);
USD faizi SOFR (FRED, anahtarsız CSV).

Yöntem (ileri başlangıçlı, kur gerektirmez): en yakın vadeli USD/TL kontratı (F0, vade T0) başlangıç alınır.
Her sonraki kontrat (Fi, vade Ti) için, d = Ti - T0 gün:
    zımni TL faizi = ((Fi / F0) x (1 + SOFR x d / 360) - 1) x 365 / d
Sonuç basit yıllık faizdir. Vade, kontrat ayının son iş günüdür (resmî tatiller dikkate alınmaz).
Hacmi 1 milyon TL'nin altındaki kontratlar (seyrek işlem) dışarıda bırakılır. Geçmiş ve anlık piyasa
fiyatlamasıdır; MacroLenz tahmini değildir.
"""
from __future__ import annotations

import re
import subprocess
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone

AYLAR = {"Ocak": 1, "Subat": 2, "Şubat": 2, "Mart": 3, "Nisan": 4, "Mayis": 5, "Mayıs": 5, "Haziran": 6, "Temmuz": 7,
         "Agustos": 8, "Ağustos": 8, "Eylul": 9, "Eylül": 9, "Ekim": 10, "Kasim": 11, "Kasım": 11, "Aralik": 12, "Aralık": 12}
AY_AD = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
EN_AZ_HACIM_TL = 1_000_000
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


def viop_usdtry():
    try:
        from borsapy import VIOP
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "borsapy"], check=True)
        from borsapy import VIOP
    f = VIOP().futures
    out = []
    for _, s in f[f["category"] == "currency"].iterrows():
        m = re.match(r"USDTRY (\w+) (\d{4}) Vadeli", str(s["contract"]))
        if not m or m.group(1) not in AYLAR or not s["price"]:
            continue
        hacim = max(abs(s.get("volume_tl") or 0), abs(s.get("volume_qty") or 0))  # sütun adları kaynakta karışık
        y, ay = int(m.group(2)), AYLAR[m.group(1)]
        out.append({"vade": son_is_gunu(y, ay), "etiket": f"{AY_AD[ay - 1]} {y}", "fiyat": float(s["price"]), "hacim": hacim})
    return sorted(out, key=lambda x: x["vade"])


def zimni_faiz() -> dict | None:
    k = [x for x in viop_usdtry() if x["hacim"] >= EN_AZ_HACIM_TL and x["vade"] >= date.today()]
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
        "kaynak": "VİOP USD/TL vadeli kontratları (Borsa İstanbul; borsapy ile), SOFR (FRED); MacroLenz hesabı. Kontrat fiyatı yayımlanmaz.",
    }


if __name__ == "__main__":
    import json
    print(json.dumps(zimni_faiz(), ensure_ascii=False, indent=1))
