import 'server-only';
/**
 * Lectures de l'espace super-admin : la cuisine interne de Pat (rankings, versions, publications).
 * Réservé aux pages de /admin/super, toutes protégées par exigerAdmin() : jamais appelé pour un compte restaurant.
 */
import { requete } from '../db';
import { contenanceDuFormat, grouperMemeVin, libelleCourt, ordonner } from '../contenances';

// ───────── Restaurants ─────────
export async function indicateurs() {
  const [r] = await requete<{ restaurants: number; producteurs: number; principes: string | null; brouillon: string | null; regles: string | null; regles_brouillon: string | null }>(
    `select (select count(*)::int from restaurant) as restaurants,
            (select count(*)::int from producteur where statut = 'propose') as producteurs,
            (select code from principes_version where statut = 'en_service') as principes,
            (select code from principes_version where statut = 'brouillon') as brouillon,
            (select code from regles_version where statut = 'en_service') as regles,
            (select code from regles_version where statut = 'brouillon') as regles_brouillon`);
  return r;
}

export interface RestaurantSuper {
  id: string; nom: string; couleur: string; statut: string; ville: string | null; langues: string[];
  logo_url: string | null; logo_fonce_url: string | null; logo_choix: string | null;
  plats: number; vins: number; accords: number; a_relire: number; producteurs: number; acces: number; ajustements: number;
  origine: string; mode: string; passe_rapide: number; prep_total: number; prep_faits: number; prep_erreurs: number; prep_attente: number;
}
export async function restaurantsSuper() {
  return requete<RestaurantSuper>(
    `select r.id, r.nom, r.couleur, r.statut, r.ville, r.langues, r.logo_url, r.logo_fonce_url, r.logo_choix,
            (select count(*)::int from plat p where p.restaurant_id = r.id and p.actif) as plats,
            (select count(*)::int from vin_carte v where v.restaurant_id = r.id and v.disponible) as vins,
            (select count(*)::int from accord a where a.restaurant_id = r.id) as accords,
            (select count(*)::int from accord a where a.restaurant_id = r.id and a.statut = 'propose') as a_relire,
            (select count(distinct v.producteur_id)::int from vin_carte v join producteur p on p.id = v.producteur_id
              where v.restaurant_id = r.id and p.statut = 'propose') as producteurs,
            (select count(*)::int from acces_restaurant x where x.restaurant_id = r.id) as acces,
            (select count(*)::int from jsonb_object_keys(r.reglages_selection)) as ajustements, r.origine, r.mode,
            -- Plats dont les accords viennent encore de la passe rapide de l'inscription (modèle noté sur la tâche).
            (select count(*)::int from plat pl where pl.restaurant_id = r.id and pl.actif
                and (select g.modele from generation_accords g where g.plat_id = pl.id and g.statut = 'fait' order by g.id desc limit 1) is not null) as passe_rapide,
            -- Dernière préparation (ou régénération) des accords : avancement.
            coalesce(g.total, 0) as prep_total, coalesce(g.faits, 0) as prep_faits, coalesce(g.erreurs, 0) as prep_erreurs, coalesce(g.attente, 0) as prep_attente
       from restaurant r
       left join lateral (select count(*)::int as total, count(*) filter (where statut = 'fait')::int as faits,
                                 count(*) filter (where statut = 'erreur')::int as erreurs,
                                 count(*) filter (where statut in ('en_attente', 'en_cours'))::int as attente
                            from generation_accords where lot = (select lot from generation_accords where restaurant_id = r.id order by cree_le desc, id desc limit 1)) g on true
      order by r.nom`);
}

// ───────── Producteurs à valider ─────────
export async function producteursAValider() {
  return requete<{ id: string; nom: string; region: string | null; pays: string | null; ranking_suggere: number | null; vins: number; restaurants: string | null; photos: string[] }>(
    `select p.id, p.nom, p.region, p.pays, p.ranking_suggere,
            count(v.id)::int as vins, string_agg(distinct r.nom, ', ') as restaurants,
            -- Étiquettes connues (vins des cartes, puis cuvées de la base) : quatre au plus, pour la liste.
            (array(select distinct u from (select v2.etiquette_url as u from vin_carte v2 where v2.producteur_id = p.id and v2.etiquette_url is not null
                                            union select c.etiquette_url from cuvee c where c.producteur_id = p.id and c.etiquette_url is not null) x limit 4)) as photos
       from producteur p left join vin_carte v on v.producteur_id = p.id left join restaurant r on r.id = v.restaurant_id
      where p.statut = 'propose' group by p.id order by count(v.id) desc, p.region nulls last, p.nom`);
}

export interface FicheProducteur {
  id: string; nom: string; pays: string | null; region: string | null; sous_region: string | null; localisation: string | null;
  statut: string; statut_production: string; gamme_prix: string | null; couleurs: string[]; cepages_rois: string[]; appellations_texte: string[];
  ranking_pat: number | null; ranking_suggere: number | null; notes_objectives: string | null; avis_pat: string | null; a_verifier: string | null;
  source: string | null; valide_par: string | null; valide_le: string | null; motif_rejet: string | null;
}
export async function ficheProducteur(id: string) {
  const [p] = await requete<FicheProducteur>(
    `select id, nom, pays, region, sous_region, localisation, statut::text, statut_production::text, gamme_prix::text, couleurs, cepages_rois,
            appellations_texte, ranking_pat, ranking_suggere, notes_objectives, avis_pat, a_verifier, source, valide_par, valide_le, motif_rejet
       from producteur where id = $1`, [id]);
  if (!p) return null;
  const [vins, cuvees, terroirs] = await Promise.all([
    // Vins repérés sur les cartes, avec leur terroir et leur ranking (par cuvée).
    requete<{ id: string; libelle: string; millesime: string | null; couleur: string; restaurant: string; restaurant_id: string; terroir: string | null;
      terroir_id: string | null; ranking_producteur: number | null; ranking_terroir: number | null; prix: number | null; etiquette_url: string | null;
      cuvee_id: string | null; cuvee_nom: string | null }>(
      `select v.id, v.libelle, v.millesime, v.couleur::text, r.nom as restaurant, r.id as restaurant_id, t.nom as terroir, t.id as terroir_id,
              c.ranking_pat as ranking_producteur, v.ranking_terroir, v.prix::float as prix, v.etiquette_url, v.cuvee_id, c.nom as cuvee_nom
         from vin_carte v join restaurant r on r.id = v.restaurant_id left join terroir t on t.id = v.appellation_id left join cuvee c on c.id = v.cuvee_id
        where v.producteur_id = $1 order by r.nom, v.ordre`, [id]),
    // Cuvées connues de la base de Pat.
    requete<{ id: string; nom: string; couleur: string | null; appellation: string | null; cepages: string | null; etiquette_url: string | null; source: string | null; ranking_pat: number | null }>(
      `select c.id, c.nom, c.couleur::text, coalesce(c.appellation_texte, t.nom) as appellation, c.cepages, c.etiquette_url, c.source, c.ranking_pat from cuvee c left join terroir t on t.id = c.appellation_id
        where c.producteur_id = $1 order by c.nom`, [id]),
    requete<{ id: string; nom: string; region: string | null; ranking_pat: number | null; statut: string }>(
      `select distinct t.id, t.nom, t.region, t.ranking_pat, t.statut::text from vin_carte v join terroir t on t.id = v.appellation_id
        where v.producteur_id = $1 order by t.nom`, [id]),
  ]);
  return { ...p, vins, cuvees, terroirs };
}

/** Tous les producteurs (menu « Producteurs ») : filtres pays, région, statut et recherche ; les « à valider » d'abord. */
export async function listerProducteurs({ texte = '', pays = '', region = '', statut = '', page = 0 }:
  { texte?: string; pays?: string; region?: string; statut?: string; page?: number }) {
  const lignes = await requete<{ id: string; nom: string; pays: string | null; region: string | null; statut: string; ranking_pat: number | null;
    ranking_suggere: number | null; vins: number; restaurants: string | null; total: number }>(
    `select p.id, p.nom, p.pays, p.region, p.statut::text, p.ranking_pat, p.ranking_suggere,
            (select count(*)::int from vin_carte v where v.producteur_id = p.id) as vins,
            (select string_agg(distinct r.nom, ', ') from vin_carte v join restaurant r on r.id = v.restaurant_id where v.producteur_id = p.id) as restaurants,
            count(*) over ()::int as total
       from producteur p
      where ($1 = '' or translate(lower(p.nom), 'àâäáéèêëíîïóôöúùûüç', 'aaaaeeeeiiiooouuuuc') like '%' || translate(lower($1), 'àâäáéèêëíîïóôöúùûüç', 'aaaaeeeeiiiooouuuuc') || '%')
        and ($2 = '' or p.pays = $2)
        and ($3 = '' or p.region = $3)
        and ($4 = '' or p.statut::text = $4)
      order by (p.statut = 'propose') desc, (select count(*) from vin_carte v where v.producteur_id = p.id) desc, p.nom
      limit 50 offset $5`, [texte.trim(), pays, region, statut, page * 50]);
  return { lignes, total: lignes[0]?.total ?? 0 };
}

/** Régions des producteurs (du pays choisi, s'il y en a un), pour le filtre. */
export async function regionsProducteurs(pays = '') {
  return (await requete<{ region: string }>(
    `select distinct region from producteur where region is not null and ($1 = '' or pays = $1) order by region`, [pays])).map((r) => r.region);
}

/** Noms des producteurs de la base (avec leur région), pour choisir le producteur d'un vin ajouté. */
export async function nomsProducteurs() {
  return requete<{ nom: string; region: string | null }>(`select nom, region from producteur where statut <> 'retire' order by nom`);
}

export async function paysProducteurs() {
  return (await requete<{ pays: string }>(`select distinct pays from producteur where pays is not null order by pays`)).map((p) => p.pays);
}

export async function restaurantsListe() {
  return requete<{ id: string; nom: string }>('select id, nom from restaurant order by nom');
}

// ───────── Vins de la base (cuvées) ─────────
export interface CuveeListe {
  id: string; nom: string; couleur: string | null; producteur_id: string; producteur: string; appellation: string | null; cepages: string | null;
  statut: string; etiquette_url: string | null; etiquette_source: string | null; statuts_cartes: string[]; sur_cartes: number; chez_distributeurs: number; total: number;
}

/** Vins de la base de Pat : recherche (vin, producteur, appellation), couleur, statut, restaurant ; les vins des cartes d'abord. */
/**
 * Origine des vins listés : « utilises » (sur une carte ou chez un distributeur, par défaut), « cartes », « distributeurs », ou « tous ».
 */
export type OrigineVins = 'utilises' | 'cartes' | 'distributeurs' | 'tous';

export async function rechercherCuvees({ texte = '', couleur = '', statut = '', restaurant = '', origine = 'tous', distributeur = '', photo = '', page = 0 }:
  { texte?: string; couleur?: string; statut?: string; restaurant?: string; origine?: OrigineVins; distributeur?: string; photo?: string; page?: number }) {
  const sansAccent = (s: string) => `translate(lower(${s}), 'àâäáéèêëíîïóôöúùûüç', 'aaaaeeeeiiiooouuuuc')`;
  const lignes = await requete<CuveeListe>(
    `select c.id, c.nom, coalesce(c.couleur::text, (select v.couleur::text from vin_carte v where v.cuvee_id = c.id limit 1)) as couleur, c.producteur_id, p.nom as producteur, coalesce(c.appellation_texte, t.nom) as appellation,
            coalesce(c.cepages, (select v.cepages from vin_carte v where v.cuvee_id = c.id and v.cepages is not null limit 1)) as cepages,
            c.statut::text, c.etiquette_url, c.etiquette_source,
            array(select distinct v.etiquette_statut from vin_carte v where v.cuvee_id = c.id and v.etiquette_statut is not null) as statuts_cartes,
            (select count(*)::int from vin_carte v where v.cuvee_id = c.id) as sur_cartes,
            (select count(distinct d.distributeur_id)::int from distributeur_vin d where d.cuvee_id = c.id and d.actif) as chez_distributeurs, count(*) over ()::int as total
       from cuvee c join producteur p on p.id = c.producteur_id left join terroir t on t.id = c.appellation_id
      where ($1 = '' or ${sansAccent('c.nom')} like '%' || ${sansAccent('$1')} || '%' or ${sansAccent('p.nom')} like '%' || ${sansAccent('$1')} || '%'
             or ${sansAccent("coalesce(c.appellation_texte, t.nom, '')")} like '%' || ${sansAccent('$1')} || '%')
        -- couleur de la base, sinon celle du vin sur une carte (beaucoup de vins de la base n'ont pas encore de couleur)
        and ($2 = '' or coalesce(c.couleur::text, (select v.couleur::text from vin_carte v where v.cuvee_id = c.id limit 1)) = $2)
        -- Un vin retiré de la base n'apparaît plus du tout dans la liste.
        and c.statut::text <> 'retire' and ($3 = '' or c.statut::text = $3)
        and ($4 = '' or exists (select 1 from vin_carte v where v.cuvee_id = c.id and v.restaurant_id = $4))
        and ($5 = 'tous'
          or ($5 in ('utilises', 'cartes') and exists (select 1 from vin_carte v where v.cuvee_id = c.id))
          or ($5 in ('utilises', 'distributeurs') and exists (select 1 from distributeur_vin d where d.cuvee_id = c.id and d.actif)))
        and ($7 = '' or exists (select 1 from distributeur_vin d where d.cuvee_id = c.id and d.distributeur_id = $7 and d.actif))
        -- photo : l'étiquette du vin dans la base (« avec » ou « sans »)
        and ($8 = '' or ($8 = 'avec') = (coalesce(c.etiquette_url, '') <> ''))
      order by (select count(*) from vin_carte v where v.cuvee_id = c.id) desc, p.nom, c.nom
      limit 50 offset $6`, [texte.trim(), couleur, statut, restaurant, origine, page * 50, distributeur, photo]);
  return { lignes, total: lignes[0]?.total ?? 0 };
}

export interface FicheCuvee {
  id: string; nom: string; couleur: string | null; producteur_id: string; producteur: string; producteur_statut: string;
  appellation_id: string | null; appellation: string | null; appellation_base: string | null; cepages: string | null; garde: string | null; description: string | null;
  texte_origine: string | null; statut: string; etiquette_url: string | null; etiquette_source: string | null; source: string | null;
  /** Note du vin dans la base (vide : celle du producteur) et note du producteur. */
  ranking_pat: number | null; ranking_producteur: number | null; nature: boolean; bio: boolean;
}

/** Fiche d'un vin de la base, avec les vins des cartes de restaurant qui y sont reliés. */
export async function ficheCuvee(id: string) {
  const [c] = await requete<FicheCuvee>(
    `select c.id, c.nom, coalesce(c.couleur::text, (select v.couleur::text from vin_carte v where v.cuvee_id = c.id limit 1)) as couleur,
            c.producteur_id, p.nom as producteur, p.statut::text as producteur_statut, c.appellation_id,
            coalesce(c.appellation_texte, t.nom, (select coalesce(v.appellation_texte, tv.nom) from vin_carte v left join terroir tv on tv.id = v.appellation_id
                                                    where v.cuvee_id = c.id and coalesce(v.appellation_texte, tv.nom) is not null limit 1)) as appellation,
            t.nom as appellation_base,
            coalesce(c.cepages, (select v.cepages from vin_carte v where v.cuvee_id = c.id and v.cepages is not null limit 1)) as cepages,
            c.garde, c.description, c.texte_origine,
            c.statut::text, c.etiquette_url, c.etiquette_source, c.source, c.ranking_pat, p.ranking_pat as ranking_producteur, c.nature, c.bio
       from cuvee c join producteur p on p.id = c.producteur_id left join terroir t on t.id = c.appellation_id where c.id = $1`, [id]);
  if (!c) return null;
  const vins = await requete<{ id: string; restaurant_id: string; restaurant: string; libelle: string; millesime: string | null; format: string;
    prix: number | null; etiquette_url: string | null; etiquette_source: string | null; etiquette_statut: string | null; etiquette_erreur: string | null }>(
    `select v.id, v.restaurant_id, r.nom as restaurant, v.libelle, v.millesime, v.format, v.prix::float as prix, v.etiquette_url, v.etiquette_source,
            v.etiquette_statut, v.etiquette_erreur
       from vin_carte v join restaurant r on r.id = v.restaurant_id where v.cuvee_id = $1 order by r.nom, v.ordre`, [id]);
  return { ...c, vins };
}


export interface VinCarteBase {
  id: string; libelle: string; millesime: string | null; couleur: string; producteur_id: string | null; producteur: string | null;
  appellation: string | null; cepages: string | null; etiquette_url: string | null; etiquette_source: string | null; etiquette_statut: string | null; etiquette_erreur: string | null;
  cuvee_id: string | null; cuvee_statut: string | null; cuvee_nom: string | null; total: number;
  /** Contenances de ce vin sur la carte (« Verre · Bouteille · Magnum »), une ligne par vin. */
  contenances?: string;
}

/**
 * Tous les vins de la carte d'un restaurant, reliés ou non à un vin de la base de Pat (filtre « Restaurant » de « Vins de la base »).
 * Statut : celui du vin de la base ; « absent » : vins pas encore dans la base.
 */
export async function vinsDeLaCarte({ restaurant, texte = '', couleur = '', statut = '', photo = '', page = 0 }:
  { restaurant: string; texte?: string; couleur?: string; statut?: string; photo?: string; page?: number }) {
  const sansAccent = (s: string) => `translate(lower(${s}), 'àâäáéèêëíîïóôöúùûüç', 'aaaaeeeeiiiooouuuuc')`;
  const toutes = await requete<VinCarteBase & { format: string }>(
    `select v.id, v.libelle, v.millesime, v.couleur::text, v.producteur_id, -- producteur de la base d'abord (nom corrigé par Pat), sinon celui lu sur la carte
            coalesce(p.nom, nullif(v.producteur_texte, '')) as producteur,
            -- vin relié à la base : son appellation et ses cépages de la base d'abord (ce que la fiche enregistre)
            coalesce(c.appellation_texte, tc.nom, v.appellation_texte, t.nom) as appellation, coalesce(nullif(c.cepages, ''), v.cepages) as cepages,
            v.etiquette_url, v.etiquette_source, v.etiquette_statut, v.etiquette_erreur, c.id as cuvee_id, c.statut::text as cuvee_statut, c.nom as cuvee_nom, v.format,
            0 as total
       from vin_carte v left join producteur p on p.id = v.producteur_id left join terroir t on t.id = v.appellation_id
            left join cuvee c on c.id = v.cuvee_id left join terroir tc on tc.id = c.appellation_id
      where v.restaurant_id = $1
        and ($2 = '' or ${sansAccent('v.libelle')} like '%' || ${sansAccent('$2')} || '%'
             or ${sansAccent("coalesce(c.nom, '')")} like '%' || ${sansAccent('$2')} || '%'
             or ${sansAccent("coalesce(v.producteur_texte, '') || ' ' || coalesce(p.nom, '')")} like '%' || ${sansAccent('$2')} || '%')
        and ($3 = '' or v.couleur::text = $3)
      order by v.couleur, v.ordre`, [restaurant, texte.trim(), couleur]);
  // Une ligne par vin : ses contenances (verre, bouteille, magnum…) sont des lignes séparées de la carte.
  // Les lignes reliées au même vin de la base vont ensemble aussi, même sous des intitulés différents.
  const groupes: (typeof toutes)[] = [];
  const parCuvee = new Map<string, (typeof toutes)>();
  for (const g of grouperMemeVin(toutes, (l) => l.format)) {
    const cuvee = g.find((x) => x.cuvee_id)?.cuvee_id;
    const deja = cuvee ? parCuvee.get(cuvee) : undefined;
    if (deja) { deja.push(...g); continue; }
    groupes.push(g);
    if (cuvee) parCuvee.set(cuvee, g);
  }
  // Statut (filtre) : celui du vin de la base relié, après regroupement.
  const vins = groupes.map((g) => {
    // Ligne affichée (et ajoutée à la base) : celle reliée à la base, sinon une ligne qui a un producteur, la bouteille d'abord.
    const v = g.find((x) => x.cuvee_id) ?? g.find((x) => x.producteur_id && contenanceDuFormat(x.format) === 'bouteille') ?? g.find((x) => x.producteur_id)
      ?? g.find((x) => contenanceDuFormat(x.format) === 'bouteille') ?? g[0];
    const codes = ordonner(g.map((x) => contenanceDuFormat(x.format)));
    // Producteur : celui d'une des contenances s'il manque sur la ligne affichée (relié à la base d'abord).
    const p = v.producteur_id ? v : g.find((x) => x.producteur_id) ?? (v.producteur ? v : g.find((x) => x.producteur)) ?? v;
    return { ...v, producteur_id: p.producteur_id, producteur: p.producteur, contenances: g.length > 1 ? codes.map(libelleCourt).join(' · ') : undefined };
  }).filter((v) => !statut || (statut === 'absent' ? !v.cuvee_id : v.cuvee_statut === statut))
    // Photo : celle affichée pour ce vin sur la carte (la sienne ou celle reprise de la base).
    .filter((v) => !photo || (photo === 'avec') === Boolean(v.etiquette_url));
  return { lignes: vins.slice(page * 50, page * 50 + 50), total: vins.length };
}

/** Super-admin : la mise en route des restaurants inscrits seuls sur 60 jours (du formulaire au premier client). */
export async function suiviMiseEnRoute() {
  const [[chiffres], restos] = await Promise.all([
    requete<{ commencees: number; comptes: number; ouvertes: number; clients: number; delai_median_h: number | null }>(
      `select (select count(*)::int from inscription where cree_le > now() - interval '60 days') as commencees,
              count(*)::int as comptes,
              count(*) filter (where statut = 'en_service')::int as ouvertes,
              count(premier_client_le)::int as clients,
              (percentile_cont(0.5) within group (order by extract(epoch from premier_client_le - cree_le) / 3600))::float as delai_median_h
         from restaurant where origine = 'inscription' and cree_le > now() - interval '60 days'`),
    requete<{ id: string; nom: string; statut: string; cree_le: string; premier_client_le: string | null; relances: number }>(
      `select id, nom, statut::text, cree_le::text, premier_client_le::text,
              ((relance_1_le is not null)::int + (relance_2_le is not null)::int) as relances
         from restaurant where origine = 'inscription' and cree_le > now() - interval '60 days' order by cree_le desc limit 30`),
  ]);
  return { chiffres, restos };
}
