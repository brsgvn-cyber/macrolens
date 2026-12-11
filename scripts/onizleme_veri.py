"""Önizleme verisi: data/ornek/evds_*.json dosyalarından ornek.html ve turkiye.html için
hesaplanmış seriler üretir (data/ornek/onizleme.json). Yalnız önizleme dalı içindir."""
import json, csv, datetime as dt
from pathlib import Path

K = Path(__file__).resolve().parent.parent
an = json.load(open(K / 'data/ornek/evds_anket.json', encoding='utf-8'))
ke = json.load(open(K / 'data/ornek/evds_kesif.json', encoding='utf-8'))

seri = {}
for g in an['gruplar']:
    for s in g['seriler']:
        seri[s['kod']] = [(t[:7], v) for t, v in s['veri'] if v is not None]
for gl in ke['konular'].values():
    for g in gl:
        for s in g['seriler']:
            if s['veri']:
                seri[s['kod']] = [(t[:10], v) for t, v in s['veri'] if v is not None]

# 1) Piyasa Katılımcıları Anketi: son 13 ay
SATIR = [
    ('Enflasyon (TÜFE, yıllık %)', [('TP.PKAUO.S01.D.U', 'Yıl sonu'), ('TP.PKAUO.S01.E.U', '12 ay sonrası'), ('TP.PKAUO.S01.I.U', 'Gelecek yıl sonu')], 'yuzde'),
    ('Politika faizi (%)', [('TP.PKAUO.S04.H.U', 'Yıl sonu'), ('TP.PKAUO.S04.D.U', '12 ay sonrası')], 'yuzde'),
    ('USD/TL', [('TP.PKAUO.S05.B.U', 'Yıl sonu'), ('TP.PKAUO.S05.C.U', '12 ay sonrası')], 'kur'),
    ('GSYH büyümesi (%)', [('TP.PKAUO.S07.A.U', 'Bu yıl'), ('TP.PKAUO.S07.B.U', 'Gelecek yıl')], 'yuzde'),
    ('Cari işlemler dengesi (milyar $)', [('TP.PKAUO.S06.A.U', 'Bu yıl'), ('TP.PKAUO.S06.B.U', 'Gelecek yıl')], 'milyar'),
]
aylar = sorted({t for k, _ in sum([s for _, s, _ in SATIR], []) for t, _ in seri[k]})[-13:]
anket = {'aylar': aylar, 'gruplar': []}
for ad, kodlar, birim in SATIR:
    sat = []
    for kod, et in kodlar:
        d = dict(seri[kod])
        deg = [d.get(a) for a in aylar]
        if birim == 'milyar':
            deg = [round(v / 1000, 2) if v is not None else None for v in deg]
        sat.append({'kod': kod, 'etiket': et, 'deger': deg})
    anket['gruplar'].append({'ad': ad, 'birim': birim, 'satirlar': sat})

# 2) Yabancı yerleşikler: hisse ve DİBS haftalık net değişim (milyon $), yılbaşından kümülatif
m7, m8 = dict(seri['TP.MKNETHAR.M7']), dict(seri['TP.MKNETHAR.M8'])
haftalar = sorted(set(m7) | set(m8))
def kum(bas):
    hs = [h for h in haftalar if h >= bas]
    a = b = 0.0; out = []
    for h in hs:
        a += m7.get(h, 0); b += m8.get(h, 0)
        out.append({'t': h, 'hisse': round(a, 1), 'dibs': round(b, 1), 'hisse_h': m7.get(h), 'dibs_h': m8.get(h)})
    return out
yabanci = {'yilbasi': kum('2026-01-01'), 'tum': kum(haftalar[0]), 'ilk': haftalar[0], 'son': haftalar[-1]}

# 3) M2 ve politika faizi: çeyrek sonları, reel M2 (son M2 ayı fiyatlarıyla)
fg = dict((t[:7], v) for t, v in ke['tufe_endeks']['TP.FG.J0'])
yeni = dict((t[:7], v) for t, v in ke['tufe_endeks']['TP.TUKFIY2025.GENEL'])
oran = yeni['2025-12'] / fg['2025-12']
tufe = {t: v * oran for t, v in fg.items()}
tufe.update(yeni)
m2 = dict((t[:7], v) for t, v in seri['TP.PBD.H09'])
pf = []
with open(K / 'data/gecmis/tcmb_politika_faizi.csv', encoding='utf-8') as f:
    for r in csv.reader(f, delimiter=';'):
        try: pf.append((r[0], float(r[1])))
        except (ValueError, IndexError): pass
pf.sort()
def faiz(gun):
    v = None
    for t, x in pf:
        if t <= gun: v = x
    return v
son_ay = max(m2)
ceyrek = [a for a in sorted(m2) if a[5:7] in ('03', '06', '09', '12') and a >= '2020-12']
if son_ay not in ceyrek: ceyrek.append(son_ay)
m2s = []
for a in ceyrek:
    y, m = int(a[:4]), int(a[5:7])
    sg = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1)).isoformat()
    onceki = f'{y-1}-{a[5:7]}'
    nom = m2[a] / 1e9  # bin TL -> trilyon TL
    reel = m2[a] * tufe[son_ay] / tufe[a] / 1e9
    m2s.append({'t': a, 'nominal': round(nom, 3), 'reel': round(reel, 3), 'faiz': faiz(sg),
                'nominal_yillik': round((m2[a] / m2[onceki] - 1) * 100, 1) if onceki in m2 else None,
                'reel_yillik': round(((m2[a] / tufe[a]) / (m2[onceki] / tufe[onceki]) - 1) * 100, 1) if onceki in m2 else None,
                'ceyrek': a != son_ay or a[5:7] in ('03', '06', '09', '12')})
cikti = {'uretim': dt.date.today().isoformat(), 'anket': anket, 'yabanci': yabanci,
         'm2': {'seri': m2s, 'fiyat_ayi': son_ay, 'tufe_zincir': 'TP.FG.J0 (2003=100, 2025-12e kadar) x TP.TUKFIY2025.GENEL (2025=100) oranıyla zincirlendi'}}
json.dump(cikti, open(K / 'data/ornek/onizleme.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(aylar[0], aylar[-1], len(yabanci['yilbasi']), yabanci['yilbasi'][-1], len(m2s))
for p in m2s: print(p)
