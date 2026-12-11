#!/usr/bin/env python3
"""EVDS seri keşfi ve ham veri çekimi (önizleme grafikleri için, 2026-12-11).

EVDS erişimi olan ortamda çalıştırılır:  python3 scripts/evds_kesif.py
Çıktı: data/ornek/evds_kesif.json  (eşleşen veri grupları, seri adları ve son dönem verileri)

Aranan konular: Piyasa Katılımcıları Anketi, yurt dışı yerleşiklerin menkul kıymet
hareketleri (fiyat ve kur etkisinden arındırılmış), para arzı (M2), TÜFE endeksi.
"""
import json
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_site_data as b  # noqa: E402

KOK = Path(__file__).resolve().parent.parent
TABAN = "https://evds3.tcmb.gov.tr/igmevdsms-dis/"
UA = {"User-Agent": "Mozilla/5.0 MacroLenzFetcher/1.0"}
KONULAR = {
    "anket": (["piyasa katılımcıları"], date(2025, 6, 1)),
    "menkul": (["menkul kıymet", "yurt dışı yerleşik", "yurtdışı yerleşik"], date(2025, 6, 1)),
    "para_arzi": (["para arzı", "parasal büyüklük", "parasal buyukluk"], date(2020, 1, 1)),
}


def getir(yol):
    try:
        with urllib.request.urlopen(urllib.request.Request(TABAN + yol, headers=UA), timeout=90) as r:
            return json.loads(r.read().decode("utf-8-sig"))
    except Exception as e:  # noqa: BLE001
        print(f"hata {yol[:80]}: {e}")
        return None


def liste(d):
    if isinstance(d, list):
        return d
    if isinstance(d, dict):
        for k in ("items", "data"):
            if isinstance(d.get(k), list):
                return d[k]
    return []


def main():
    gruplar = liste(getir("datagroups/mode=0&type=json"))
    print("toplam grup", len(gruplar))
    sonuc = {"uretim": date.today().isoformat(), "konular": {}}
    for konu, (kelimeler, bas) in KONULAR.items():
        eslesen = [g for g in gruplar if any(k in str(g.get("DATAGROUP_NAME", "")).lower() for k in kelimeler)
                   and "arşiv" not in str(g.get("DATAGROUP_NAME", "")).lower()][:12]
        kayit = []
        for g in eslesen:
            kod = g.get("DATAGROUP_CODE")
            seriler = liste(getir(f"serieList/type=json&code={urllib.parse.quote(str(kod))}"))
            sk = [s.get("SERIE_CODE") for s in seriler if s.get("SERIE_CODE")][:80]
            veri = {}
            for i in range(0, len(sk), 15):
                parca = sk[i:i + 15]
                d = b.evds_cek(parca, bas)
                if d:
                    for k, v in d.items():
                        veri[k] = [[t.isoformat(), x] for t, x in v][-120:]
            kayit.append({"grup": kod, "ad": g.get("DATAGROUP_NAME"), "frekans": g.get("FREQUENCY_STR"),
                          "seriler": [{"kod": s.get("SERIE_CODE"), "ad": s.get("SERIE_NAME"), "frekans": s.get("FREQUENCY_STR"),
                                       "veri": veri.get(s.get("SERIE_CODE"), [])} for s in seriler[:80]]})
            print(konu, kod, g.get("DATAGROUP_NAME"), len(seriler), "seri,", sum(1 for x in veri.values() if x), "veri dolu")
        sonuc["konular"][konu] = kayit
    tufe = b.evds_cek(["TP.FG.J0"], date(2019, 12, 1))
    tufe2 = b.evds_cek(["TP.TUKFIY2025.GENEL"], date(2025, 1, 1))
    sonuc["tufe_endeks"] = {"TP.FG.J0": [[t.isoformat(), v] for t, v in (tufe or {}).get("TP.FG.J0", [])],
                            "TP.TUKFIY2025.GENEL": [[t.isoformat(), v] for t, v in (tufe2 or {}).get("TP.TUKFIY2025.GENEL", [])]}
    out = KOK / "data" / "ornek"
    out.mkdir(parents=True, exist_ok=True)
    (out / "evds_kesif.json").write_text(json.dumps(sonuc, ensure_ascii=False), encoding="utf-8")
    print("yazıldı", out / "evds_kesif.json", (out / "evds_kesif.json").stat().st_size, "bayt")


if __name__ == "__main__":
    main()
