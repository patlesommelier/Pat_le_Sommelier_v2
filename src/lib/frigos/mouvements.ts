// Frigos connectés : ce que font les bouteilles, entre deux lectures de WineMS.
// - Bouteilles entrées : regroupées sur un seul bon de livraison, une fois qu'aucune nouvelle bouteille n'est arrivée
//   depuis 10 minutes (une dizaine de bouteilles posées d'un coup = un bon), au plus tard 30 minutes après la première.
// - Bouteille sortie depuis plus de 30 minutes (délai du contrat de consignation) : vendue, au prix d'achat du restaurant (prix convenu pour LVQNEP) ;
//   les bouteilles vendues sont regroupées sur un bon d'achat toutes les 10 minutes.
// - Seulement pour un frigo en service : au dépôt ou en maintenance, ses bouteilles n'ont ni bon de consignation ni vente ;
//   remis en service, le bon de consignation de ses bouteilles est émis au passage suivant.
// - Le mois terminé : une facture de toutes les bouteilles vendues pendant le mois (Quid Vinum, HTVA + TVA 21 %).
import { randomUUID } from 'node:crypto';
import { requete } from '../db';

/** Frigo pas en service (au dépôt, en maintenance) : ni bon de consignation ni vente pour ses bouteilles. */
const EN_SERVICE = (fb: string) => `not exists (select 1 from frigo hs where hs.id = ${fb}.frigo_id and coalesce(hs.cycle, 0) <> 0)`;
/** Pour un bon de consignation : la bouteille est dans un frigo en service. Déjà ressortie, elle n'entre pas sur un bon. */
const A_CONSIGNER = (fb: string) => `${fb}.absente_depuis is null and ${EN_SERVICE(fb)}`;

export const ATTENTE_LIVRAISON_MIN = 10, LIVRAISON_AU_PLUS_TARD_MIN = 30, SORTIE_VENDUE_MIN = 30, TAUX_TVA = 21;

const prochainNumero = async (resto: string, type: 'livraison' | 'achat') =>
  (await requete<{ n: number }>('select coalesce(max(numero), 0) + 1 as n from frigo_bon where restaurant_id = $1 and type = $2', [resto, type]))[0].n;

/**
 * Bouteilles sorties depuis plus de 30 minutes (et déjà livrées) : vendues. Elles quittent le frigo et rejoignent les
 * ventes, au prix d'achat du restaurant. Leur tag NFC est alors libéré, pour servir à une nouvelle bouteille. Appelé après chaque lecture de WineMS.
 */
export async function enregistrerVentes(resto: string): Promise<number> {
  const r = await requete<{ id: string }>(
    `with vendues as (
       delete from frigo_bouteille fb where fb.restaurant_id = $1 and fb.livraison_id is not null
          and fb.absente_depuis < now() - make_interval(mins => $2) and ${EN_SERVICE('fb')} returning fb.*)
     insert into frigo_vente (bouteille_id, restaurant_id, frigo_nom, distributeur_vin_id, libelle, millesime, prix, sortie_le)
     select v.id, v.restaurant_id, f.nom, v.distributeur_vin_id, coalesce(dv.libelle, v.nom),
            case when f.source = 'quidvinum' then v.millesime::text else coalesce(v.millesime::text, dv.millesime) end, coalesce(px.prix, v.prix_achat), v.absente_depuis
       from vendues v left join frigo f on f.id = v.frigo_id
       left join distributeur_vin dv on dv.id = v.distributeur_vin_id
       left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = v.distributeur_vin_id and px.restaurant_id = v.restaurant_id
     on conflict (bouteille_id, sortie_le) do nothing
     returning bouteille_id as id`, [resto, SORTIE_VENDUE_MIN]);
  // La bouteille vendue ne reviendra pas : son tag est libéré (plus de vin associé), prêt à être posé sur une nouvelle bouteille.
  if (r.length) {
    await requete(`update centiloc_tag set distributeur_vin_id = null, millesime = null, appaire_le = null, appaire_par = null
                    where uid = any($1) and distributeur_vin_id is not null`, [r.map((v) => v.id)]);
  }
  return r.length;
}

/** Bon de livraison des bouteilles arrivées, quand l'arrivée est finie (10 minutes sans nouvelle bouteille). */
async function creerLivraisons() {
  const prets = await requete<{ restaurant_id: string }>(
    `select restaurant_id from frigo_bouteille fb where livraison_id is null and ${A_CONSIGNER('fb')} group by restaurant_id
      having max(vue_le) < now() - make_interval(mins => $1) or min(vue_le) < now() - make_interval(mins => $2)`,
    [ATTENTE_LIVRAISON_MIN, LIVRAISON_AU_PLUS_TARD_MIN]);
  for (const { restaurant_id: resto } of prets) {
    const id = randomUUID();
    await requete('insert into frigo_bon (id, restaurant_id, type, numero) values ($1, $2, $3, $4)', [id, resto, 'livraison', await prochainNumero(resto, 'livraison')]);
    await requete(
      `insert into frigo_livraison_ligne (bon_id, bouteille_id, frigo_nom, distributeur_vin_id, libelle, millesime, prix)
       select $1, fb.id, f.nom, fb.distributeur_vin_id, coalesce(dv.libelle, fb.nom), case when f.source = 'quidvinum' then fb.millesime::text else coalesce(fb.millesime::text, dv.millesime) end, coalesce(px.prix, fb.prix_achat)
         from frigo_bouteille fb left join frigo f on f.id = fb.frigo_id
         left join distributeur_vin dv on dv.id = fb.distributeur_vin_id
         left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = fb.distributeur_vin_id and px.restaurant_id = fb.restaurant_id
        where fb.restaurant_id = $2 and fb.livraison_id is null and ${A_CONSIGNER('fb')}`, [id, resto]);
    await requete(`update frigo_bouteille fb set livraison_id = $1 where restaurant_id = $2 and livraison_id is null and ${A_CONSIGNER('fb')}`, [id, resto]);
  }
}

/** Bon d'achat des bouteilles vendues depuis le dernier bon. */
async function creerAchats() {
  const restos = await requete<{ restaurant_id: string }>('select distinct restaurant_id from frigo_vente where bon_id is null');
  for (const { restaurant_id: resto } of restos) {
    const id = randomUUID();
    await requete('insert into frigo_bon (id, restaurant_id, type, numero) values ($1, $2, $3, $4)', [id, resto, 'achat', await prochainNumero(resto, 'achat')]);
    await requete('update frigo_vente set bon_id = $1 where restaurant_id = $2 and bon_id is null', [id, resto]);
  }
}

/**
 * Facture du mois terminé (heure de Bruxelles, une heure après minuit le 1er, le temps que les dernières ventes aient leur
 * bon d'achat) : toutes les bouteilles vendues avant ce mois et pas encore facturées, pour chaque restaurant.
 */
async function creerFactures() {
  const [{ debut, mois, pret }] = await requete<{ debut: string; mois: string; pret: boolean }>(
    `select (date_trunc('month', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels')::text as debut,
            (date_trunc('month', now() at time zone 'Europe/Brussels') - interval '1 month')::date::text as mois,
            now() > (date_trunc('month', now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels') + interval '1 hour' as pret`);
  if (!pret) return;
  const restos = await requete<{ restaurant_id: string; ht: string }>(
    `select v.restaurant_id, sum(coalesce(v.prix, 0)) as ht from frigo_vente v
      where v.facture_id is null and v.bon_id is not null and v.sortie_le < $1::timestamptz
        and not exists (select 1 from frigo_facture x where x.restaurant_id = v.restaurant_id and x.mois = $2::date)
      group by v.restaurant_id`, [debut, mois]);
  for (const r of restos) {
    const id = randomUUID();
    const annee = mois.slice(0, 4);
    const [{ n }] = await requete<{ n: number }>(`select count(*)::int + 1 as n from frigo_facture where numero like $1`, [`F${annee}-%`]);
    await requete('insert into frigo_facture (id, restaurant_id, mois, numero, montant_ht, taux_tva) values ($1, $2, $3, $4, $5, $6)',
      [id, r.restaurant_id, mois, `F${annee}-${String(n).padStart(4, '0')}`, r.ht, TAUX_TVA]);
    await requete(`update frigo_vente set facture_id = $1 where restaurant_id = $2 and facture_id is null and bon_id is not null and sortie_le < $3::timestamptz`,
      [id, r.restaurant_id, debut]);
  }
}

/** Le passage des 10 minutes : bons de livraison, bons d'achat, puis la facture du mois terminé. */
export async function traiterFrigos() {
  await creerLivraisons();
  await creerAchats();
  await creerFactures();
}

// ───────── Lecture (pages Frigos connectés et documents PDF) ─────────
export interface BonFrigo { id: string; type: 'livraison' | 'achat'; numero: number; cree_le: string; bouteilles: number; montant: number | null }
export interface FactureFrigo { id: string; numero: string; mois: string; montant_ht: number; taux_tva: number; cree_le: string; bouteilles: number }

export const referenceBon = (b: { type: 'livraison' | 'achat'; numero: number; cree_le: string }) =>
  `${new Date(b.cree_le).getFullYear()}-${b.type === 'livraison' ? 'L' : 'A'}${String(b.numero).padStart(3, '0')}`;
export const libelleMois = (mois: string) => new Date(`${mois.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-BE', { month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' });

export function bonsFrigo(resto: string) {
  return requete<BonFrigo>(
    `select b.id, b.type, b.numero, b.cree_le::text,
            case when b.type = 'livraison' then (select count(*)::int from frigo_livraison_ligne l where l.bon_id = b.id)
                 else (select count(*)::int from frigo_vente v where v.bon_id = b.id) end as bouteilles,
            case when b.type = 'livraison' then (select sum(l.prix)::float8 from frigo_livraison_ligne l where l.bon_id = b.id)
                 else (select sum(v.prix)::float8 from frigo_vente v where v.bon_id = b.id) end as montant
       from frigo_bon b where b.restaurant_id = $1 order by b.cree_le desc limit 200`, [resto]);
}

export function facturesFrigo(resto: string) {
  return requete<FactureFrigo>(
    `select f.id, f.numero, f.mois::text, f.montant_ht::float8 as montant_ht, f.taux_tva::float8 as taux_tva, f.cree_le::text,
            (select count(*)::int from frigo_vente v where v.facture_id = f.id) as bouteilles
       from frigo_facture f where f.restaurant_id = $1 order by f.mois desc`, [resto]);
}

/** Lignes d'un document, regroupées par vin, millésime et prix (une ligne par vin, avec le nombre de bouteilles). */
export async function lignesDocument(resto: string, type: 'livraison' | 'achat' | 'facture', id: string) {
  const sql = type === 'livraison'
    ? `select l.libelle, l.millesime, l.prix::float8 as prix, count(*)::int as quantite, string_agg(distinct l.frigo_nom, ', ') as frigos
         from frigo_livraison_ligne l join frigo_bon b on b.id = l.bon_id where l.bon_id = $1 and b.restaurant_id = $2 group by 1, 2, 3 order by 1, 2`
    : `select v.libelle, v.millesime, v.prix::float8 as prix, count(*)::int as quantite, string_agg(distinct v.frigo_nom, ', ') as frigos
         from frigo_vente v where v.${type === 'achat' ? 'bon_id' : 'facture_id'} = $1 and v.restaurant_id = $2 group by 1, 2, 3 order by 1, 2`;
  return requete<{ libelle: string; millesime: string | null; prix: number | null; quantite: number; frigos: string | null }>(sql, [id, resto]);
}
