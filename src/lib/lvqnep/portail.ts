// Portail des producteurs de LVQNEP (lvqnep.com/producteurs) : ce qu'un producteur voit de ses bouteilles. Les vins sont ceux
// de LVQNEP reliés à ce producteur de la base de Pat ; aucun prix n'est montré.
import { cache } from 'react';
import { requete } from '@/lib/db';
import { compteConnecte } from '@/lib/comptes/comptes';
import { lvqnep } from './donnees';
import { logoAffiche } from '@/lib/couleurs';

export interface ProducteurSuivi { id: string; nom: string; region: string | null }

/** Le compte connecté et les producteurs qu'il suit (vide : pas d'accès producteur). */
export const producteurConnecte = cache(async () => {
  const compte = await compteConnecte();
  if (!compte) return { compte: null, producteurs: [] as ProducteurSuivi[] };
  const producteurs = await requete<ProducteurSuivi>(
    `select p.id, p.nom, p.region from acces_producteur a join producteur p on p.id = a.producteur_id where a.compte_id = $1 order by p.nom`, [compte.id]);
  return { compte, producteurs };
});

export interface VinProducteur {
  id: string; libelle: string; millesime: string | null; contenance: string | null; couleur: string | null; etiquette_url: string | null;
  /** Bouteilles chez LVQNEP, dans les frigos des restaurants, consommées (30 derniers jours, depuis le début). */
  stock: number; en_frigo: number; conso_30j: number; conso_total: number;
}

// Vins du producteur chez LVQNEP ; le nom est celui de la base de Pat quand la ligne y est reliée.
const VINS = `
  select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, nullif(v.millesime, 'NM') as millesime,
         v.contenance, coalesce(v.couleur, c.couleur::text) as couleur, coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url, v.stock,
         (select count(*)::int from frigo_bouteille fb where fb.distributeur_vin_id = v.id and fb.absente_depuis is null) as en_frigo,
         (select count(*)::int from frigo_vente fv where fv.distributeur_vin_id = v.id and fv.sortie_le > now() - interval '30 days') as conso_30j,
         (select count(*)::int from frigo_vente fv where fv.distributeur_vin_id = v.id) as conso_total
    from distributeur_vin v left join cuvee c on c.id = v.cuvee_id
   where v.distributeur_id = $1 and v.producteur_id = $2`;

export async function vinsProducteur(producteurId: string): Promise<VinProducteur[]> {
  const d = await lvqnep();
  if (!d) return [];
  const vins = await requete<VinProducteur>(`${VINS} order by 2, 3`, [d.id, producteurId]);
  // Un vin archivé sans bouteille nulle part et jamais consommé n'a rien à montrer.
  return vins.filter((v) => v.stock > 0 || v.en_frigo > 0 || v.conso_total > 0);
}

export interface BouteilleFrigo { vin_id: string; libelle: string; millesime: number | null; entree_le: string | null; etiquette_url: string | null }
export interface FrigoProducteur {
  id: string; nom: string; statut: number | null; temperature: number | null; temperature_le: string | null; synchro_le: string;
  bouteilles: BouteilleFrigo[];
}
/** Vin du producteur dans la cave d'un restaurant (hors frigo connecté) : le stock indiqué par le restaurant dans « Ma cave ». */
export interface BouteilleCave { vin_id: string; libelle: string; millesime: string | null; n: number; etiquette_url: string | null }
export interface RestaurantProducteur {
  id: string; nom: string; ville: string | null; frigos: FrigoProducteur[];
  /** Bouteilles en cave (stock du restaurant), hors frigo connecté. */
  cave: BouteilleCave[];
  /** Bouteilles en frigo + en cave. */
  total: number;
  /** Position (adresse vérifiée dans les Paramètres du restaurant) : null tant qu'elle n'est pas connue. */
  latitude: number | null; longitude: number | null;
  /** Pays tiré de l'adresse (null : pas d'adresse). Couleur et logo de l'app du restaurant. */
  pays: string | null; couleur: string; logo: string | null;
}

/**
 * Pays d'une adresse de restaurant. Une adresse choisie dans OpenStreetMap s'écrit « rue », « code postal ville », puis le pays
 * hors Belgique (voir lib/adresse/osm.ts) : une troisième ligne qui ne commence pas par un chiffre est le pays, sinon Belgique.
 */
export function paysAdresse(adresse: string | null): string | null {
  const lignes = (adresse ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) return null;
  const derniere = lignes[lignes.length - 1];
  return lignes.length >= 3 && !/^\d/.test(derniere) ? derniere : 'Belgique';
}

/**
 * Restaurants où se trouvent des bouteilles du producteur : frigo par frigo (bouteilles présentes), puis en cave (vins du
 * producteur dans « Ma cave » du restaurant, hors frigo, avec du stock ; les lignes « au verre » ne comptent pas, leur stock est
 * celui de la bouteille). Les restaurants suspendus ne sont pas montrés.
 */
export async function restaurantsProducteur(producteurId: string): Promise<RestaurantProducteur[]> {
  const lignes = await requete<BouteilleFrigo & {
    restaurant_id: string; restaurant: string; ville: string | null; latitude: number | null; longitude: number | null; adresse: string | null;
    couleur: string; logo_url: string | null; logo_fonce_url: string | null; logo_choix: string | null; frigo_id: string; frigo: string; statut: number | null;
    temperature: number | null; temperature_le: string | null; synchro_le: string;
  }>(
    `select r.id as restaurant_id, r.nom as restaurant, r.ville, r.latitude, r.longitude, r.commande_adresse as adresse,
            r.couleur, r.logo_url, r.logo_fonce_url, r.logo_choix, f.id as frigo_id, f.nom as frigo, f.statut, f.temperature::float8 as temperature,
            f.temperature_le::text, f.synchro_le::text, v.id as vin_id,
            coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, fb.millesime, fb.entree_le::text,
            coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url
       from frigo_bouteille fb join distributeur_vin v on v.id = fb.distributeur_vin_id left join cuvee c on c.id = v.cuvee_id
       join frigo f on f.id = fb.frigo_id join restaurant r on r.id = fb.restaurant_id
      where v.producteur_id = $1 and fb.absente_depuis is null and r.statut <> 'suspendu'
      order by r.nom, f.nom, libelle, fb.millesime, fb.entree_le`, [producteurId]);
  const cave = await requete<{
    restaurant_id: string; restaurant: string; ville: string | null; latitude: number | null; longitude: number | null; adresse: string | null;
    couleur: string; logo_url: string | null; logo_fonce_url: string | null; logo_choix: string | null;
    vin_id: string; libelle: string; millesime: string | null; n: number; etiquette_url: string | null;
  }>(
    `select r.id as restaurant_id, r.nom as restaurant, r.ville, r.latitude, r.longitude, r.commande_adresse as adresse,
            r.couleur, r.logo_url, r.logo_fonce_url, r.logo_choix,
            -- Même vin que celui de LVQNEP quand la ligne y est reliée (le filtre par vin de la carte le retrouve), sinon son vin de la base.
            coalesce(min(v.distributeur_vin_id), 'cuvee:' || v.cuvee_id, 'ligne:' || min(v.id)) as vin_id,
            coalesce(min(case when c.statut::text <> 'retire' then c.nom end), min(v.libelle)) as libelle, nullif(v.millesime, 'NM') as millesime,
            sum(v.stock)::int as n, coalesce(min(v.etiquette_url), min(c.etiquette_url)) as etiquette_url
       from vin_carte v left join cuvee c on c.id = v.cuvee_id join restaurant r on r.id = v.restaurant_id
      where coalesce(v.producteur_id, c.producteur_id) = $1 and not v.frigo and v.stock > 0
        and coalesce(v.format, '') <> 'au verre' and r.statut <> 'suspendu'
      group by r.id, v.cuvee_id, coalesce(v.cuvee_id, v.id), nullif(v.millesime, 'NM')
      order by r.nom, 12, 13`, [producteurId]);
  const restaurants = new Map<string, RestaurantProducteur>();
  const restaurant = (l: (typeof lignes)[number] | (typeof cave)[number]) => {
    const r = restaurants.get(l.restaurant_id) ?? {
      id: l.restaurant_id, nom: l.restaurant, ville: l.ville, latitude: l.latitude, longitude: l.longitude, frigos: [], cave: [], total: 0,
      pays: paysAdresse(l.adresse), couleur: l.couleur, logo: logoAffiche(l)?.url ?? null,
    };
    restaurants.set(l.restaurant_id, r);
    return r;
  };
  for (const l of cave) {
    const r = restaurant(l);
    r.cave.push({ vin_id: l.vin_id, libelle: l.libelle, millesime: l.millesime, n: l.n, etiquette_url: l.etiquette_url });
    r.total += l.n;
  }
  for (const l of lignes) {
    const r = restaurant(l);
    let f = r.frigos.find((x) => x.id === l.frigo_id);
    if (!f) r.frigos.push(f = { id: l.frigo_id, nom: l.frigo, statut: l.statut, temperature: l.temperature, temperature_le: l.temperature_le, synchro_le: l.synchro_le, bouteilles: [] });
    f.bouteilles.push({ vin_id: l.vin_id, libelle: l.libelle, millesime: l.millesime, entree_le: l.entree_le, etiquette_url: l.etiquette_url });
    r.total++;
  }
  return [...restaurants.values()].sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom));
}

export interface Consommation { sortie_le: string; libelle: string; millesime: string | null; restaurant: string; ville: string | null }

/** Bouteilles du producteur sorties des frigos (vendues), les plus récentes d'abord. */
export const consommationsProducteur = (producteurId: string, limite = 60) => requete<Consommation>(
  `select fv.sortie_le::text, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle,
          coalesce(fv.millesime, nullif(v.millesime, 'NM')) as millesime, r.nom as restaurant, r.ville
     from frigo_vente fv join distributeur_vin v on v.id = fv.distributeur_vin_id left join cuvee c on c.id = v.cuvee_id
     join restaurant r on r.id = fv.restaurant_id
    where v.producteur_id = $1 order by fv.sortie_le desc limit $2`, [producteurId, limite]);

/** Bouteilles consommées par mois, sur les 12 derniers mois (mois sans consommation compris). */
export const consommationParMois = (producteurId: string) => requete<{ mois: string; n: number }>(
  `select to_char(m, 'YYYY-MM') as mois,
          (select count(*)::int from frigo_vente fv join distributeur_vin v on v.id = fv.distributeur_vin_id
            where v.producteur_id = $1 and date_trunc('month', fv.sortie_le at time zone 'Europe/Brussels') = m) as n
     from generate_series(date_trunc('month', now() at time zone 'Europe/Brussels') - interval '11 months',
                          date_trunc('month', now() at time zone 'Europe/Brussels'), interval '1 month') m
    order by m`, [producteurId]);

export interface Mesure { mesure_le: string; temperature: number }

/** Températures des frigos donnés sur les `jours` derniers jours, frigo par frigo. */
export async function temperatures(frigos: string[], jours = 7): Promise<Map<string, Mesure[]>> {
  const m = new Map<string, Mesure[]>(frigos.map((f) => [f, []]));
  if (!frigos.length) return m;
  const lignes = await requete<Mesure & { frigo_id: string }>(
    `select frigo_id, mesure_le::text, temperature::float8 as temperature from frigo_temperature
      where frigo_id = any($1) and mesure_le > now() - make_interval(days => $2) order by mesure_le`, [frigos, jours]);
  for (const l of lignes) m.get(l.frigo_id)!.push({ mesure_le: l.mesure_le, temperature: l.temperature });
  return m;
}
