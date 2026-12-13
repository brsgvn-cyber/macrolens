"""Ek sayfa ve grafik verileri (2026-12-11, Baris onayı): Piyasa Katılımcıları Anketi, yabancıların hisse ve DİBS
hareketi, M2 ve politika faizi, Kurumsal Bankacılık Radarı. Saf hesaplama: girdiler {kod: [(tarih_iso, değer)]}.
EVDS çekimi build_site_data.py içindedir."""
import datetime as dt
from collections import defaultdict

ANKET_SATIR = [
    ('Enflasyon (TÜFE, yıllık %)', [('TP.PKAUO.S01.D.U', 'Yıl sonu'), ('TP.PKAUO.S01.E.U', '12 ay sonrası'), ('TP.PKAUO.S01.I.U', 'Gelecek yıl sonu')], 'yuzde'),
    ('Politika faizi (%)', [('TP.PKAUO.S04.H.U', 'Yıl sonu'), ('TP.PKAUO.S04.D.U', '12 ay sonrası')], 'yuzde'),
    ('USD/TL', [('TP.PKAUO.S05.B.U', 'Yıl sonu'), ('TP.PKAUO.S05.C.U', '12 ay sonrası')], 'kur'),
    ('GSYH büyümesi (%)', [('TP.PKAUO.S07.A.U', 'Bu yıl'), ('TP.PKAUO.S07.B.U', 'Gelecek yıl')], 'yuzde'),
    ('Cari işlemler dengesi (milyar $)', [('TP.PKAUO.S06.A.U', 'Bu yıl'), ('TP.PKAUO.S06.B.U', 'Gelecek yıl')], 'milyar'),
]
ANKET_KODLAR = [k for _, s, _ in ANKET_SATIR for k, _ in s]
M2_KODLAR = ['TP.PBD.H09']
TUFE_ESKI, TUFE_YENI = 'TP.FG.J0', 'TP.TUKFIY2025.GENEL'
NPL_KODLAR = ['TP.HPBITABLO6.55', 'TP.HPBITABLO6.19', 'TP.HPBITABLO6.50', 'TP.HPBITABLO6.2']
FDVY_KODLAR = ['TP.FDVY01', 'TP.FDVY12', 'TP.FDVY37', 'TP.FDVY40', 'TP.FDVY47', 'TP.FDVY50']
MEVDUAT_KODLAR = ['TP.HPBITABLO3.6', 'TP.HPBITABLO4.8']


def _d(seri):
    return {t[:10]: v for t, v in seri if v is not None}


def _ay(seri):
    return {t[:7]: v for t, v in seri if v is not None}


def anket(S):
    aylar = sorted({t[:7] for k in ANKET_KODLAR for t, _ in S.get(k, [])})[-13:]
    if not aylar:
        return None
    g = []
    for ad, kodlar, birim in ANKET_SATIR:
        sat = []
        for kod, et in kodlar:
            d = _ay(S.get(kod, []))
            deg = [d.get(a) for a in aylar]
            if birim == 'milyar':
                deg = [round(v / 1000, 2) if v is not None else None for v in deg]
            sat.append({'kod': kod, 'etiket': et, 'deger': deg})
        g.append({'ad': ad, 'birim': birim, 'satirlar': sat})
    return {'aylar': aylar, 'gruplar': g, 'kaynak': 'TCMB Piyasa Katılımcıları Anketi (EVDS, bie_pkauo)'}


def yabanci(m7, m8):
    a, b = _d(m7), _d(m8)
    hs = sorted(set(a) | set(b))
    if not hs:
        return None
    return {'seri': [{'t': h, 'hisse': a.get(h), 'dibs': b.get(h)} for h in hs],
            'kaynak': 'TCMB EVDS (TP.MKNETHAR.M7, TP.MKNETHAR.M8), milyon $'}


def tufe_zincir(eski, yeni):
    e, y = _ay(eski), _ay(yeni)
    ortak = sorted(set(e) & set(y))
    if not ortak:
        return None
    o = y[ortak[-1]] / e[ortak[-1]]
    t = {k: v * o for k, v in e.items()}
    t.update(y)
    return t


def m2_faiz(m2_seri, tufe, pol):
    """pol: [(yürürlük_tarihi_iso, oran)] artan sırada"""
    m2 = _ay(m2_seri)
    if not m2 or not tufe:
        return None
    def faiz(gun):
        v = None
        for t, x in pol:
            if t <= gun:
                v = x
        return v
    son_ay = max(m for m in m2 if m in tufe)
    bas = f'{int(son_ay[:4]) - 6}-12'
    aylar = [a for a in sorted(m2) if a[5:7] in ('03', '06', '09', '12') and a >= bas and a in tufe]
    if son_ay not in aylar:
        aylar.append(son_ay)
    out = []
    for a in aylar:
        y, m = int(a[:4]), int(a[5:7])
        sg = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1)).isoformat()
        on = f'{y - 1}-{a[5:7]}'
        out.append({'t': a, 'nominal': round(m2[a] / 1e9, 3), 'reel': round(m2[a] * tufe[son_ay] / tufe[a] / 1e9, 3), 'faiz': faiz(sg),
                    'nominal_yillik': round((m2[a] / m2[on] - 1) * 100, 1) if on in m2 else None,
                    'reel_yillik': round(((m2[a] / tufe[a]) / (m2[on] / tufe[on]) - 1) * 100, 1) if on in m2 and on in tufe else None})
    return {'seri': out, 'fiyat_ayi': son_ay,
            'kaynak': 'TCMB EVDS (TP.PBD.H09; TÜFE TP.FG.J0 ve TP.TUKFIY2025.GENEL zincirlenerek); politika faizi TCMB bir hafta repo'}


def npl(S):
    a, b, c, d = (_d(S.get(k, [])) for k in NPL_KODLAR)
    out = []
    for t in sorted(a):
        if t in b and t in c and t in d:
            out.append({'t': t, 'ticari': round(a[t] / (a[t] + b[t]) * 100, 3), 'bireysel': round(c[t] / (c[t] + d[t]) * 100, 3),
                        'ticari_takip_mlr': round(a[t] / 1e6, 1)})
    return out or None


def doviz_poz(S):
    F = {k: _ay(S.get(k, [])) for k in FDVY_KODLAR}
    out = []
    for t in sorted(F['TP.FDVY37']):
        if all(t in F[k] for k in FDVY_KODLAR):
            out.append({'t': t, 'net': round(F['TP.FDVY37'][t] / 1000, 2), 'kisa': round(F['TP.FDVY40'][t] / 1000, 2),
                        'varlik': round(F['TP.FDVY01'][t] / 1000, 2), 'yukumluluk': round(F['TP.FDVY12'][t] / 1000, 2),
                        'turev_net': round((F['TP.FDVY47'][t] - F['TP.FDVY50'][t]) / 1000, 2)})
    return out or None


def _aylik_ort(seri):
    a = defaultdict(list)
    for t, v in seri:
        if v is not None:
            a[t[:7]].append(v)
    return {k: sum(v) / len(v) for k, v in a.items()}


def maliyet(tl_seri, usd_seri, kur):
    tl, usd = _aylik_ort(tl_seri), _aylik_ort(usd_seri)
    def ileri(ay, n):
        y, m = int(ay[:4]), int(ay[5:7]) + n
        y += (m - 1) // 12
        return f'{y}-{(m - 1) % 12 + 1:02d}'
    out = []
    for a in sorted(tl):
        a12 = ileri(a, 12)
        if a in usd and a in kur and a12 in kur:
            dv = ((1 + usd[a] / 100) * (kur[a12] / kur[a]) - 1) * 100
            out.append({'t': a, 'tl': round(tl[a], 2), 'usd_faiz': round(usd[a], 2), 'kur_degisim': round((kur[a12] / kur[a] - 1) * 100, 2),
                        'doviz_tl': round(dv, 2), 'fark': round(tl[a] - dv, 2)})
    return out or None


def mevduat(S, kur):
    tl, yp = _d(S.get('TP.HPBITABLO3.6', [])), _d(S.get('TP.HPBITABLO4.8', []))
    out = []
    for t in sorted(tl):
        k = kur.get(t[:7])
        if k and t in yp:
            tl_usd = tl[t] / 1e3 / k / 1e3
            out.append({'t': t, 'tl_mlr_usd': round(tl_usd, 2), 'yp_mlr_usd': round(yp[t] / 1e3, 2),
                        'yp_pay': round(yp[t] / 1e3 / (yp[t] / 1e3 + tl_usd) * 100, 2)})
    return out or None


# Faiz yükü (2026-12-13, Baris isteği): merkezi yönetim bütçe faiz giderinin GSYH'ye ve vergi gelirlerine oranı
BUTCE_KODLAR = ['TP.KB.GID001', 'TP.KB.GID002', 'TP.KB.GEL003']  # toplam gider, faiz hariç gider, vergi gelirleri (bin TL, aylık)
GSYH_KOD = 'TP.GSYIH20.BY.B1GQ'  # GSYH, harcama yöntemiyle, cari fiyatlarla (üç aylık)


def faiz_yuku(S, gsyh_seri):
    """S: {kod: [(iso, değer)]} aylık bütçe; gsyh_seri: [(iso, değer)] üç aylık (çeyreğin ilk ayı).
    Faiz gideri = toplam bütçe gideri eksi faiz hariç gider. Oranlar yüzde. Yetersiz veride None."""
    top, fh, vg = (_ay(S.get(k, [])) for k in BUTCE_KODLAR)
    faiz = {t: top[t] - fh[t] for t in top if t in fh}
    vergi = {t: v for t, v in vg.items()}
    gs = {t[:7]: v for t, v in gsyh_seri}
    if not faiz or not vergi:
        return None
    # Her ayın GSYH'si: ait olduğu çeyreğin üçte biri (oranlar 12 aylık toplamlarla hesaplanır)
    gs_ay = {}
    for t, v in gs.items():
        y, a = int(t[:4]), int(t[5:7])
        for i in range(3):
            gs_ay[f"{y}-{a + i:02d}"] = v / 3
    aylar = sorted(set(faiz) & set(vergi))
    yillik = []
    for y in sorted({t[:4] for t in aylar}):
        ay12 = [f"{y}-{m:02d}" for m in range(1, 13)]
        if all(t in faiz and t in vergi for t in ay12):
            f, v = sum(faiz[t] for t in ay12), sum(vergi[t] for t in ay12)
            g = sum(gs_ay[t] for t in ay12) if all(t in gs_ay for t in ay12) else None
            yillik.append({'yil': int(y), 'faiz_gsyh': round(f / g * 100, 2) if g else None, 'faiz_vergi': round(f / v * 100, 1),
                           'faiz_mlr': round(f / 1e6, 1)})
    # Son 12 ay: bütçe ve GSYH'nin birlikte bulunduğu en yeni ay
    ortak = [t for t in aylar if t in gs_ay]
    son12 = None
    if len(ortak) >= 12:
        bit = ortak[-1]
        y, a = int(bit[:4]), int(bit[5:7])
        pencere = [f"{y - (1 if a - i <= 0 else 0)}-{(a - i - 1) % 12 + 1:02d}" for i in range(12)]
        if all(t in faiz and t in vergi and t in gs_ay for t in pencere):
            f, v, g = (sum(d[t] for t in pencere) for d in (faiz, vergi, gs_ay))
            son12 = {'bitis': bit, 'faiz_gsyh': round(f / g * 100, 2), 'faiz_vergi': round(f / v * 100, 1)}
    # Yılbaşından bu yana: bu yıl ve geçen yılın aynı ayları
    son = aylar[-1]
    y, a = int(son[:4]), int(son[5:7])
    bu = [f"{y}-{m:02d}" for m in range(1, a + 1)]
    once = [f"{y - 1}-{m:02d}" for m in range(1, a + 1)]
    ytd = None
    if all(t in faiz and t in vergi for t in bu + once):
        fb, vb, fo, vo = sum(faiz[t] for t in bu), sum(vergi[t] for t in bu), sum(faiz[t] for t in once), sum(vergi[t] for t in once)
        ytd = {'yil': y, 'son_ay': a, 'faiz_vergi': round(fb / vb * 100, 1), 'onceki_faiz_vergi': round(fo / vo * 100, 1),
               'faiz_mlr': round(fb / 1e6, 1), 'onceki_faiz_mlr': round(fo / 1e6, 1), 'faiz_artis': round((fb / fo - 1) * 100, 1)}
    return {'yillik': yillik, 'son12': son12, 'ytd': ytd, 'son_butce_ayi': son, 'son_gsyh_ceyrek': max(gs) if gs else None,
            'kaynak': 'TCMB EVDS: Merkezi Yönetim Bütçe Gerçekleşmeleri (Hazine ve Maliye Bakanlığı; TP.KB.GID001, TP.KB.GID002, TP.KB.GEL003), '
                      'GSYH cari fiyatlarla (TÜİK; TP.GSYIH20.BY.B1GQ)'}
