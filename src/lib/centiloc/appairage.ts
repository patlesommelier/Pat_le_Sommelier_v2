// Appairage tag–vin : relier l'identifiant NFC d'une bouteille (UID, le même que dans WineMS) à un vin du catalogue LVQNEP
// qui peut aller dans le frigo. On choisit le vin une fois, puis on scanne une ou plusieurs bouteilles.
// Sans « server-only » : la base est passée en paramètre, l'appairage est testé seul.
import type { Base } from './releve';

/** UID tel qu'on le garde : chiffres hexadécimaux en majuscules, sans séparateur (« 04:a2:b3 » → « 04A2B3 »). null : illisible. */
export function normaliserUid(brut: string): string | null {
  const uid = brut.trim().replace(/[\s:.\-_]/g, '').toUpperCase();
  return /^[0-9A-F]{8,32}$/.test(uid) ? uid : null;
}

export interface VinFrigo { id: string; libelle: string; millesime: string | null; producteur: string | null }
export const nomVin = (v: { libelle: string; millesime?: string | number | null }) => `${v.libelle}${v.millesime ? ` ${v.millesime}` : ''}`;

/** Les vins du catalogue LVQNEP qui peuvent aller dans le frigo (case cochée, vin proposé). */
export const vinsDuFrigo = (q: Base) => q<VinFrigo>(
  `select v.id, v.libelle, v.millesime, coalesce(p.nom, v.producteur_texte) as producteur
     from distributeur_vin v join distributeur d on d.id = v.distributeur_id left join producteur p on p.id = v.producteur_id
    where lower(d.nom) like '%lvqnep%' and v.frigo and v.actif order by v.libelle, v.millesime`);

export type Resultat =
  | { statut: 'invalide' }
  | { statut: 'vin-inconnu' }
  | { statut: 'associe' | 'deja'; uid: string; vin: string }
  | { statut: 'autre-vin'; uid: string; vin: string; ancien: string };

/**
 * Associe un tag à un vin. Un tag déjà associé à un autre vin n'est pas changé sans « remplacer ».
 * Un tag que Centiloc n'a encore jamais vu est créé (état NEW) : il sera complété au premier relevé où il apparaît.
 */
export async function associerTag(q: Base, uidBrut: string, vinId: string, millesime: number | null, par: string, remplacer = false): Promise<Resultat> {
  const uid = normaliserUid(uidBrut);
  if (!uid) return { statut: 'invalide' };
  const [vin] = await q<{ libelle: string; millesime: string | null }>(`select libelle, millesime from distributeur_vin where id = $1 and frigo`, [vinId]);
  if (!vin) return { statut: 'vin-inconnu' };
  const annee = millesime ?? (/^\d{4}$/.test(vin.millesime ?? '') ? Number(vin.millesime) : null);
  const nom = nomVin({ libelle: vin.libelle, millesime: annee });
  // Le tag tel que Centiloc ou WineMS l'écrit déjà (la casse peut différer).
  const [existant] = await q<{ uid: string; distributeur_vin_id: string | null; millesime: number | null; ancien: string | null }>(
    `select t.uid, t.distributeur_vin_id, t.millesime, dv.libelle || coalesce(' ' || t.millesime, '') as ancien
       from centiloc_tag t left join distributeur_vin dv on dv.id = t.distributeur_vin_id where upper(t.uid) = $1 limit 1`, [uid]);
  const cle = existant?.uid ?? uid;
  if (existant?.distributeur_vin_id === vinId && existant.millesime === annee) return { statut: 'deja', uid: cle, vin: nom };
  if (existant?.distributeur_vin_id && existant.distributeur_vin_id !== vinId && !remplacer) return { statut: 'autre-vin', uid: cle, vin: nom, ancien: existant.ancien ?? 'un autre vin' };
  await q(`insert into centiloc_tag (uid, etat, distributeur_vin_id, millesime, appaire_le, appaire_par) values ($1, 'NEW', $2, $3, now(), $4)
           on conflict (uid) do update set distributeur_vin_id = excluded.distributeur_vin_id, millesime = excluded.millesime, appaire_le = now(), appaire_par = excluded.appaire_par`,
    [cle, vinId, annee, par]);
  return { statut: 'associe', uid: cle, vin: nom };
}

/** Retire l'association d'un tag (le tag reste connu). */
export async function dissocierTag(q: Base, uid: string): Promise<void> {
  await q(`update centiloc_tag set distributeur_vin_id = null, millesime = null, appaire_le = null, appaire_par = null where uid = $1`, [uid]);
}

export interface TagAssocie { uid: string; vin: string; etat: string; appaire_le: string; lien: string | null }
/** Les tags associés par cette personne depuis le début de sa séance, le dernier en premier. */
export const tagsDeLaSeance = (q: Base, par: string, depuis: string) => q<TagAssocie>(
  `select t.uid, dv.libelle || coalesce(' ' || t.millesime, '') as vin, t.etat, t.appaire_le::text, t.lien
     from centiloc_tag t join distributeur_vin dv on dv.id = t.distributeur_vin_id
    where t.appaire_par = $1 and t.appaire_le >= $2::timestamptz order by t.appaire_le desc limit 200`, [par, depuis]);
