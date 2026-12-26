import 'server-only';
import { requete } from '../db';
import { REGLAGES_PAT, reglagesComplets, type Reglages } from '../selection';
import { SQL_LOGO_DISTRIBUTEUR } from '../etiquettes/logo';

export interface RestaurantBO {
  id: string; nom: string; couleur: string; couleur_claire: string; logo_url: string | null; logo_fonce_url: string | null; logo_choix: string | null;
  accroche: string | null; reglages_selection: Record<string, unknown>; modifie_bo: string | null;
  statut: string; origine: string; page_accueil: string; demander_pat: boolean; titre_carte: string | null; question_carte: string | null; categories_carte: string[]; couleur_impression: string | null; design_app: string | null; logo_impression_url: string | null; design_impression: string | null;
  /** Gestion des stocks : alerte « stock bas » à ce nombre de bouteilles (ou moins). */
  stock_limite_basse: number;
  /** Mise en route : première ouverture de l'app par un client ; fermeture du bandeau « Suivez vos stocks ». */
  premier_client_le: string | null; cave_annonce_fermee_le: string | null; cree_le: string;
  /** Post-it 5 « Configurez vos distributeurs » : première visite de la page Distributeurs (après le premier inventaire). */
  distributeurs_annonce_fermee_le: string | null;
  /** Post-it 7 « Accords » : première visite de la page des accords. */
  accords_annonce_fermee_le: string | null;
  /** Post-it « Imprimez votre chevalet » (visites suivantes) : première visite de la page du chevalet. */
  chevalet_annonce_fermee_le: string | null;
  /** Post-its « Pense-bête » (première impression) et « Ajoutez un vin » (première visite de la page). */
  pense_bete_annonce_fermee_le: string | null; ajout_annonce_fermee_le: string | null; inventaire_annonce_fermee_le: string | null;
  /** Post-it 9 « Ajouter un vin, commander » : première visite de la page Ajouter un vin (après l'ajout d'un distributeur). */
  commandes_annonce_fermee_le: string | null;
  /** Le restaurant a au moins un distributeur. */
  a_distributeur: boolean;
  /** Une commande est partie et aucune livraison n'a encore été reçue (post-it 10). */
  attend_livraison: boolean;
  /** Carte validée par Quid Vinum (« La carte est complète ») : impression de la carte et Gestion de cave ouvertes. */
  carte_complete_le: string | null;
  /** Statut de l'espace : 'actif' (vert), 'inscription' (jaune : cave et impression fermées), 'test' (rouge : pas d'e-mails). */
  mode: string;
  /** Date du dernier inventaire validé (page Inventaire) ; null : jamais. */
  inventaire_le: string | null;
  /** Fréquence d'inventaire choisie dans les Paramètres ('aucune', 'semaine', '2semaines', 'mois'). */
  inventaire_frequence: string;
  /** Gestion de cave activée par le super-admin (option ; un nouveau restaurant ne l'a pas). */
  gestion_cave: boolean;
}

export async function getRestaurantBO(id: string) {
  const [r] = await requete<RestaurantBO>(
    `select id, nom, couleur, couleur_claire, logo_url, logo_fonce_url, logo_choix, accroche, reglages_selection, modifie_bo, statut, origine, page_accueil, demander_pat, titre_carte, question_carte, categories_carte, couleur_impression, design_app, logo_impression_url, design_impression, stock_limite_basse, inventaire_le::text as inventaire_le, inventaire_frequence,
            premier_client_le::text as premier_client_le, cave_annonce_fermee_le::text as cave_annonce_fermee_le, distributeurs_annonce_fermee_le::text as distributeurs_annonce_fermee_le, accords_annonce_fermee_le::text as accords_annonce_fermee_le, chevalet_annonce_fermee_le::text as chevalet_annonce_fermee_le, pense_bete_annonce_fermee_le::text as pense_bete_annonce_fermee_le, ajout_annonce_fermee_le::text as ajout_annonce_fermee_le, inventaire_annonce_fermee_le::text as inventaire_annonce_fermee_le, commandes_annonce_fermee_le::text as commandes_annonce_fermee_le,
            exists (select 1 from fournisseur f where f.restaurant_id = restaurant.id) as a_distributeur,
            (exists (select 1 from commande c where c.restaurant_id = restaurant.id and c.envoyee_le is not null)
              and not exists (select 1 from reception x join commande c on c.id = x.commande_id where c.restaurant_id = restaurant.id)) as attend_livraison, cree_le::text as cree_le, carte_complete_le::text as carte_complete_le, mode, gestion_cave
       from restaurant where id = $1`, [id]);
  return r ?? null;
}

export async function listeRestaurants() {
  return requete<{ id: string; nom: string; couleur: string; plats: number; vins: number }>(
    `select r.id, r.nom, r.couleur,
            (select count(*)::int from plat p where p.restaurant_id = r.id) as plats,
            (select count(*)::int from vin_carte v where v.restaurant_id = r.id) as vins
       from restaurant r order by r.nom`);
}

export interface Resume {
  plats: number; plats_inactifs: number; vins: number; vins_etiquette: number; vins_producteur: number;
  vins_indisponibles: number; nouveaux_producteurs: number; accords: number; accords_valides: number;
  accords_proposes: number; plats_avec_accords: number; acces: number;
  /** Pat prépare ou régénère des accords (tâches en attente ou en cours). */
  preparation_en_cours: boolean;
}

export async function getResume(id: string): Promise<Resume> {
  const [r] = await requete<Resume>(
    `select
       (select count(*)::int from plat where restaurant_id = $1 and actif) as plats,
       (select count(*)::int from plat where restaurant_id = $1 and not actif) as plats_inactifs,
       (select count(*)::int from vin_carte where restaurant_id = $1) as vins,
       (select count(*)::int from vin_carte where restaurant_id = $1 and etiquette_url is not null) as vins_etiquette,
       (select count(*)::int from vin_carte where restaurant_id = $1 and producteur_id is not null) as vins_producteur,
       (select count(*)::int from vin_carte where restaurant_id = $1 and not disponible) as vins_indisponibles,
       (select count(distinct p.id)::int from producteur p join vin_carte v on v.producteur_id = p.id
         where v.restaurant_id = $1 and p.statut = 'propose') as nouveaux_producteurs,
       (select count(*)::int from accord where restaurant_id = $1) as accords,
       (select count(*)::int from accord where restaurant_id = $1 and statut = 'valide') as accords_valides,
       (select count(*)::int from accord where restaurant_id = $1 and statut = 'propose') as accords_proposes,
       (select count(distinct plat_id)::int from accord where restaurant_id = $1) as plats_avec_accords,
       (select count(*)::int from acces_restaurant where restaurant_id = $1) as acces,
       exists (select 1 from generation_accords where restaurant_id = $1 and statut in ('en_attente', 'en_cours')) as preparation_en_cours`,
    [id]);
  return r;
}

/** Réglages modifiés par rapport aux règles de Pat en service (`base`). */
export function reglagesModifies(r: RestaurantBO | null, base: Reglages = REGLAGES_PAT): (keyof Reglages)[] {
  const R = reglagesComplets(r?.reglages_selection, base);
  return (Object.keys(base) as (keyof Reglages)[]).filter((k) => R[k] !== base[k]);
}

// ───────── Menu ─────────
export interface PlatBO {
  id: string; nom: string; nom_court: string | null; categorie: string; prix: number | null; prix_variantes: string | null;
  actif: boolean; ordre: number; modifie_bo: string | null;
  description_cuisine: string | null; description_apres_accords: boolean; sauce_servie_a_part: boolean | null;
  photo_url: string | null;
}
export async function getPlatsBO(restaurantId: string) {
  return requete<PlatBO>(
    `select pl.id, pl.nom, pl.nom_court, pl.categorie::text, pl.prix, pl.prix_variantes, pl.actif, pl.ordre, pl.modifie_bo, pl.description_cuisine, pl.sauce_servie_a_part, pl.photo_url,
            coalesce(pl.description_modifiee_le > (select max(a.calcule_le) from accord a where a.plat_id = pl.id and a.origine = 'pat'), false) as description_apres_accords
       from plat pl where pl.restaurant_id = $1 order by pl.ordre`, [restaurantId]);
}
export async function getProfil(platId: string) {
  const [p] = await requete<{ ancrages: string[]; profil: string | null; a_eviter: string | null; temperature_service: string | null }>(
    'select ancrages, profil, a_eviter, temperature_service from profil_accord where plat_id = $1', [platId]);
  return p ?? null;
}

/** Profils d'accord de tous les plats du restaurant, par plat (menu : chaque plat se déroule avec le sien). */
export async function getProfils(restaurantId: string) {
  const lignes = await requete<{ plat_id: string; ancrages: string[]; profil: string | null; a_eviter: string | null; temperature_service: string | null }>(
    `select pa.plat_id, pa.ancrages, pa.profil, pa.a_eviter, pa.temperature_service
       from profil_accord pa join plat p on p.id = pa.plat_id where p.restaurant_id = $1`, [restaurantId]);
  return new Map(lignes.map((l) => [l.plat_id, l]));
}

// ───────── Carte ─────────
export interface VinBO {
  /** Vin du frigo connecté (LVQNEP) : stock suivi tout seul (bouteilles présentes), pas compté à l'inventaire. */
  frigo?: boolean;
  id: string; couleur: string; section: string | null; libelle: string; producteur_id: string | null; producteur_texte: string | null;
  producteur_nom: string | null; producteur_statut: string | null;
  /** Ce que le restaurant voit du producteur : déjà dans la base de Pat, ou nouveau (proposé). */
  statut_producteur: 'reference' | 'nouveau' | null;
  millesime: string | null; format: string; prix: number | null; prix_verre: number | null; cepages: string | null;
  resume_court: string | null; presentation: string | null; etiquette_url: string | null; etiquette_source: string | null;
  /** Sans étiquette : logo du distributeur du vin (affichage seulement). */
  logo_distributeur: string | null;
  etiquette_statut: string | null; etiquette_erreur: string | null; coup_de_coeur: boolean; disponible: boolean; a_verifier: string | null;
  pays: string | null; vin_texte: string | null;
  /** Appellation et nom du vin enregistrés dans la fiche (vides : à déduire de la carte importée), terroir de Pat relié. */
  appellation_texte: string | null; nom_vin: string | null; appellation_nom: string | null;
  /** Contenances cochées dans la fiche (bouteille, demi, quart, verre, magnum). */
  contenances: string[];
  /** Présentation pour la carte imprimée : générée par Pat, et corrigée par le restaurant (prioritaire). */
  presentation_carte: string | null; presentation_carte_perso: string | null;
  /** Gestion des stocks : bouteilles en stock et en commande (sur la ligne principale du vin), fournisseur. */
  stock: number; en_commande: number; fournisseur_id: string | null; distributeur_vin_id: string | null;
  profil_degustation: Record<string, unknown> | null; ordre: number;
  /** Classement dans la page « Les vins » (la cave), à part de celui de la carte : catégorie (vide : sa couleur), sous-catégorie et place. */
  cave_categorie: string | null; cave_rubrique: string | null; cave_ordre: number | null;
  /** Nature, bio : base de Pat. */
  nature: boolean; bio: boolean;
  /** Vin lu sur la carte à l'inscription : « reconnu » (relié à un vin de la base de Pat) ou « en_attente » de validation ; null sinon. */
  reconnaissance: 'reconnu' | 'en_attente' | null;
}
export async function getVinsBO(restaurantId: string) {
  return requete<VinBO>(
    `select v.id, v.couleur::text, v.section, v.libelle, v.producteur_id, v.producteur_texte, p.nom as producteur_nom,
            p.statut::text as producteur_statut,
            case when p.statut <> 'valide' then 'nouveau' when v.producteur_id is not null then 'reference' end as statut_producteur,
            v.millesime, v.format, v.prix, v.prix_verre,
            v.cepages, v.resume_court, v.presentation, v.etiquette_url, v.etiquette_source,
            ${SQL_LOGO_DISTRIBUTEUR('v')} as logo_distributeur, v.etiquette_statut, v.etiquette_erreur, v.coup_de_coeur,
            v.disponible, v.a_verifier, v.pays, v.vin_texte, v.profil_degustation, v.ordre, v.cave_categorie, v.cave_rubrique, v.cave_ordre, v.presentation_carte, v.presentation_carte_perso,
            v.appellation_texte, v.nom_vin, t.nom as appellation_nom, v.contenances,
            coalesce(v.nature, cu.nature, false) as nature, coalesce(v.bio, cu.bio, false) as bio,
            v.stock, v.en_commande, v.fournisseur_id, v.distributeur_vin_id, v.frigo,
            case when v.lu_sur_carte is null then null
                 -- Reconnu : relié à un vin de la base ; un vin proposé depuis une carte (fiche remplie par le restaurant) attend que Pat le valide.
                 when cu.id is not null and (cu.statut = 'valide' or coalesce(cu.source, '') <> 'carte') then 'reconnu' else 'en_attente' end as reconnaissance
       from vin_carte v left join producteur p on p.id = v.producteur_id left join terroir t on t.id = v.appellation_id
            left join cuvee cu on cu.id = v.cuvee_id
      where v.restaurant_id = $1 order by v.ordre`, [restaurantId]);
}

/**
 * Ce qui empêche une note plus haute, par vin, pour un plat (champ « limite » des commentaires générés) : cuisine interne.
 * À n'appeler que pour un administrateur (Pat) ; jamais pour un compte restaurant.
 */
export async function getLimitesInternes(restaurantId: string, platId: string) {
  const r = await requete<{ vin_id: string; limite: string }>(
    'select vin_id, limite from accord where restaurant_id = $1 and plat_id = $2 and limite is not null', [restaurantId, platId]);
  return new Map(r.map((x) => [x.vin_id, x.limite]));
}

/**
 * Rankings de Pat (producteur, terroir) des vins d'un restaurant : cuisine interne.
 * À n'appeler que pour un administrateur (Pat) ; jamais pour un compte restaurant.
 */
export async function getRankingsInternes(restaurantId: string) {
  const r = await requete<{ id: string; ranking_producteur: number | null; ranking_terroir: number | null; note_producteur: number | null; note_vin: number | null;
    producteur_id: string | null; cuvee_id: string | null }>(
    `select v.id, coalesce(c.ranking_pat, p.ranking_pat) as ranking_producteur,
            coalesce((select t.ranking_pat from terroir t where t.id = v.appellation_id), v.ranking_terroir) as ranking_terroir,
            p.ranking_pat as note_producteur, c.ranking_pat as note_vin, p.id as producteur_id, c.id as cuvee_id
       from vin_carte v left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id where v.restaurant_id = $1`, [restaurantId]);
  return new Map(r.map((x) => [x.id, x]));
}

/** Notes de Pat d'un vin en une ligne courte (super-admin seulement) : « Pat : producteur 3 · vin 4 · terroir 2 ». */
export function ligneNotesPat(r: { note_producteur: number | null; note_vin: number | null; ranking_terroir: number | null } | null | undefined) {
  if (!r) return '';
  return ['Pat : producteur ' + (r.note_producteur ?? '—'), r.note_vin !== null ? `vin ${r.note_vin}` : '', `terroir ${r.ranking_terroir ?? '—'}`].filter(Boolean).join(' · ');
}

// ───────── Accords ─────────
export interface AccordBO {
  vin_id: string; note: number; statut: string; origine: string; explication: string | null; modifie_par: string | null;
}
export async function getAccordsPlat(restaurantId: string, platId: string) {
  return requete<AccordBO>(
    `select vin_id, note, statut::text, origine::text, explication, modifie_par
       from accord where restaurant_id = $1 and plat_id = $2`, [restaurantId, platId]);
}
export async function getStatsAccordsParPlat(restaurantId: string) {
  return requete<{ plat_id: string; total: number; valides: number }>(
    `select plat_id, count(*)::int as total, count(*) filter (where statut = 'valide')::int as valides
       from accord where restaurant_id = $1 group by plat_id`, [restaurantId]);
}

// ───────── Règles ponctuelles ─────────
export async function getExclusions(restaurantId: string) {
  return requete<{ id: string; cible: string; texte: string; date_fin: string | null }>(
    `select id, cible, texte, to_char(date_fin, 'YYYY-MM-DD') as date_fin from regle_sommelier
      where restaurant_id = $1 and type = 'exclure' and portee = 'vin' and actif order by id`, [restaurantId]);
}

// ───────── Accès ─────────
export async function getAcces(restaurantId: string) {
  return requete<{ user_id: string; email: string; cree_le: string }>(
    `select user_id, email, to_char(cree_le, 'DD/MM/YYYY') as cree_le from acces_restaurant where restaurant_id = $1 order by cree_le`,
    [restaurantId]);
}

// ───────── Producteurs de la base de Pat : suggestions pour relier un vin ─────────
const SANS_ACCENTS = `translate(lower(nom), 'àâäáãéèêëíìîïóòôöõúùûüçñœ', 'aaaaaeeeeiiiiooooouuuucno')`;
const MOTS_VIDES = new Set(['domaine', 'chateau', 'maison', 'cave', 'caves', 'cantina', 'bodegas', 'bodega', 'tenuta', 'weingut', 'clos',
  'des', 'du', 'de', 'la', 'le', 'les', 'et', 'fils', 'freres', 'pere', 'vignerons', 'vignobles', 'non', 'indique', 'carte', 'confirmer', 'probable']);
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');

export interface ProducteurSuggere { id: string; nom: string; region: string | null; pays: string | null; statut: string }

/** Producteurs de la base de Pat dont le nom ressemble au texte saisi (les plus proches d'abord). */
export async function suggestionsProducteurs(texte: string | null, limite = 5): Promise<ProducteurSuggere[]> {
  const mots = [...new Set(norm(texte ?? '').split(/[^a-z0-9]+/).filter((m) => m.length > 2 && !MOTS_VIDES.has(m)))];
  if (!mots.length) return [];
  const lignes = await requete<ProducteurSuggere>(
    `select id, nom, region, pays, statut::text from producteur
      where statut <> 'retire' and ${SANS_ACCENTS} like any($1) limit 200`,
    [mots.map((m) => `%${m}%`)],
  );
  const score = (p: ProducteurSuggere) => {
    const n = norm(p.nom);
    return mots.filter((m) => n.includes(m)).length * 10 - Math.abs(n.length - norm(texte ?? '').length) / 10 + (p.statut === 'valide' ? 1 : 0);
  };
  return lignes.sort((a, b) => score(b) - score(a)).slice(0, limite);
}

// ───────── Tableau de bord : la règle de Pat du jour ─────────
export interface RegleDuJour {
  titre: string; regle: string;
  plat: string; plat_description: string | null;
  vin: { libelle: string; nom_vin: string | null; vin_texte: string | null; appellation_texte: string | null; appellation_nom: string | null;
    producteur: string | null; cepages: string | null; millesime: string | null; etiquette_url: string | null; presentation: string | null };
  explication: string | null; note: number | null; plat_id: string; ecrit_par_le_restaurant: boolean;
}

/**
 * Un accord de la carte du restaurant, le meilleur choix d'un plat (rang 1), avec une règle de Pat qu'il illustre.
 * Il change chaque jour (tirage fixé par la date) ; les accords validés passent avant ceux à relire.
 */
/**
 * `exemple` : un bel accord du restaurant même sans règle de Pat attachée (accords préparés à l'inscription) — pour
 * « Votre mise en route » et l'arrivée dans le simulateur ; le titre et la règle sont alors vides.
 */
export async function getRegleDuJour(id: string, { exemple = false } = {}): Promise<RegleDuJour | null> {
  const [r] = await requete<Omit<RegleDuJour, 'vin'> & RegleDuJour['vin'] & { vin_libelle: string }>(
    `select pr.titre, pr.regle, coalesce(p.nom_court, p.nom) as plat, p.description_cuisine as plat_description, p.id as plat_id,
            v.libelle as vin_libelle, v.nom_vin, v.vin_texte, v.appellation_texte, t.nom as appellation_nom,
            coalesce(pd.nom, v.producteur_texte) as producteur, v.cepages, v.millesime, v.etiquette_url,
            coalesce(v.presentation, v.descriptif) as presentation,
            coalesce(a.explication_longue, a.explication) as explication, a.note, a.commentaire_sommelier is not null as ecrit_par_le_restaurant
       from accord a
       join plat p on p.id = a.plat_id and p.actif
       join vin_carte v on v.id = a.vin_id and v.disponible
       left join producteur pd on pd.id = v.producteur_id
       left join terroir t on t.id = v.appellation_id
       ${exemple ? 'left ' : ''}join lateral (select x.titre, x.regle from unnest(a.principes) with ordinality u(pid, n)
                       join principe x on x.id = u.pid and x.statut = 'valide' order by u.n limit 1) pr on true
      where a.restaurant_id = $1 and a.rang = 1 and a.statut <> 'refuse' and coalesce(a.explication_longue, a.explication) is not null
      order by (a.statut = 'valide') desc, ${exemple ? '(pr.titre is not null) desc, a.note desc, ' : ''}md5(a.id::text || current_date::text)
      limit 1`, [id]).catch((e) => { console.error('[tableau de bord] règle du jour', e); return []; });
  if (!r) return null;
  return {
    titre: r.titre ?? '', regle: r.regle ?? '', plat: r.plat, plat_description: r.plat_description, plat_id: r.plat_id,
    explication: r.explication, note: r.note, ecrit_par_le_restaurant: r.ecrit_par_le_restaurant,
    vin: { libelle: r.vin_libelle, nom_vin: r.nom_vin, vin_texte: r.vin_texte, appellation_texte: r.appellation_texte, appellation_nom: r.appellation_nom,
      producteur: r.producteur, cepages: r.cepages, millesime: r.millesime, etiquette_url: r.etiquette_url, presentation: r.presentation },
  };
}

/** Mise en route : ce que la lecture des cartes n'a pas trouvé (vins et plats proposés sans prix), pour une vérification rapide. */
export async function aVerifierLecture(id: string) {
  const [vins, plats] = await Promise.all([
    requete<{ id: string; nom: string }>(
      `select id, libelle as nom from vin_carte where restaurant_id = $1 and disponible and prix is null and prix_verre is null order by ordre nulls last, libelle`, [id]),
    requete<{ id: string; nom: string }>(
      `select id, nom from plat where restaurant_id = $1 and actif and prix is null and coalesce(prix_variantes, '') = '' order by ordre nulls last, nom`, [id]),
  ]);
  return { vins, plats };
}
