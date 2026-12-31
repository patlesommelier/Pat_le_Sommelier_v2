// Appairage tag–vin : relier l'identifiant NFC d'une bouteille (UID, le même que dans WineMS) à un vin du catalogue LVQNEP
// qui peut aller dans le frigo. On choisit le vin une fois, puis on scanne une ou plusieurs bouteilles.
// Sans « server-only » : la base est passée en paramètre, l'appairage est testé seul.
import type { Base } from './releve';

/** UID tel qu'on le garde : chiffres hexadécimaux en majuscules, sans séparateur (« 04:a2:b3 » → « 04A2B3 »). null : illisible. */
export function normaliserUid(brut: string): string | null {
  const uid = brut.trim().replace(/[\s:.\-_]/g, '').toUpperCase();
  return /^[0-9A-F]{8,32}$/.test(uid) ? uid : null;
}

/**
 * L'UID lu octet par octet à l'envers (« 04A1B2 » → « B2A104 »). L'iPhone lit l'identifiant d'un tag dans un sens, Centiloc
 * l'écrit dans l'autre : c'est le même tag. null si le nombre de chiffres est impair.
 */
export function inverserUid(uid: string): string | null {
  return uid.length % 2 ? null : (uid.match(/../g) ?? []).reverse().join('');
}

/** Un vin du frigo, sans millésime : ses lignes du catalogue (une par millésime s'il y en a plusieurs) et ses millésimes connus. */
export interface VinFrigo { cle: string; libelle: string; producteur: string | null; lignes: { id: string; millesime: number | null }[]; millesimes: number[] }
export const nomVin = (v: { libelle: string; millesime?: string | number | null }) => `${v.libelle}${v.millesime ? ` ${v.millesime}` : ''}`;

/**
 * Les vins du catalogue LVQNEP qui peuvent aller dans le frigo (case cochée, vin proposé), un par vin quel que soit le
 * millésime. Millésimes proposés : ceux du catalogue, ceux que WineMS connaît, et ceux déjà donnés à des bouteilles.
 */
export async function vinsDuFrigo(q: Base): Promise<VinFrigo[]> {
  const lignes = await q<{ id: string; libelle: string; millesime: string | null; producteur: string | null; connus: number[] }>(
    // Nom du vin : comme dans la cave de LVQNEP, celui de la base de Pat quand la ligne y est reliée, sinon celui de la ligne
    // (souvent celui du tarif, ex. « DOCG Barolo … »).
    `select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, v.millesime, coalesce(p.nom, v.producteur_texte) as producteur,
            array(select distinct m from unnest(v.millesimes_frigo || array(select t.millesime from centiloc_tag t where t.distributeur_vin_id = v.id and t.millesime is not null)
                                                || array(select fb.millesime from frigo_bouteille fb where fb.distributeur_vin_id = v.id and fb.millesime is not null)) as m) as connus
       from distributeur_vin v join distributeur d on d.id = v.distributeur_id left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id
      where lower(d.nom) like '%lvqnep%' and v.frigo and (v.actif or v.hors_vente_restaurant) order by 2, v.millesime`);
  const vins = new Map<string, VinFrigo>();
  for (const l of lignes) {
    const cle = `${l.libelle.trim().toLowerCase()}|${(l.producteur ?? '').trim().toLowerCase()}`;
    const vin = vins.get(cle) ?? { cle, libelle: l.libelle, producteur: l.producteur, lignes: [], millesimes: [] };
    const annee = /^\d{4}$/.test(l.millesime ?? '') ? Number(l.millesime) : null;
    vin.lignes.push({ id: l.id, millesime: annee });
    vin.millesimes = [...new Set([...vin.millesimes, ...(annee ? [annee] : []), ...l.connus.map(Number)])].sort((a, b) => b - a);
    vins.set(cle, vin);
  }
  return [...vins.values()];
}

export type Resultat =
  | { statut: 'invalide' }
  | { statut: 'vin-inconnu' }
  | { statut: 'associe' | 'deja'; uid: string; vin: string }
  | { statut: 'autre-vin'; uid: string; vin: string; ancien: string };

/**
 * Associe un tag à un vin et à un millésime. Un tag déjà associé à un autre vin n'est pas changé sans « remplacer ».
 * Un tag que Centiloc n'a encore jamais vu est créé (état NEW) : il sera complété au premier relevé où il apparaît.
 */
export async function associerTag(q: Base, uidBrut: string, vinId: string, millesime: number | null, par: string, remplacer = false): Promise<Resultat> {
  const uid = normaliserUid(uidBrut);
  if (!uid) return { statut: 'invalide' };
  const [vin] = await q<{ libelle: string }>(`select libelle from distributeur_vin where id = $1 and frigo`, [vinId]);
  if (!vin) return { statut: 'vin-inconnu' };
  // Le millésime est celui choisi pour les bouteilles scannées (null : sans millésime), jamais celui de la ligne du catalogue.
  const annee = millesime;
  const nom = nomVin({ libelle: vin.libelle, millesime: annee });
  // Le tag tel que Centiloc ou WineMS l'écrit déjà (casse, séparateurs ou sens des octets peuvent différer) ; d'abord celui qu'une plaque a vu.
  const [existant] = await q<{ uid: string; distributeur_vin_id: string | null; millesime: number | null; ancien: string | null }>(
    `select t.uid, t.distributeur_vin_id, t.millesime, dv.libelle || coalesce(' ' || t.millesime, '') as ancien
       from centiloc_tag t left join distributeur_vin dv on dv.id = t.distributeur_vin_id
      where upper(regexp_replace(t.uid, '[[:space:]:._-]', '', 'g')) = any($1::text[]) order by (t.plaque_sn is null), t.lu_le desc limit 1`,
    [[uid, inverserUid(uid) ?? uid]]);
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

/** Les derniers tags associés à un vin, par l'app iPhone ou le site : pour vérifier un scan. */
/** Où en est un tag associé : ce que Centiloc en voit, la plaque, son frigo, et s'il est dans le frigo côté Quid Vinum. */
export interface EtatTagAssocie {
  plaque_sn: string | null; frigo: string | null; restaurant: string | null; source: string | null; plaque_etat: string | null;
  dans_frigo: string | null; dernier_mouvement: string | null;
  /** Le même tag écrit autrement par Centiloc (majuscules, séparateurs), s'il existe. */
  double_uid: string | null; double_etat: string | null; double_plaque: string | null;
}

export const derniersTags = (q: Base, n = 30) => q<TagAssocie & { par: string | null } & EtatTagAssocie>(
  `select t.uid, coalesce(case when c.statut::text <> 'retire' then c.nom end, dv.libelle) || coalesce(' ' || t.millesime, '') as vin,
          t.etat, t.appaire_le::text, t.lien, t.appaire_par as par, t.plaque_sn, t.dernier_mouvement::text,
          f.nom as frigo, r.nom as restaurant, f.source, p.etat as plaque_etat,
          (select fr.nom from frigo_bouteille fb join frigo fr on fr.id = fb.frigo_id where fb.id = t.uid and fb.absente_depuis is null) as dans_frigo,
          d.uid as double_uid, d.etat as double_etat, d.plaque_sn as double_plaque
     from centiloc_tag t join distributeur_vin dv on dv.id = t.distributeur_vin_id left join cuvee c on c.id = dv.cuvee_id
     left join centiloc_plaque p on p.sn = t.plaque_sn left join frigo f on f.id = p.frigo_id left join restaurant r on r.id = f.restaurant_id
     cross join lateral (select u as uid, (select string_agg(substr(u, i, 2), '' order by i desc) from generate_series(1, length(u) - 1, 2) i) as inverse
                           from (select upper(regexp_replace(t.uid, '[[:space:]:._-]', '', 'g')) as u) z) n
     left join lateral (select x.uid, x.etat, x.plaque_sn from centiloc_tag x
                         where x.uid <> t.uid and upper(regexp_replace(x.uid, '[[:space:]:._-]', '', 'g')) in (n.uid, n.inverse)
                         order by (x.plaque_sn is null) limit 1) d on true
    where t.appaire_le is not null order by t.appaire_le desc limit $1`, [n]);

/** En une phrase : pourquoi la bouteille de ce tag est, ou n'est pas, dans un frigo. `ok` : elle y est. */
export function verdictTag(t: { etat: string } & EtatTagAssocie, releve: { reussi_le: string | null; erreur: string | null } | null): { ok: boolean; texte: string } {
  if (t.dans_frigo) return { ok: true, texte: `Dans le frigo « ${t.dans_frigo} »${t.restaurant ? ` (${t.restaurant})` : ''}.` };
  if (t.double_uid) return { ok: false, texte: `Centiloc écrit ce tag « ${t.double_uid} » (${t.double_etat ?? '?'}${t.double_plaque ? `, plaque ${t.double_plaque}` : ''}) : repris dans le frigo au prochain relevé.` };
  if (!releve?.reussi_le) return { ok: false, texte: `Centiloc n’a pas encore été lu${releve?.erreur ? ` : ${releve.erreur}` : '.'}` };
  if (!t.plaque_sn && t.etat === 'NEW') return { ok: false, texte: 'Jamais vu par une plaque Centiloc : la bouteille n’est pas posée sur une plaque, ou Centiloc ne connaît pas ce tag.' };
  if (t.etat !== 'IN') return { ok: false, texte: `Centiloc le voit « ${t.etat} »${t.plaque_sn ? ` (plaque ${t.plaque_sn})` : ''} : pas présent sur une plaque.` };
  if (!t.frigo) return { ok: false, texte: `Présent sur la plaque ${t.plaque_sn}, mais cette plaque n’est reliée à aucun frigo.` };
  if (t.source !== 'quidvinum') return { ok: false, texte: `Présent sur la plaque du frigo « ${t.frigo} », suivi par WineMS : il n’y paraît que si WineMS connaît la bouteille.` };
  if (t.plaque_etat && t.plaque_etat !== 'CONNECTED') return { ok: false, texte: `Présent sur la plaque du frigo « ${t.frigo} », mais la plaque est ${t.plaque_etat}.` };
  return { ok: false, texte: `Présent sur la plaque du frigo « ${t.frigo} », pas encore repris dans le frigo (dernier relevé réussi : ${releve.reussi_le}).` };
}
