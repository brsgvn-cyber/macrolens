// api/kart.js
// Başka sitelere gömülen kartların verisi (/widget). Yalnız yeniden yayımlanmasına izin verilen kaynaklar döner:
// TCMB verisi (kaynak gösterilerek yayımlanabilir) ve merkez bankası toplantı tarihleri. Listede olmayan kart 404 alır.
// Yahoo Finance, worldgovernmentbonds.com, doviz.com, Shanghai Shipping Exchange ve TÜİK verisi buraya EKLENMEZ.
import { readFileSync } from 'fs';
import { join } from 'path';

const KARTLAR = {
  'net-rezerv': ({ turkiye: t }) => ({ turkiye: { net_rezerv: t.net_rezerv,
    tcmb_bilanco: { net_rezerv_degisim: t.tcmb_bilanco?.net_rezerv_degisim },
    rezerv_haftalik: { toplam: (t.rezerv_haftalik?.toplam || []).slice(-53) } } }),
  faiz: ({ turkiye: t }) => ({ turkiye: { politika_faizi: t.politika_faizi, tufe_beklenti_12ay: t.tufe_beklenti_12ay,
    aofm: { seri: (t.aofm?.seri || []).slice(-1) } } }),
  takvim: ({ merkez_bankalari: m }) => ({ merkez_bankalari: Object.fromEntries(Object.entries(m || {}).map(([ad, x]) =>
    [ad, { karar_tarihi: x.karar_tarihi, sonraki_toplanti: x.sonraki_toplanti, toplantilar: x.toplantilar }])) }),
};

export default function handler(req, res) {
  const id = String(req.query.kart || '');
  if (!Object.hasOwn(KARTLAR, id)) return res.status(404).json({ hata: 'Bu kart gömülemez.' });
  try {
    const site = JSON.parse(readFileSync(join(process.cwd(), 'data', 'site.json'), 'utf8'));
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json({ site: KARTLAR[id](site) });
  } catch (e) {
    return res.status(503).json({ hata: 'Veri şu anda alınamadı.' });
  }
}
