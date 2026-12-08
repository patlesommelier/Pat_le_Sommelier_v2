import 'server-only';
import { cache } from 'react';
import { requete } from './db';
import { SQL_PICTOS } from './pictos-sql';
import { avecAppreciation } from './appreciation';
import { calculerChoixTable, choixPourPlusieursPlats, type DemandeTable } from './plusieurs-plats';
import { extraitFiche } from './fiche-producteur';
import { parametresEnService } from './regles/versions';
import { reglagesComplets, selectionner, tourSuivant, type Candidat, type Motif, type Reglages, type Retenu } from './selection';
import type { Accord, Plat, Restaurant, Vin } from './types';
import { SQL_LOGO_DISTRIBUTEUR } from './etiquettes/logo';

export const accordsVisibles = () =>
  process.env.AFFICHER_ACCORDS_PROPOSES === 'true' ? ['valide', 'propose'] : ['valide'];

export const getRestaurant = cache(async (id: string) => {
  const [r] = await requete<Restaurant>(
    'select id, nom, couleur, couleur_claire, logo_url, logo_fonce_url, accroche, statut, origine, logo_ratio, logo_fonce_ratio, logo_choix, page_accueil, demander_pat, titre_carte, question_carte, categories_carte, design_app, couleur_boutons, couleur_boutons_cle from restaurant where id = $1',
    [id],
  );
  return r ?? null;
});

export async function getPlats(restaurantId: string) {
  return requete<Plat>(
    // Un plat sans aucun accord (pas encore généré, ou en échec) n'est pas montré au client.
    `select id, nom, nom_court, categorie, prix::float as prix, prix_variantes
       from plat where restaurant_id = $1 and actif and exists (select 1 from accord a where a.plat_id = plat.id)
      order by ordre`,
    [restaurantId],
  );
}

export async function getPlat(id: string) {
  const [p] = await requete<Plat>(
    `select id, nom, nom_court, categorie, prix::float as prix, prix_variantes, photo_url from plat
      where id = $1 and actif and exists (select 1 from accord a where a.plat_id = plat.id)`,
    [id],
  );
  return p ?? null;
}

const SELECT_VIN = `
  select v.id, v.couleur, v.section, v.libelle, v.producteur_texte, v.millesime, v.format,
         v.prix::float as prix, v.prix_verre::float as prix_verre, v.cepages, v.profil_degustation,
         v.descriptif, v.vin_texte, v.appellation_texte, v.nom_vin,
         -- Texte montré au client : celui du restaurant, sinon la présentation de la base, sinon celle écrite par Pat
         -- (vin du frigo : son texte long, avec le millésime, passe avant celui de la base)
         coalesce(v.presentation_carte_perso, case when v.frigo and v.presentation_frigo_pour is not null then v.presentation_carte end, v.presentation, v.presentation_carte) as presentation, v.resume_court, v.etiquette_url,
         -- Logo du distributeur : montré si l'étiquette manque, ne se charge pas ou est vide
         ${SQL_LOGO_DISTRIBUTEUR('v')} as logo_distributeur,
         -- notes de la base de Pat : celle du vin, sinon celle du producteur ; celle du terroir
         v.ordre, coalesce((select c.ranking_pat from cuvee c where c.id = v.cuvee_id), p.ranking_pat) as ranking_producteur, coalesce(t.ranking_pat, v.ranking_terroir) as ranking_terroir, v.pays,
         -- Nom saisi dans le back-office prioritaire sur celui de la base de Pat
         case when v.modifie_bo is not null and v.producteur_texte is not null then v.producteur_texte else p.nom end as producteur_nom,
         p.avis_pat as producteur_avis_pat, p.ranking_pat as producteur_ranking,
         t.nom as appellation_nom,
         -- coup de cœur, nature, bio : pour le vin entier (toutes contenances)
         ${SQL_PICTOS('v')},
         -- Vin du frigo connecté (onglet « Les vins d'exception »)
         v.frigo
    from vin_carte v
    left join producteur p on p.id = v.producteur_id
    left join terroir t on t.id = v.appellation_id`;

export async function getCarte(restaurantId: string) {
  return requete<Vin>(`${SELECT_VIN} where v.restaurant_id = $1 and v.disponible order by v.ordre`, [restaurantId]);
}

export async function getVin(restaurantId: string, id: string) {
  const [v] = await requete<Vin>(`${SELECT_VIN} where v.restaurant_id = $1 and v.id = $2`, [restaurantId, id]);
  return v ?? null;
}

/** Vins que le sommelier a retirés des propositions (règle ponctuelle « exclure », portée « vin »). */
export async function vinsExclus(restaurantId: string) {
  const r = await requete<{ cible: string }>(
    `select cible from regle_sommelier
      where restaurant_id = $1 and type = 'exclure' and portee = 'vin' and actif
        and (date_debut is null or date_debut <= current_date) and (date_fin is null or date_fin >= current_date)`,
    [restaurantId],
  );
  return new Set(r.map((x) => x.cible));
}

export interface Proposition {
  accord: Accord; vin: Vin; motif: Motif;
  /** Plusieurs plats : l'accord avec chacun (du moins bien noté au mieux noté). */
  parPlat?: { plat_id: string; note: number; explication: string | null }[];
  /** Plusieurs plats : pourquoi ce vin tient toute la table (choix de Pat selon ses principes « plusieurs plats »). */
  ensemble?: string;
}

/** Réglages des règles de sélection du restaurant (back-office), complétés par les valeurs de Pat. */
export async function getReglages(restaurantId: string): Promise<Reglages> {
  const [[r], base] = await Promise.all([
    requete<{ reglages_selection: unknown }>('select reglages_selection from restaurant where id = $1', [restaurantId]),
    parametresEnService(requete),
  ]);
  // Ajustements du restaurant par-dessus les règles de Pat en service.
  return reglagesComplets(r?.reglages_selection, base);
}

export type LigneAccord = Accord & Vin;
export type CandidatVin = LigneAccord & Candidat;

/**
 * Vins candidats pour un ou plusieurs plats : vins disponibles, non retirés, avec leur note d'accord sur chaque plat.
 * `statuts` : statuts d'accord pris en compte (par défaut ceux montrés au client).
 */
export async function getCandidats(restaurantId: string, platIds: string[], statuts = accordsVisibles()) {
  const [lignes, exclus] = await Promise.all([
    requete<LigneAccord>(
      `select a.plat_id, a.vin_id, a.note, a.rang, a.explication, a.explication_longue, a.service, a.statut, a.commentaire_sommelier, v.*
         from accord a
         join (${SELECT_VIN} where v.disponible) v on v.id = a.vin_id
        where a.plat_id = any($1) and a.restaurant_id = $2 and a.statut = any($3) and a.note is not null`,
      [platIds, restaurantId, statuts],
    ),
    vinsExclus(restaurantId),
  ]);
  const parVin = new Map<string, CandidatVin>();
  const lignesParVin = new Map<string, LigneAccord[]>();
  for (const l of lignes) {
    if (exclus.has(l.vin_id)) continue;
    lignesParVin.set(l.vin_id, [...(lignesParVin.get(l.vin_id) ?? []), l]);
    const c = parVin.get(l.vin_id) ?? {
      ...l,
      id: l.vin_id,
      prix: l.prix ?? null,
      appellation: l.appellation_texte || String(l.vin_texte ?? '').split(' – ')[0].replace(/\(.*?\)/g, '').trim(),
      notes: {},
    };
    c.notes[l.plat_id] = Number(l.note);
    parVin.set(l.vin_id, c);
  }
  return { candidats: [...parVin.values()], lignesParVin, exclus };
}

/**
 * Propositions pour un plat, selon les règles de sélection du restaurant (regles_selection.xlsx, V7 — voir selection.ts),
 * ajustées par ses réglages. tour = 1 : la liste de 1 à 5 vins ; tour = 2, 3… : les vins suivants du classement.
 */
/** Choix de Pat pour plusieurs plats : demandé à la fonction d'arrière-plan (hors Netlify : calculé ici, sans faire attendre la page). */
async function lancerChoixTable(d: DemandeTable) {
  const base = (process.env.URL ?? process.env.URL_PUBLIQUE ?? process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
  const statut = base
    ? await fetch(`${base}/.netlify/functions/choisir-table-background`, { method: 'POST', body: JSON.stringify(d), headers: { 'content-type': 'application/json' } })
      .then((r) => r.status).catch(() => 0)
    : 0;
  if (statut !== 202 && statut !== 200) void calculerChoixTable(requete, d).catch((e) => console.error('[plusieurs plats]', e));
}

/** Un des plats est une suggestion du moment (règle 12 : prix maximum du vin). */
export async function avecSuggestion(platIds: string[]) {
  if (!platIds.length) return false;
  const [r] = await requete<{ oui: boolean }>(`select exists (select 1 from plat where id = any($1) and categorie = 'suggestion') as oui`, [platIds]);
  return Boolean(r?.oui);
}

export async function getPropositions(restaurantId: string, platId: string | string[], tour = 1): Promise<{ propositions: Proposition[]; encore: boolean; patReflechit?: boolean }> {
  // Plusieurs plats choisis ensemble : vins notés sur tous, la note la plus basse compte, sans règle de diversité.
  const platIds = Array.isArray(platId) ? platId : [platId];
  const [{ candidats, lignesParVin }, R0, suggestion] = await Promise.all([getCandidats(restaurantId, platIds), getReglages(restaurantId), avecSuggestion(platIds)]);
  const R = platIds.length > 1 ? { ...R0, diversite: false } : R0;
  const sel = selectionner(candidats, platIds, { reglages: R, suggestion });
  let liste: Retenu<CandidatVin>[] = sel.liste;
  let encore: boolean;
  // Plusieurs plats : Pat choisit et explique selon ses principes « plusieurs plats », parmi les vins au-dessus du seuil sur tous
  // (3 vins par tour) ; sans principe ou en cas d'échec, les règles de sélection seules.
  const plats = platIds.length > 1
    ? await requete<{ id: string; nom: string; description: string | null }>(
      'select id, nom, description_cuisine as description from plat where restaurant_id = $1 and id = any($2)', [restaurantId, platIds])
    : [];
  const lignesTable = [...lignesParVin.values()].flat().map((l) => ({ plat_id: l.plat_id, vin_id: l.vin_id, explication: l.explication }));
  const reponse = plats.length > 1 ? await choixPourPlusieursPlats(requete, restaurantId, plats, sel.classement.map((r) => r.vin), lignesTable, lancerChoixTable) : null;
  // Pat réfléchit encore : en attendant, les règles de sélection seules (la page se met à jour quand son choix est prêt).
  const patReflechit = reponse === 'en_cours';
  const choixPat = Array.isArray(reponse) ? reponse : null;
  const ensemble = new Map((choixPat ?? []).map((c) => [c.vin_id, c.explication]));
  if (choixPat) {
    const parId = new Map(sel.classement.map((r) => [r.vin.id, r]));
    const ordre = choixPat.map((c) => parId.get(c.vin_id)).filter((r): r is Retenu<CandidatVin> => Boolean(r));
    liste = ordre.slice((tour - 1) * 3, tour * 3).map((r) => ({ ...r, motif: tour > 1 ? 'tour_suivant' : 'classement' }));
    encore = ordre.length > tour * 3;
  } else {
    const proposes = sel.liste.map((r) => r.vin.id);
    for (let t = 2; t <= tour; t++) {
      liste = tourSuivant(sel, proposes, R.tourSuivant, R.diversite, R.plafondBulles, R.bullesApres);
      proposes.push(...liste.map((r) => r.vin.id));
    }
    encore = tourSuivant(sel, proposes, 1, R.diversite, R.plafondBulles, R.bullesApres).length > 0;
  }
  const propositions = liste.map((r, i) => {
    // Plusieurs plats : l'accord du plat le moins bien noté (c'est lui qui compte), les autres en complément.
    const toutes = [...lignesParVin.get(r.vin.id)!].sort((a, b) => Number(a.note) - Number(b.note));
    const l = toutes[0];
    // Appréciation selon la note (« c’est un très joli accord »), variée d'un vin à l'autre ; jamais sur un texte du restaurant.
    const app = { cle: `${l.plat_id}|${tour}`, position: i, ecritParLeRestaurant: Boolean(l.commentaire_sommelier) };
    return {
      accord: { plat_id: l.plat_id, vin_id: l.vin_id, note: l.note, rang: l.rang, explication: avecAppreciation(l.explication, l.note, app),
        explication_longue: avecAppreciation(l.explication_longue, l.note, app), service: l.service, statut: l.statut } as Accord,
      vin: l as Vin,
      motif: r.motif,
      ensemble: ensemble.get(r.vin.id) || undefined,
      parPlat: platIds.length > 1 ? toutes.map((x) => ({ plat_id: x.plat_id, note: Number(x.note), explication: avecAppreciation(x.explication, x.note, { ...app, cle: `${x.plat_id}|${tour}` }) })) : undefined,
    };
  });
  return { propositions, encore, patReflechit };
}

export async function getAccord(platId: string, vinId: string) {
  const [a] = await requete<Accord>(
    `select plat_id, vin_id, note, rang, explication, explication_longue, service, statut, commentaire_sommelier
       from accord where plat_id = $1 and vin_id = $2 and statut = any($3)`,
    [platId, vinId, accordsVisibles()],
  );
  return a ?? null;
}

/**
 * Texte « Le domaine » d'un vin : extrait de la fiche de son producteur dans la base de Pat, seulement pour un producteur
 * validé qu'il place à 4 ou plus. Le ranking sert de filtre côté serveur et n'est jamais envoyé au navigateur.
 */
export async function getTexteDomaine(restaurantId: string, vinId: string) {
  const [r] = await requete<{ fiche: string | null }>(
    `select p.notes_objectives as fiche from vin_carte v join producteur p on p.id = v.producteur_id
      where v.restaurant_id = $1 and v.id = $2 and p.statut = 'valide' and coalesce(p.ranking_pat, 0) >= 4`, [restaurantId, vinId]);
  return extraitFiche(r?.fiche);
}
