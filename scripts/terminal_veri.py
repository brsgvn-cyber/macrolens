"""Terminal Görünümü (kökteki index.html, Normal ve Terminal görünümü) için ek EVDS verileri (2026-12-15, Baris isteği).
Saf hesaplama: girdiler {kod: [(tarih_iso, değer)]}. EVDS çekimi build_site_data.py terminal_verisi() içindedir.

- mevduat_egrisi: TL ve USD mevduat faizleri vade dilimlerine göre (akım, haftalık, TP.TRY.MT01-05, TP.USD.MT01-05)
  ve TL/USD mevduat faizi farkı (mevduata dayalı zımni getiri farkı). EVDS'de USD/TL swap zımni faiz serisi yoktur.
- tlref: BIST TLREF gecelik referans faiz (TP.BISTTLREF.ORAN).
- enf_surpriz: aylık TÜFE değişimi ile Piyasa Katılımcıları Anketi'nin cari ay aylık TÜFE beklentisi
  (TP.PKAUO.S01.A.U) arasındaki fark ve bu farkın son 36 aylık pencerede standartlaştırılmış hali (z-skor).
"""
import math

VADELER = [('1 aya kadar', 'MT01'), ('3 aya kadar', 'MT02'), ('6 aya kadar', 'MT03'), ('1 yıla kadar', 'MT04'), ('1 yıl ve üzeri', 'MT05')]
MEVDUAT_KODLAR = [f'TP.TRY.{k}' for _, k in VADELER] + [f'TP.USD.{k}' for _, k in VADELER]
TLREF_KOD = 'TP.BISTTLREF.ORAN'
BEKLENTI_KOD = 'TP.PKAUO.S01.A.U'
PENCERE = 36


def mevduat_egrisi(S):
    """Son haftanın ve 4 hafta önceki haftanın vade eğrisi. Eksik vade null kalır."""
    tl = {k: dict((t[:10], v) for t, v in S.get(f'TP.TRY.{k}', [])) for _, k in VADELER}
    usd = {k: dict((t[:10], v) for t, v in S.get(f'TP.USD.{k}', [])) for _, k in VADELER}
    gunler = sorted(set().union(*[set(d) for d in tl.values()]))
    if not gunler:
        return None
    son = gunler[-1]
    once = gunler[-5] if len(gunler) >= 5 else None
    al = lambda d, g: [round(d[k][g], 2) if g in d[k] else None for _, k in VADELER] if g else None
    tl_son, usd_son = al(tl, son), al(usd, son)
    fark = [round(a - b, 2) if a is not None and b is not None else None for a, b in zip(tl_son, usd_son)]
    return {'tarih': son, 'tarih_once': once, 'vadeler': [v for v, _ in VADELER], 'tl': tl_son, 'usd': usd_son,
            'tl_once': al(tl, once), 'fark': fark,
            'kaynak': 'TCMB EVDS, mevduat faiz oranları (akım, haftalık): TP.TRY.MT01-05, TP.USD.MT01-05'}


def tlref(S):
    s = [(t[:10], v) for t, v in S.get(TLREF_KOD, []) if v is not None]
    if not s:
        return None
    return {'deger': round(s[-1][1], 2), 'tarih': s[-1][0], 'onceki': round(s[-2][1], 2) if len(s) > 1 else None,
            'kaynak': 'TCMB EVDS (TP.BISTTLREF.ORAN, Borsa İstanbul)'}


def enf_surpriz(tufe_endeks, beklenti):
    """tufe_endeks: {YYYY-MM: endeks}; beklenti: [(tarih_iso, %)] cari ay aylık TÜFE beklentisi (anket ayı = TÜFE ayı)."""
    aylar = sorted(tufe_endeks)
    degisim = {a: (tufe_endeks[a] / tufe_endeks[b] - 1) * 100 for b, a in zip(aylar, aylar[1:]) if tufe_endeks[b]}
    bek = {t[:7]: v for t, v in beklenti if v is not None}
    ortak = [a for a in sorted(degisim) if a in bek]
    fark = [(a, degisim[a] - bek[a]) for a in ortak]
    seri = []
    for i, (a, f) in enumerate(fark):
        if i + 1 < PENCERE:
            continue
        pen = [x for _, x in fark[i + 1 - PENCERE:i + 1]]
        ort = sum(pen) / len(pen)
        ss = math.sqrt(sum((x - ort) ** 2 for x in pen) / (len(pen) - 1))
        seri.append({'t': a, 'gercek': round(degisim[a], 2), 'beklenti': round(bek[a], 2), 'fark': round(f, 2),
                     'z': round((f - ort) / ss, 2) if ss else None})
    if not seri:
        return None
    return {'seri': seri[-36:], 'pencere_ay': PENCERE,
            'yontem': 'Fark = aylık TÜFE değişimi - anketin cari ay aylık TÜFE beklentisi; z = (fark - 36 aylık ortalama) / 36 aylık standart sapma',
            'kaynak': 'TÜİK TÜFE (TCMB EVDS TP.FG.J0, TP.TUKFIY2025.GENEL), TCMB Piyasa Katılımcıları Anketi (TP.PKAUO.S01.A.U); MacroLenz hesabı'}
