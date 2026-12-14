#!/usr/bin/env python3
"""Türkiye Detay makro yapı grafikleri verisi (2026-12-14): Barro sefalet endeksi + REDK, ikiz açık, işsizlik-istihdam yörüngesi, sanayi üretimi.

Girdi: data/ornek/alti_grafik_ham.json (scripts/alti_grafik_veri.py, EVDS). Çıktı: data/makro_seriler.json.
Kullanım: python3 scripts/makro_seriler.py
"""
import json
from datetime import date
from pathlib import Path
KOK = Path(__file__).resolve().parent.parent
from collections import defaultdict
d=json.load(open(KOK/'data'/'ornek'/'alti_grafik_ham.json', encoding='utf-8'))
g={s['kod']:dict((t,v) for t,v in s['veri']) for ss in d['gruplar'].values() for s in ss}
usd_ay=dict(d['seriler']['TP.DK.USD.A.YTL_aylik_ort'])
def ym(y,m): return f"{y}-{m:02d}-01"
out={}
# ---- Grafik 4: Barro
cpi=g['TP.GENENDEKS.T1']; un=g['TP.MEA.TOPLAM.TIG08']; pol=g['TP.BISPOLFAIZ.TUR']; gdp=g['TP.GSYIH20.CY.B1GQ']; redk=g['TP.RK.T1.Y']
rows=[]
for y in range(2002,2027):
  for q in range(1,5):
    m=3*q; t=ym(y,m)
    inf = (cpi[t]/cpi[ym(y-1,m)]-1)*100 if t in cpi and ym(y-1,m) in cpi else None
    us=[un.get(ym(y,mm)) for mm in (m-2,m-1,m)]
    u= sum(us)/3 if all(x is not None for x in us) else None
    r=pol.get(t)
    gq=ym(y,m-2); gp=ym(y-1,m-2)
    gr=(gdp[gq]/gdp[gp]-1)*100 if gq in gdp and gp in gdp else None
    bmi = inf+u+r-gr if None not in (inf,u,r,gr) else None
    rows.append(dict(c=f"{y}-Ç{q}",enf=inf,iss=u,faiz=r,buy=gr,bmi=bmi,redk=redk.get(t)))
rows=[r for r in rows if r['bmi'] is not None]
out['barro']=rows
# ---- Grafik 5: ikiz açık
ca=g['TP.ODANA6.Q01']; gdpn=g['TP.GSYIH20.BY.B1GQ']
def ca_tl(y,m):  # thousand TL
  t=ym(y,m); return ca[t]*usd_ay[t]*1000 if t in ca and t in usd_ay else None
def butce_ay(y,m):
  t=ym(y,m)
  if y>=2006: return g['TP.KB.GEL001'][t]-g['TP.KB.GID001'][t] if t in g['TP.KB.GEL001'] else None
  if y>=2004: cum=lambda mm: g['TP.KB.Y01'][ym(y,mm)]-g['TP.KB.Y11'][ym(y,mm)]
  else: cum=lambda mm: g['TP.KB.K01'][ym(y,mm)]-g['TP.KB.K10'][ym(y,mm)]
  try: return cum(m)-(cum(m-1) if m>1 else 0)
  except KeyError: return None
def aylar(y,m,n):
  r=[]
  for i in range(n): 
    mm=m-i; yy=y
    while mm<=0: mm+=12; yy-=1
    r.append((yy,mm))
  return r
def gdp_q(y,m,nq):
  r=[]
  for i in range(nq):
    q=(m-1)//3+1-i; yy=y
    while q<=0: q+=4; yy-=1
    r.append(gdpn.get(ym(yy,3*q-2)))
  return None if None in r else sum(r)
ik=[]
for y in range(2000,2027):
  for h,m in ((1,6),(2,12)):
    rec={'d':f"{str(y)[2:]}-{h}"}
    for ad,n,nq in (('k12',12,4),('d6',6,2)):
      a=aylar(y,m,n); c=[ca_tl(*x) for x in a]; b=[butce_ay(*x) for x in a]; G=gdp_q(y,m,nq)
      if None in c or None in b or G is None: rec=None; break
      rec[ad]={'cari':sum(c)/G*100,'butce':sum(b)/G*100}
    if rec: ik.append(rec)
out['ikiz']=ik
# ---- Grafik 6
iss=g['TP.MEA.TOPLAM.TIG08']; ist=g['TP.MEA.TOPLAM.TIG07']
yr=[{'t':t[:7],'x':ist[t],'y':iss[t]} for t in sorted(iss) if t>='2020-01' and t in ist]
out['yorunge']=yr
# ---- Grafik 2 sanayi
s=g['TP.TSANAYTKVM2021.BCD']; yil=defaultdict(list)
for t,v in s.items(): yil[int(t[:4])].append(v)
san={y:sum(v)/len(v) for y,v in yil.items() if y>=2011}
out['sanayi']={y:{'ort':v,'ay':len(yil[y])} for y,v in san.items()}
def yuvarla(x):
  if isinstance(x, float): return round(x, 2)
  if isinstance(x, dict): return {k: yuvarla(v) for k, v in x.items()}
  if isinstance(x, list): return [yuvarla(v) for v in x]
  return x
out['uretim'] = date.today().isoformat()
(KOK/'data'/'makro_seriler.json').write_text(json.dumps(yuvarla(out), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('yazıldı data/makro_seriler.json', out['barro'][-1]['c'], out['ikiz'][-1]['d'], out['yorunge'][-1]['t'])
