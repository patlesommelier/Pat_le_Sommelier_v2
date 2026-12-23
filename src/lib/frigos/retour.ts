// Bouteilles rendues à LVQNEP et tags NFC réinitialisés (app iPhone).
// - Rendre : LVQNEP reprend une bouteille d'un frigo. Elle quitte le frigo sans vente (le restaurant n'est pas facturé),
//   revient dans le stock de LVQNEP, et son tag ou son beacon est libéré.
// - Réinitialiser : le tag d'une bouteille bue, récupéré, est libéré (plus de vin associé) pour une nouvelle bouteille.
// Sans « server-only » : la base est passée en paramètre, testé seul.
import type { Base } from '../centiloc/releve';
import { inverserUid, normaliserUid } from '../centiloc/appairage';
import { macDuQr } from './ble';

/** Garde contre WineMS : une bouteille rendue n'est pas remise dans son frigo par la lecture de WineMS pendant ce délai. */
export const RETOUR_PROTEGE_H = 48;

export interface BouteilleTrouvee {
  id: string; vin: string; millesime: string | null; frigo: string; frigo_id: string; restaurant: string; restaurant_id: string;
  distributeur_vin_id: string | null; absente_depuis: string | null; consignee: boolean;
}

const COLONNES = `fb.id, coalesce(dv.libelle, fb.nom) as vin, coalesce(fb.millesime::text, nullif(dv.millesime, 'NM')) as millesime,
  f.nom as frigo, f.id as frigo_id, r.nom as restaurant, r.id as restaurant_id, fb.distributeur_vin_id, fb.absente_depuis::text,
  fb.livraison_id is not null as consignee
  from frigo_bouteille fb join frigo f on f.id = fb.frigo_id join restaurant r on r.id = fb.restaurant_id
  left join distributeur_vin dv on dv.id = fb.distributeur_vin_id`;

/** Écritures d'un UID à comparer : tel quel et lu à l'envers (l'iPhone et Centiloc ne lisent pas les octets dans le même sens). */
const formes = (uid: string) => [...new Set([uid, inverserUid(uid) ?? uid])];

/** La bouteille d'un frigo portant ce tag NFC (UID lu par l'iPhone) ou ce beacon (QR code), ou null. */
export async function trouverBouteille(q: Base, a: { tag?: string | null; qr?: string | null }): Promise<BouteilleTrouvee | null> {
  if (a.tag) {
    const uid = normaliserUid(a.tag);
    if (!uid) return null;
    const [b] = await q<BouteilleTrouvee>(`select ${COLONNES} where upper(regexp_replace(fb.id, '[[:space:]:._-]', '', 'g')) = any($1::text[]) limit 1`, [formes(uid)]);
    return b ?? null;
  }
  const mac = a.qr ? macDuQr(a.qr) : null;
  if (!mac) return null;
  const [b] = await q<BouteilleTrouvee>(`select ${COLONNES} join beacon_ble bb on bb.bouteille_id = fb.id where bb.mac = $1 limit 1`, [mac]);
  return b ?? null;
}

/**
 * Rend la bouteille à LVQNEP : retirée du frigo sans vente, notée dans les retours, remise dans le stock de LVQNEP (une
 * bouteille de plus sur sa ligne du catalogue), et son tag ou son beacon libéré.
 */
export async function rendreALvqnep(q: Base, b: BouteilleTrouvee, par: string): Promise<void> {
  await q(`insert into frigo_retour (bouteille_id, restaurant_id, frigo_nom, distributeur_vin_id, libelle, millesime, consignee, par)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`, [b.id, b.restaurant_id, b.frigo, b.distributeur_vin_id, b.vin, b.millesime, b.consignee, par]);
  const supprimee = await q('delete from frigo_bouteille where id = $1 returning id', [b.id]);
  if (supprimee.length && b.distributeur_vin_id) await q('update distributeur_vin set stock = stock + 1, maj_le = now() where id = $1', [b.distributeur_vin_id]);
  await q(`update centiloc_tag set distributeur_vin_id = null, millesime = null, appaire_le = null, appaire_par = null where uid = $1`, [b.id]);
  await q(`update beacon_ble set distributeur_vin_id = null, millesime = null, frigo_id = null, bouteille_id = null, appaire_le = null where bouteille_id = $1`, [b.id]);
}

export type StatutReinit = 'reinitialise' | 'deja-libre' | 'dans-frigo' | 'pas-encore-vendue' | 'invalide';

/**
 * Réinitialise un tag NFC récupéré : plus de vin associé, prêt pour une nouvelle bouteille. Refusé tant que sa bouteille est
 * encore dans un frigo (il faut alors la rendre à LVQNEP), ou sortie mais pas encore vendue (30 minutes après sa sortie).
 */
export async function reinitialiserTag(q: Base, brut: string): Promise<{ uid: string; statut: StatutReinit; vin?: string; frigo?: string }> {
  const uid = normaliserUid(brut);
  if (!uid) return { uid: brut, statut: 'invalide' };
  const dans = await trouverBouteille(q, { tag: uid });
  // Encore dans un frigo, ou sortie depuis moins de 30 minutes (pas encore vendue) : le tag ne peut pas encore resservir, sinon
  // la nouvelle bouteille prendrait la place de l'ancienne avant sa vente.
  if (dans) return { uid, statut: dans.absente_depuis ? 'pas-encore-vendue' : 'dans-frigo', vin: `${dans.vin}${dans.millesime ? ` ${dans.millesime}` : ''}`, frigo: `${dans.restaurant} · ${dans.frigo}` };
  const r = await q<{ uid: string }>(
    `update centiloc_tag set distributeur_vin_id = null, millesime = null, appaire_le = null, appaire_par = null
      where upper(regexp_replace(uid, '[[:space:]:._-]', '', 'g')) = any($1::text[]) and distributeur_vin_id is not null returning uid`, [formes(uid)]);
  return { uid, statut: r.length ? 'reinitialise' : 'deja-libre' };
}
