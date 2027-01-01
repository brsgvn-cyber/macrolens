#!/usr/bin/env python3
"""Türkiye Detay makro yapı grafikleri verisi (2026-12-14): Barro sefalet endeksi + REDK, ikiz açık, işsizlik-istihdam yörüngesi, sanayi üretimi;
bütçe dengesi ve işsizlik (aylık, 2027-01-01); konut kredisi ve bireysel kredi kartı bakiyesi (haftalık, 2026-12-25); 12 ay önce beklenen ve gerçekleşen (beklenti_gercek.py, 2026-12-27);
tahvillerin dediği enflasyon ve anket (tahvil_anket.py, günlük, 2026-12-27).

Veri doğrudan EVDS'den çekilir (2026-12-23); build_site_data.py her sabah çağırır. Çıktı: data/makro_seriler.json.
Çekim eksikse ya da yeni sonuç öncekinden eski bir döneme aitse önceki dosya korunur.
Kullanım: python3 scripts/makro_seriler.py
"""
import csv
import json
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "data" / "makro_seriler.json"
KONUT_KART_ARSIV = KOK / "data" / "gecmis" / "konut_kart_arsiv.csv"
KONUT, KART = "TP.HPBITABLO6.3", "TP.HPBITABLO6.16"   # konut kredisi, bireysel kredi kartları (TL + YP, bin TL)
BORC = {"toplam": "TP.HPBITABLO6.2", "konut": KONUT, "tasit": "TP.HPBITABLO6.7", "ihtiyac": "TP.HPBITABLO6.11", "kart": KART}   # tüketici kredileri ve kartlar
# Seri kodu -> başlangıç yılı
KODLAR = {
    "TP.GENENDEKS.T1": 2000, "TP.MEA.TOPLAM.TIG08": 2000, "TP.MEA.TOPLAM.TIG07": 2000, "TP.BISPOLFAIZ.TUR": 1999,
    "TP.GSYIH20.CY.B1GQ": 1998, "TP.GSYIH20.BY.B1GQ": 1998, "TP.RK.T1.Y": 1994, "TP.ODANA6.Q01": 1999,
    "TP.KB.GEL001": 2005, "TP.KB.GID001": 2005, "TP.KB.Y01": 1999, "TP.KB.Y11": 1999, "TP.KB.K01": 1999, "TP.KB.K10": 1999,
    "TP.TSANAYTKVM2021.BCD": 2005,
}


def cek():
    """({kod: {YYYY-AA-GG: değer}}, {ay: ortalama USD/TL}); bir seri bile alınamazsa hata verir."""
    import build_site_data as b
    g = {}
    for kod, yil in KODLAR.items():
        d = b.evds_cek([kod], date(yil, 1, 1))
        if not d or not d[kod]:
            raise RuntimeError(f"{kod} alınamadı")
        g[kod] = {t.isoformat(): v for t, v in d[kod]}
    d = b.evds_cek(["TP.DK.USD.A.YTL"], date(1999, 1, 1), frekans=5, toplama="avg")
    if not d:
        raise RuntimeError("aylık ortalama USD/TL alınamadı")
    return g, {t.isoformat(): v for t, v in d["TP.DK.USD.A.YTL"]}


def ym(y, m):
    return f"{y}-{m:02d}-01"


def yuvarla(x):
    if isinstance(x, float):
        return round(x, 2)
    if isinstance(x, dict):
        return {k: yuvarla(v) for k, v in x.items()}
    if isinstance(x, list):
        return [yuvarla(v) for v in x]
    return x


def hesapla(g, usd_ay):
    out={}
    # ---- Grafik 4: Barro
    cpi=g['TP.GENENDEKS.T1']; un=g['TP.MEA.TOPLAM.TIG08']; pol=g['TP.BISPOLFAIZ.TUR']; gdp=g['TP.GSYIH20.CY.B1GQ']; redk=g['TP.RK.T1.Y']
    rows=[]
    for y in range(2002,date.today().year+1):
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
    for y in range(2000,date.today().year+1):
      for h,m in ((1,6),(2,12)):
        rec={'d':f"{str(y)[2:]}-{h}"}
        for ad,n,nq in (('k12',12,4),('d6',6,2)):
          a=aylar(y,m,n); c=[ca_tl(*x) for x in a]; b=[butce_ay(*x) for x in a]; G=gdp_q(y,m,nq)
          if None in c or None in b or G is None: rec=None; break
          rec[ad]={'cari':sum(c)/G*100,'butce':sum(b)/G*100}
        if rec: ik.append(rec)
    out['ikiz']=ik
    # ---- Bütçe dengesi (son 12 ay / aynı 12 ayın GSYH'si) ve işsizlik. GSYH çeyreği aylara eşit bölünür: çeyrek sonunda son 4 çeyreğin toplamına eşittir.
    # Merkezi yönetim tanımıyla ilk 12 ay Aralık 2006'da dolar. GSYH'si açıklanmayan ayda bütçe oranı boş kalır, tahmin edilmez.
    gel,gid,un=g['TP.KB.GEL001'],g['TP.KB.GID001'],g['TP.MEA.TOPLAM.TIG08']
    bi=[]
    for t in sorted(un):
      if t<'2006-12': continue
      a=aylar(int(t[:4]),int(t[5:7]),12); G=[gdpn.get(ym(y,(m-1)//3*3+1)) for y,m in a]
      tam=None not in G and all(ym(*x) in gel and ym(*x) in gid for x in a)
      bi.append({'t':t[:7],'b':sum(gel[ym(*x)]-gid[ym(*x)] for x in a)/(sum(G)/3)*100 if tam else None,'u':un[t]})
    out['butce_issizlik']=bi
    # ---- Grafik 6
    iss=g['TP.MEA.TOPLAM.TIG08']; ist=g['TP.MEA.TOPLAM.TIG07']
    yr=[{'t':t[:7],'x':ist[t],'y':iss[t]} for t in sorted(iss) if t>='2020-01' and t in ist]
    out['yorunge']=yr
    # ---- Grafik 2 sanayi
    s=g['TP.TSANAYTKVM2021.BCD']; yil=defaultdict(list)
    for t,v in s.items(): yil[int(t[:4])].append(v)
    san={y:sum(v)/len(v) for y,v in yil.items() if y>=2011}
    out['sanayi']={y:{'ort':v,'ay':len(yil[y])} for y,v in san.items()}
    out['uretim'] = date.today().isoformat()
    return yuvarla(out)


def konut_kart_birlestir(arsiv, konut, kart):
    """Arşiv [(tarih, konut, kart)] (milyar TL) + güncel EVDS serileri {tarih: bin TL} -> sütunlar (milyar TL). Çakışmada güncel seri geçerlidir."""
    s = {t: (k, c) for t, k, c in arsiv}
    s.update({t: (konut[t] / 1e6, kart[t] / 1e6) for t in konut if t in kart})
    t = sorted(s)
    return {"t": t, "konut": [round(s[x][0], 1) for x in t], "kart": [round(s[x][1], 1) for x in t]}


def hanehalki_borcu(seriler):
    """{ad: {tarih: bin TL}} -> son hafta ve 52 hafta öncesi, milyar TL ({ad: [önceki, son]}); ortak gözlem yoksa None."""
    ortak = sorted(set.intersection(*(set(seriler[k]) for k in BORC)))
    son = ortak[-1] if ortak else None
    once = son and (date.fromisoformat(son) - timedelta(weeks=52)).isoformat()
    if once not in ortak:
        return None
    return {"t": [once, son], **{k: [round(seriler[k][t] / 1e6, 1) for t in (once, son)] for k in BORC}}


def konut_kart():
    """Konut kredisi ve bireysel kredi kartı bakiyesi, bankacılık sektörü, haftalık. Arşiv bölümü sabittir (data/gecmis/KAYNAK.md)."""
    import build_site_data as b
    with KONUT_KART_ARSIV.open(encoding="utf-8") as f:
        arsiv = [(r["tarih"], float(r["konut"]), float(r["kart"])) for r in csv.DictReader(f, delimiter=";")]
    d = b.evds_cek(list(BORC.values()), date(2024, 6, 28))
    if not d or not d[KONUT] or not d[KART]:
        raise RuntimeError("konut kredisi veya kredi kartı serisi alınamadı")
    s = {ad: {t.isoformat(): v for t, v in d[k]} for ad, k in BORC.items()}
    return {**konut_kart_birlestir(arsiv, s["konut"], s["kart"]), "borc": hanehalki_borcu(s)}


def beklenti_gercek():
    import beklenti_gercek as bg
    return bg.veri()


def tahvil_anket(onceki):
    import tahvil_anket as ta
    return ta.veri(onceki)


def likidite(tr):
    import likidite as lk
    return lk.veri(tr)


def yaz(out):
    CIKTI.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def guncelle(tr=None):
    """build_site_data.py'den çağrılır; hata olursa önceki dosya korunur. Kredi ve anket serileri diğerlerinden bağımsız güncellenir."""
    eski = json.loads(CIKTI.read_text(encoding="utf-8")) if CIKTI.exists() else None
    ek = {}
    for ad, cek_fn, son in (("konut_kart", konut_kart, lambda d: d["t"][-1]),
                            ("beklenti_gercek", beklenti_gercek, lambda d: [d["monthlyData"][-1]["month"], d["son_anket"]["month"]]),
                            ("tahvil_anket", lambda: tahvil_anket((eski or {}).get("tahvil_anket")), lambda d: d["gun"]),
                            ("likidite", lambda: likidite(tr), lambda d: [d["son"][k] for k in ("tufe", "fonlama", "net", "m")])):
        onceki = (eski or {}).get(ad)
        if onceki:
            ek[ad] = onceki
        try:
            yeni = json.loads(json.dumps(cek_fn()))
            if onceki and son(yeni) < son(onceki):
                raise RuntimeError("yeni veri öncekinden eski")
            ek[ad] = yeni
        except Exception as e:  # noqa: BLE001
            print(f"{ad} atlandı: {e}")
            if ad == "likidite" and onceki:   # sayfa, verinin yenilenemediğini söyler
                ek[ad] = {**onceki, "hata": str(e)[:160] or type(e).__name__}
    if eski and any(eski.get(k) != v for k, v in ek.items()):
        yaz({**eski, **ek})
    out = json.loads(json.dumps(hesapla(*cek())))
    out.update(ek)
    if eski:
        for ad, alan in (("barro", "c"), ("ikiz", "d"), ("yorunge", "t"), ("butce_issizlik", "t")):
            if not eski.get(ad):   # seri bu sürümde eklendi
                continue
            if not out.get(ad) or out[ad][-1][alan] < eski[ad][-1][alan]:
                raise RuntimeError(f"{ad}: yeni veri öncekinden eski")
    yaz(out)
    print("yazıldı data/makro_seriler.json", out["barro"][-1]["c"], out["ikiz"][-1]["d"], out["yorunge"][-1]["t"])


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    guncelle()
