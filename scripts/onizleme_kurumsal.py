"""Kurumsal bankacılık önizleme verisi: data/ornek/evds_kurumsal.json + data/site.json -> data/ornek/kurumsal.json"""
import json
from collections import defaultdict
from pathlib import Path

K = Path(__file__).resolve().parent.parent
d = json.load(open(K / 'data/ornek/evds_kurumsal.json', encoding='utf-8'))
S = {x['kod']: dict((t[:10], v) for t, v in x['veri'] if v is not None) for g in d['gruplar'] for x in g['seriler']}
kur = {p['t']: p['v'] for p in json.load(open(K / 'data/site.json', encoding='utf-8'))['turkiye']['redk']['usdtl_aylik_ort']['seri']}

# 1) Takipteki kredi oranı, haftalık (takipteki / (canlı + takipteki))
npl = []
for t in sorted(S['TP.HPBITABLO6.55']):
    tk, tc = S['TP.HPBITABLO6.55'].get(t), S['TP.HPBITABLO6.19'].get(t)
    bk, bc = S['TP.HPBITABLO6.50'].get(t), S['TP.HPBITABLO6.2'].get(t)
    if None in (tk, tc, bk, bc):
        continue
    npl.append({'t': t, 'ticari': round(tk / (tk + tc) * 100, 3), 'bireysel': round(bk / (bk + bc) * 100, 3),
                'ticari_takip_mlr': round(tk / 1e6, 1)})

# 2) Finansal kesim dışı firmaların döviz pozisyonu, aylık, milyar $
fd = []
for t in sorted(S['TP.FDVY37']):
    fd.append({'t': t[:7], 'net': round(S['TP.FDVY37'][t] / 1000, 2), 'kisa': round(S['TP.FDVY40'][t] / 1000, 2),
               'varlik': round(S['TP.FDVY01'][t] / 1000, 2), 'yukumluluk': round(S['TP.FDVY12'][t] / 1000, 2),
               'turev_net': round((S['TP.FDVY47'][t] - S['TP.FDVY50'][t]) / 1000, 2)})

# 3) Gerçekleşen borçlanma maliyeti: 12 ay önce alınan 1 yıllık ticari kredi (basit faiz, aylık ortalamalar)
def aylik(seri):
    a = defaultdict(list)
    for t, v in seri.items():
        a[t[:7]].append(v)
    return {k: sum(v) / len(v) for k, v in a.items()}
tl, usd = aylik(S['TP.KTF18']), aylik(S['TP.KTF17.USD'])
def sonraki(ay, n):
    y, m = int(ay[:4]), int(ay[5:7]) + n
    y += (m - 1) // 12; m = (m - 1) % 12 + 1
    return f'{y}-{m:02d}'
maliyet = []
for ay in sorted(tl):
    a12 = sonraki(ay, 12)
    if ay in usd and ay in kur and a12 in kur:
        kd = (kur[a12] / kur[ay] - 1) * 100
        dv = ((1 + usd[ay] / 100) * (kur[a12] / kur[ay]) - 1) * 100
        maliyet.append({'t': ay, 'tl': round(tl[ay], 2), 'usd_faiz': round(usd[ay], 2), 'kur_degisim': round(kd, 2), 'doviz_tl': round(dv, 2),
                        'fark': round(tl[ay] - dv, 2)})

# 4) Firmaların TL ve döviz mevduatı, haftalık, milyar $ (TL tarafı ilgili ayın ortalama kuruyla çevrildi)
mev = []
for t in sorted(S['TP.HPBITABLO3.6']):
    k = kur.get(t[:7]); yp = S['TP.HPBITABLO4.8'].get(t)
    if k is None or yp is None:
        continue
    tl_usd = S['TP.HPBITABLO3.6'][t] / 1e3 / k / 1e3  # bin TL -> milyon TL -> milyon $ -> milyar $
    mev.append({'t': t, 'tl_mlr_usd': round(tl_usd, 2), 'yp_mlr_usd': round(yp / 1e3, 2), 'yp_pay': round(yp / 1e3 / (yp / 1e3 + tl_usd) * 100, 2)})

out = {'npl': npl, 'doviz_poz': fd, 'maliyet': maliyet, 'mevduat': mev}
json.dump(out, open(K / 'data/ornek/kurumsal.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(npl[0], npl[-1]); print(fd[0], fd[-1]); print(len(maliyet), maliyet[0], maliyet[-1]); print(mev[0], mev[-1])
mn = min(maliyet, key=lambda p: p['fark']); mx = max(maliyet, key=lambda p: p['fark']); print('min', mn, 'max', mx)
print('doviz daha pahali ay sayısı', sum(1 for p in maliyet if p['fark'] < 0), 'toplam', len(maliyet))
for p in maliyet[-14:]: print(p)
