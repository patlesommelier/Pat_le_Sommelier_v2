'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requete } from '@/lib/db';
import { COOKIE_VUE, emailsAdmin, exigerAcces, exigerAdmin, exigerConnexion } from '@/lib/admin/auth';
import { suggestionsProducteurs } from '@/lib/admin/donnees';
import { traiterSuggestions } from '@/lib/suggestions';
import { typeReel, verifierFichiers } from '@/lib/inscription/fichiers';
import { randomUUID } from 'node:crypto';
import { deposerImage } from '@/lib/admin/fichiers';
import { deposerLogo } from '@/lib/logo';
import { estDesignCarte } from '@/lib/carte-imprimable';
import { creerLot, PLATS_EN_PARALLELE, travaillerEnParallele } from '@/lib/generation/file';
import Anthropic from '@anthropic-ai/sdk';
import { genererPresentations, SQL_VINS_A_PRESENTER, type VinPresentation } from '@/lib/generation/presentations';
import { creerLotPresentations, preparationEnCours, presentationsManquantes, travaillerPresentations } from '@/lib/generation/file-presentations';
import { creerCompte, definirMotDePasse, fermerSession, inviter, trouverCompte, MDP_MINIMUM, motDePasseOublie as envoyerLienOubli, ouvrirSession, verifierIdentifiants } from '@/lib/comptes/comptes';
import { parametresEnService } from '@/lib/regles/versions';
import { partagerEtiquettes } from '@/lib/etiquettes/partage';
import { chercherEtiquettesManquantes } from '@/lib/etiquettes/lancer';
import { REGLAGES_INTERNES, type Reglages } from '@/lib/selection';
import { clientClaude, modeleAccords } from '@/lib/claude';
import { appellationCourte, composerIntitule } from '@/lib/admin/intitule';
import { contenanceDuFormat, grouperMemeVin, ordonner } from '@/lib/contenances';
import { lancerPreparation } from '@/lib/inscription/adaptateurs';
import { chercherVinsBase, offresDistributeurs, type VinTrouve } from '@/lib/admin/recherche-base';
import { rattacherAuDistributeur } from '@/lib/admin/distributeur-vin';
import { completerBase } from '@/lib/admin/completer-base';
import { choisirFournisseur, emailsCoupes } from '@/lib/admin/stocks';
import { distributeurPermis } from '@/lib/distributeurs/verrou';
import { reconnaitreVins } from '@/lib/inscription/reconnaissance';

/** Réponse des enregistrements « sur place » (FormulaireAdmin) : la page ne se recharge pas. */
type Retour = { ok?: string; erreur?: string };

const txt = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};
const nombre = (f: FormData, k: string) => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Number(v.replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const fichier = (f: FormData, k: string) => {
  const v = f.get(k);
  return v instanceof File && v.size > 0 ? v : null;
};
const cleAppellation = (s: string) => appellationCourte(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const avec = (url: string, params: Record<string, string>) => `${url}?${new URLSearchParams(params)}`;

// ───────── Connexion ─────────
export async function seConnecter(f: FormData) {
  const email = txt(f, 'email') ?? '';
  const id = await verifierIdentifiants(email, String(f.get('mdp') ?? ''));
  if (!id) redirect(avec('/admin/connexion', { erreur: 'E-mail ou mot de passe incorrect.', email }));
  await ouvrirSession(id!);
  redirect('/admin');
}

export async function seDeconnecter() {
  await fermerSession();
  (await cookies()).delete(COOKIE_VUE); // fin de l'« Aperçu côté restaurant »
  redirect('/admin/connexion');
}

/** Une adresse qui a déjà un accès (restaurant, ou Pat) reçoit un lien même sans compte : anciens comptes Supabase. */
const adresseConnue = async (email: string) => emailsAdmin().includes(email)
  || (await requete('select 1 from acces_restaurant where lower(email) = $1 limit 1', [email])).length > 0;

export async function motDePasseOublie(f: FormData) {
  const actif = await envoyerLienOubli(txt(f, 'email') ?? '', '/admin/mot-de-passe', adresseConnue);
  redirect(avec('/admin/connexion', actif
    ? { info: 'Si ce compte existe, un e-mail vient de partir avec un lien pour choisir un nouveau mot de passe.' }
    : { erreur: 'L’envoi d’e-mails n’est pas encore activé : demandez à Pat un nouvel accès.', oubli: '1' }));
}

export async function changerMotDePasse(f: FormData) {
  const u = await exigerConnexion();
  const mdp = String(f.get('mdp') ?? '');
  if (mdp.length < MDP_MINIMUM) redirect(avec('/admin/mot-de-passe', { erreur: `${MDP_MINIMUM} caractères minimum.` }));
  if (mdp !== f.get('mdp2')) redirect(avec('/admin/mot-de-passe', { erreur: 'Les deux mots de passe sont différents.' }));
  await definirMotDePasse(u.id, mdp);
  redirect('/admin');
}

// ───────── Menu ─────────
export async function enregistrerPlat(resto: string, platId: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  const cat = txt(f, 'categorie');
  // Photo du plat : nouvelle photo déposée, ou retirée.
  const image = fichier(f, 'photo');
  if (image) {
    try {
      const url = await deposerImage(image, `${resto}/plats`);
      await requete('update plat set photo_url = $3 where id = $1 and restaurant_id = $2', [platId, resto, url]);
    } catch (e) { return { erreur: (e as Error).message }; }
  } else if (f.get('retirer_photo') === 'on') {
    await requete('update plat set photo_url = null where id = $1 and restaurant_id = $2', [platId, resto]);
  }
  await requete(
    `update plat set nom = coalesce($3, nom), nom_court = $4, categorie = coalesce($5::categorie_plat, categorie), prix = $6,
            prix_variantes = $7, actif = coalesce($8::boolean, actif), modifie_bo = now(),
            -- Description ou sauce changée après le calcul des accords : le back-office le signale.
            description_modifiee_le = case when coalesce(description_cuisine, '') <> coalesce($9, '') or sauce_servie_a_part is distinct from $10::boolean
                                           then now() else description_modifiee_le end,
            description_cuisine = $9,
            -- Sauce servie à part : oui (condiment, principe n°44), non (composante du plat), vide (je ne sais pas).
            sauce_servie_a_part = $10::boolean
      where id = $1 and restaurant_id = $2`,
    [platId, resto, txt(f, 'nom'), txt(f, 'nom_court'), ['entree', 'plat', 'dessert', 'fromage', 'suggestion'].includes(cat ?? '') ? cat : null,
      nombre(f, 'prix'), txt(f, 'prix_variantes'), f.has('avec_actif') ? f.get('actif') === 'on' : null, txt(f, 'description_cuisine'),
      f.get('sauce') === 'oui' ? true : f.get('sauce') === 'non' ? false : null],
  );
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: 'Plat enregistré.' };
}

/** Plat proposé ou non aux clients : la case de la liste du menu, enregistrée dès qu'on la coche ou la décoche. */
export async function proposerPlat(resto: string, platId: string, actif: boolean): Promise<Retour> {
  await exigerAcces(resto);
  await requete('update plat set actif = $3, modifie_bo = now() where id = $1 and restaurant_id = $2', [platId, resto, actif]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: actif ? 'Plat proposé à vos clients.' : 'Plat retiré de l’app.' };
}

/** Nouveau plat ajouté par le restaurant : Pat prépare aussitôt ses accords avec toute la carte (en arrière-plan). */
export async function ajouterPlat(resto: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const nom = txt(f, 'nom');
  if (!nom) return { erreur: 'Indiquez le nom du plat.' };
  let photo: string | null = null;
  const image = fichier(f, 'photo');
  if (image) {
    try { photo = await deposerImage(image, `${resto}/plats`); } catch (e) { return { erreur: (e as Error).message }; }
  }
  const cat = txt(f, 'categorie');
  const base = `${resto}-${slug(nom) || 'plat'}`;
  let id = base;
  for (let n = 2; (await requete('select 1 from plat where id = $1', [id])).length; n++) id = `${base}-${n}`;
  // Rang du nouveau plat : à la fin de sa catégorie (pas tout en bas du menu, après les desserts), les suivants décalés d'un cran.
  const categorie = ['entree', 'plat', 'dessert', 'fromage', 'suggestion'].includes(cat ?? '') ? cat! : 'plat';
  const [{ rang }] = await requete<{ rang: number }>(
    `select coalesce((select max(ordre) from plat where restaurant_id = $1 and categorie = $2::categorie_plat),
                     (select max(ordre) from plat where restaurant_id = $1), 0) + 1 as rang`, [resto, categorie]);
  await requete('update plat set ordre = ordre + 1 where restaurant_id = $1 and ordre >= $2', [resto, rang]);
  await requete(
    `insert into plat (id, restaurant_id, nom, nom_court, categorie, prix, prix_variantes, description_cuisine, sauce_servie_a_part, photo_url, ordre, actif, modifie_bo)
     values ($1, $2, $3, $4, $5::categorie_plat, $6, $7, $8, $9::boolean, $10,
             $11, true, now())`,
    [id, resto, nom, txt(f, 'nom_court'), categorie,
      nombre(f, 'prix'), txt(f, 'prix_variantes'), txt(f, 'description_cuisine'),
      f.get('sauce') === 'oui' ? true : f.get('sauce') === 'non' ? false : null, photo, rang]);
  await lancerPreparation(resto, [id], u.email).catch((e) => console.error('[ajout] plat', id, e));
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  // Retour sur le menu, tous les plats, en haut de la page (message de confirmation) ; le nouveau plat est mis en évidence.
  redirect(avec(`/admin/${resto}/menu`, { ajout: nom, nouveau: id }));
}

/**
 * Suggestions du moment : photo(s) ou PDF envoyés par le restaurant. Pat les lit en arrière-plan
 * (fonction lire-suggestions-background), ajoute les plats dans « Suggestions » et prépare leurs accords.
 */
export async function envoyerSuggestions(resto: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const fichiers = await Promise.all(f.getAll('suggestions').filter((x): x is File => x instanceof File && x.size > 0)
    .map(async (x) => ({ nom: x.name || 'suggestions', octets: new Uint8Array(await x.arrayBuffer()) })));
  const erreurs = verifierFichiers('menu', fichiers);
  if (erreurs.length) return { erreur: erreurs.join(' ') };
  const id = randomUUID();
  // « Renvoyer le menu » passe par la même file : menu = true (et remplacer = « Tout effacer »).
  await requete(`insert into lecture_suggestions (id, restaurant_id, remplacer, menu, demande_par) values ($1, $2, $3, $4, $5)`,
    [id, resto, f.get('remplacer') === 'on', f.get('menu') === 'on', u.email]);
  for (const [i, x] of fichiers.entries()) {
    await requete('insert into lecture_suggestions_fichier (lecture_id, nom, media_type, octets, ordre) values ($1, $2, $3, $4, $5)',
      [id, x.nom, typeReel(x.octets), Buffer.from(x.octets), i]);
  }
  await lancerFonctions('lire-suggestions-background', 1, () => traiterSuggestions(requete, {
    finAvant: Date.now() + 15 * 60 * 1000, lancer: (n) => lancerTravailleurs(n),
  }));
  revalidatePath(`/admin/${resto}/menu`);
  return { ok: f.get('menu') === 'on' ? 'Menu reçu : Pat le lit (une minute environ), puis prépare les accords des nouveaux plats.'
    : 'Photo reçue : Pat lit vos suggestions (une minute environ), puis prépare leurs accords.' };
}

const COULEURS_VIN = ['bulles', 'blanc', 'rose', 'orange', 'rouge', 'doux', 'sans_alcool'];
const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

// ───────── Carte des vins ─────────
export async function enregistrerVin(resto: string, vinId: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  // Vin reconnu dans la base de Pat : le restaurant ne change ni le producteur, ni le vin (nom, appellation, cépages,
  // catégorie) ; seulement le millésime, les prix, le stock… (Pat, super-admin, garde la main sur tout).
  const verrouille = !u.admin && (await requete(`select 1 from vin_carte v join cuvee c on c.id = v.cuvee_id
    where v.id = $1 and v.restaurant_id = $2 and v.lu_sur_carte is not null and (c.statut = 'valide' or coalesce(c.source, '') <> 'carte')`, [vinId, resto])).length > 0;
  let etiquette: string | null = null;
  const image = fichier(f, 'etiquette');
  if (image) {
    try {
      etiquette = await deposerImage(image, `${resto}/etiquettes`);
    } catch (e) {
      return { erreur: (e as Error).message };
    }
  }
  if (!verrouille) await enregistrerProducteurDuVin(resto, vinId, txt(f, 'producteur_texte'), txt(f, 'producteur_choix'));
  // Fiche par contenances : prix, disponibilité et millésime valent pour toutes les lignes du même vin.
  const parContenances = f.has('contenances_envoyees');
  if (parContenances) await enregistrerContenances(resto, vinId, f);
  if (f.has('libelle') && !verrouille) await enregistrerIntitule(resto, vinId, f);
  await requete(
    `update vin_carte set coup_de_coeur = $3,
            etiquette_url = coalesce($4, etiquette_url),
            etiquette_source = case when $4::text is not null then 'restaurant' else etiquette_source end,
            etiquette_statut = case when $4::text is not null then 'trouvee' else etiquette_statut end,
            presentation_carte_perso = $5, modifie_bo = now()
      where id = $1 and restaurant_id = $2`,
    [vinId, resto, f.get('coup_de_coeur') === 'on', etiquette, txt(f, 'presentation_carte_perso')],
  );
  // Stock (fiche ouverte depuis la page Vins) : sur la ligne principale du vin, comme dans la page Vins.
  if (f.has('stock_envoye')) {
    const entier = (k: string) => { const x = txt(f, k); const n = x == null ? null : Math.round(Number(x.replace(',', '.'))); return n != null && Number.isFinite(n) && n >= 0 ? Math.min(n, 100000) : null; };
    const achat = txt(f, 'prix_achat') == null ? null : nombre(f, 'prix_achat');
    // Prix d'achat : absent du formulaire pour un vin d'un distributeur Quid Vinum (prix de son catalogue, non modifiable).
    await requete(`update vin_carte v set stock = coalesce($3, stock), en_commande = coalesce($4, en_commande),
                          prix_achat = case when $6 and not exists (select 1 from fournisseur q where q.id = v.fournisseur_id and q.distributeur_id is not null) then $5 else prix_achat end
                    where id = $1 and restaurant_id = $2`,
      [vinId, resto, entier('stock'), entier('en_commande'), achat ?? null, f.has('prix_achat')]);
  }
  // Fournisseur (gestion des stocks) : pour le vin entier ; « nouveau » le crée avec le nom donné.
  if (f.has('fournisseur_envoye')) await choisirFournisseur(resto, await memeVin(resto, vinId), txt(f, 'fournisseur'), txt(f, 'fournisseur_nouveau'));
  // Coup de cœur : pour le vin entier (toutes ses contenances).
  await requete('update vin_carte set coup_de_coeur = $3 where restaurant_id = $2 and id = any($1)',
    [await memeVin(resto, vinId), resto, f.get('coup_de_coeur') === 'on']);
  // Bio et nature : pour le vin entier ; identiques à la base de Pat, ils la suivent (null), sinon le choix du restaurant prime.
  if (f.has('bio_nature_envoyes')) {
    await requete(
      `update vin_carte v set bio = case when $3 = coalesce(c.bio, false) then null else $3 end,
              nature = case when $4 = coalesce(c.nature, false) then null else $4 end
         from vin_carte w left join cuvee c on c.id = w.cuvee_id
        where w.id = v.id and v.restaurant_id = $2 and v.id = any($1)`,
      [await memeVin(resto, vinId), resto, f.get('bio') === 'on', f.get('nature') === 'on']);
  }
  if (!parContenances) {
    await requete(
      `update vin_carte set millesime = $3, prix = $4, prix_verre = $5, disponible = $6 where id = $1 and restaurant_id = $2`,
      [vinId, resto, txt(f, 'millesime'), nombre(f, 'prix'), nombre(f, 'prix_verre'), f.get('disponible') === 'on']);
  }
  // Couleur (catégorie de la carte : bulles, blancs… sans alcool) : pour toutes les contenances du vin.
  const couleur = txt(f, 'couleur');
  if (couleur && COULEURS_VIN.includes(couleur) && !verrouille) {
    await requete('update vin_carte set couleur = $3::couleur_vin where restaurant_id = $1 and id = any($2)', [resto, await memeVin(resto, vinId), couleur]);
  }
  // L'étiquette rejoint la cuvée dans la base de Pat ; les autres cartes qui ont cette cuvée sans photo la reprennent.
  const partagees = await partagerEtiquettes(requete, { vins: [vinId], nouvellePhoto: etiquette ? vinId : undefined })
    .catch((e) => { console.error('[etiquettes] partage', e); return 0; });
  // Ce que le restaurant a écrit complète la base de Pat (champs manquants seulement).
  await completerBase(await memeVin(resto, vinId)).catch((e) => console.error('[base] compléter', vinId, e));
  revalidatePath(partagees ? '/' : `/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  // Retour à la liste des vins, sur la couleur du vin, avec la ligne du vin mise en évidence.
  const [v] = await requete<{ libelle: string; couleur: string }>('select libelle, couleur::text from vin_carte where id = $1 and restaurant_id = $2', [vinId, resto]);
  const ok = `« ${v?.libelle ?? vinId} » enregistré.`;
  // Ouvert depuis « Vins de la base » (super-admin) : retour sur cette liste ou cette fiche.
  const base = txt(f, 'retour');
  if (base?.startsWith('/admin/super/vins')) redirect(`${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams({ vin: vinId, ok })}`);
  // Ouvert depuis la page Vins (Base des vins) : retour sur cette page.
  if (base === `/admin/${resto}/stocks`) redirect(avec(base, { vin: vinId, ok }));
  redirect(avec(`/admin/${resto}/carte`, { c: v?.couleur ?? '', vin: vinId, ok }));
}

/** Lignes du même vin (une par contenance qui a son propre prix), le vin compris. */
/**
 * « Pas mon vin » : le vin reconnu dans la base de Pat ne correspond pas à celui du restaurant. Il reprend ce qui avait été
 * lu sur sa carte (nom, producteur, appellation), perd le lien avec la base (et l'étiquette venue d'elle) et repasse
 * « En attente de validation » ; la cuvée écartée est notée pour Pat.
 */
export async function pasMonVin(resto: string, vinId: string, retour: string | null) {
  await exigerAcces(resto);
  await requete(
    `update vin_carte v set cuvee_id = null, appellation_id = null, nom_vin = null,
            libelle = coalesce(v.lu_sur_carte->>'libelle', v.libelle),
            producteur_texte = coalesce(v.lu_sur_carte->>'producteur', v.producteur_texte),
            appellation_texte = v.lu_sur_carte->>'appellation',
            etiquette_url = case when v.etiquette_source = 'cuvee' then null else v.etiquette_url end,
            etiquette_source = case when v.etiquette_source = 'cuvee' then null else v.etiquette_source end,
            lu_sur_carte = v.lu_sur_carte || jsonb_build_object('pas_mon_vin', v.cuvee_id, 'pas_mon_vin_le', now()),
            modifie_bo = now()
      where v.restaurant_id = $1 and v.id = any($2) and v.cuvee_id is not null and v.lu_sur_carte is not null`,
    [resto, await memeVin(resto, vinId)]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(avec(`/admin/${resto}/carte/${encodeURIComponent(vinId)}`, { ...(retour ? { retour } : {}), ok: 'Le vin repasse « Vérification en cours par Quid Vinum ».' }));
}

/**
 * Autre millésime d'un vin : chaque contenance du vin est copiée avec ce millésime (nouvelle ligne dans Ma cave), sans stock
 * ni commande, sur la carte (« À ma carte » coché par défaut) ; ses accords sont repris (même vin, autre année). Le vin reconnu le reste.
 */
export async function ajouterMillesime(resto: string, vinId: string, retour: string | null, f: FormData) {
  await exigerAcces(resto);
  const millesime = txt(f, 'nouveau_millesime')?.replace(/\s+/g, '').toUpperCase() ?? '';
  const vers = (params: Record<string, string>) => avec(`/admin/${resto}/carte/${encodeURIComponent(vinId)}`, { ...(retour ? { retour } : {}), ...params });
  if (!/^(\d{4}|NM)$/.test(millesime)) redirect(vers({ erreur: 'Indiquez un millésime de 4 chiffres (ex. 2022), ou NM pour un vin non millésimé.' }));
  const lignes = await memeVin(resto, vinId);
  const [v] = await requete<{ libelle: string; couleur: string }>('select libelle, couleur::text from vin_carte where id = $1 and restaurant_id = $2', [vinId, resto]);
  if (!v) redirect(vers({ erreur: 'Vin introuvable.' }));
  const deja = await requete('select 1 from vin_carte where restaurant_id = $1 and libelle = $2 and couleur::text = $3 and upper(coalesce(millesime, \'\')) = $4',
    [resto, v.libelle, v.couleur, millesime]);
  if (deja.length) redirect(vers({ erreur: `Le millésime ${millesime} de ce vin est déjà dans Ma cave.` }));
  // Toutes les colonnes du vin sont reprises, sauf celles qui font la nouvelle ligne.
  const propres = new Set(['id', 'millesime', 'stock', 'en_commande', 'disponible', 'modifie_bo']);
  const colonnes = (await requete<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'vin_carte' and is_generated = 'NEVER' order by ordinal_position`))
    .map((x) => x.c).filter((c) => !propres.has(c));
  const colonnesAccord = (await requete<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'accord' and column_name not in ('id', 'vin_id') order by ordinal_position`)).map((x) => x.c);
  const liste = colonnes.map((c) => `"${c}"`).join(', ');
  const listeAccord = colonnesAccord.map((c) => `"${c}"`).join(', ');
  const existants = new Set((await requete<{ id: string }>('select id from vin_carte where restaurant_id = $1', [resto])).map((x) => x.id));
  let principal = '';
  for (const ancien of lignes) {
    let id = `${ancien}-${millesime.toLowerCase()}`;
    for (let n = 2; existants.has(id); n++) id = `${ancien}-${millesime.toLowerCase()}-${n}`;
    existants.add(id);
    await requete(`insert into vin_carte (id, millesime, stock, en_commande, disponible, ${liste})
                   select $2, $3, 0, 0, true, ${liste} from vin_carte where id = $1 and restaurant_id = $4`, [ancien, id, millesime, resto]);
    await requete(`insert into accord (vin_id, ${listeAccord}) select $2, ${listeAccord} from accord where vin_id = $1`, [ancien, id]);
    if (ancien === vinId) principal = id;
  }
  revalidatePath(`/admin/${resto}`, 'layout');
  // Retour sur Ma cave, la nouvelle ligne mise en évidence (la page s'y place).
  redirect(`${avec(`/admin/${resto}/stocks`, { nouveau: principal || vinId })}#vin-${principal || vinId}`);
}

async function memeVin(resto: string, vinId: string) {
  const lignes = await requete<{ id: string; couleur: string; libelle: string; millesime: string | null; format: string }>(
    'select id, couleur::text, libelle, millesime, format from vin_carte where restaurant_id = $1 order by ordre, id', [resto]);
  return (grouperMemeVin(lignes, (l) => l.format).find((g) => g.some((l) => l.id === vinId)) ?? []).map((l) => l.id);
}

/**
 * Contenances cochées et leur prix, pour toutes les lignes du même vin (une par contenance, comme à la lecture de la carte).
 * - Bouteille, ½, ¼, magnum : la ligne de cette contenance reçoit le prix ; cochée sans ligne, elle est créée à partir
 *   de la bouteille (ou du vin ouvert), avec les mêmes accords ; décochée, sa ligne n'est plus proposée (rien n'est supprimé).
 * - Verre : prix au verre porté par la bouteille (ou la ligne « au verre ») ; décoché, plus de prix au verre.
 * Le millésime et « Disponible » (rupture) valent pour tout le vin.
 */
async function enregistrerContenances(resto: string, vinId: string, f: FormData) {
  const lignes = await requete<{ id: string; couleur: string; libelle: string; millesime: string | null; format: string }>(
    'select id, couleur::text, libelle, millesime, format from vin_carte where restaurant_id = $1 order by ordre, id', [resto]);
  const v = lignes.find((l) => l.id === vinId);
  if (!v) return;
  const groupe = grouperMemeVin(lignes, (l) => l.format).find((g) => g.includes(v)) ?? [v];
  const cochees = ordonner(f.getAll('contenances').filter((x): x is string => typeof x === 'string'));
  const dispo = f.get('disponible') === 'on';
  const parCode = new Map<string, (typeof groupe)[number]>();
  for (const l of groupe) if (!parCode.has(contenanceDuFormat(l.format))) parCode.set(contenanceDuFormat(l.format), l);
  const modele = parCode.get('bouteille') ?? v;
  const ids = groupe.map((l) => l.id);
  for (const c of ['bouteille', 'demi', 'quart', 'magnum'] as const) {
    const ligne = parCode.get(c);
    const coche = cochees.includes(c);
    if (ligne) {
      await requete('update vin_carte set prix = $2, disponible = $3 where id = $1', [ligne.id, nombre(f, `prix_${c}`), dispo && coche]);
    } else if (coche) {
      const id = await nouvelId(`${modele.id}-${c === 'bouteille' ? 'B' : c === 'demi' ? 'D' : c === 'quart' ? 'Q' : 'M'}`);
      // Copie de la ligne modèle (présentation, étiquette, producteur…) avec sa contenance et son prix.
      await requete(
        `insert into vin_carte select (jsonb_populate_record(null::vin_carte, to_jsonb(v) || jsonb_build_object(
            'id', $2::text, 'format', $3::text, 'prix', $4::numeric, 'prix_verre', null, 'disponible', $5::boolean))).*
           from vin_carte v where v.id = $1`, [modele.id, id, FORMATS[c], nombre(f, `prix_${c}`), dispo]);
      await copierAccords(modele.id, id);
      ids.push(id);
    }
  }
  const verre = parCode.get('verre');
  const prixVerre = cochees.includes('verre') ? nombre(f, 'prix_verre') : null;
  if (verre) {
    await requete('update vin_carte set prix_verre = $2, disponible = $3 where id = $1', [verre.id, prixVerre, dispo && cochees.includes('verre')]);
  } else {
    const porteur = parCode.get('bouteille')?.id ?? (parCode.size ? [...parCode.values()][0].id : vinId);
    await requete('update vin_carte set prix_verre = case when id = $2 then $3::numeric end where id = any($1)', [ids, porteur, prixVerre]);
  }
  await requete('update vin_carte set contenances = $3, millesime = $4 where restaurant_id = $1 and id = any($2)',
    [resto, ids, cochees, txt(f, 'millesime')]);
}

const FORMATS = { bouteille: '75 cl', demi: '37,5 cl', quart: '18,7 cl', magnum: '150 cl' } as const;

async function nouvelId(base: string) {
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}${n}`;
    const [x] = await requete('select 1 from vin_carte where id = $1', [id]);
    if (!x) return id;
  }
}

/** Les accords d'un vin valent pour ses autres contenances : recopiés sur la nouvelle ligne. */
async function copierAccords(depuis: string, vers: string) {
  const colonnes = (await requete<{ c: string }>(
    `select column_name as c from information_schema.columns
      where table_schema = 'public' and table_name = 'accord' and column_name not in ('id', 'vin_id') order by ordinal_position`)).map((x) => `"${x.c}"`);
  await requete(`insert into accord (vin_id, ${colonnes.join(', ')}) select $2, ${colonnes.join(', ')} from accord where vin_id = $1`, [depuis, vers]);
}

/**
 * Intitulé, appellation, nom du vin et cépage(s). L'intitulé vide est recomposé à partir des autres champs.
 * L'appellation est reliée au terroir de la base de Pat du même nom (accents, casse et « AOC » à part), sinon elle n'est plus reliée.
 * Les autres contenances du même vin suivent : elles restent sur la même ligne de la liste.
 */
async function enregistrerIntitule(resto: string, vinId: string, f: FormData) {
  const appellation = txt(f, 'appellation_texte');
  const ids = await memeVin(resto, vinId);
  const [v] = await requete<{ producteur: string | null; appellation_nom: string | null }>(
    `select coalesce(nullif(v.producteur_texte, ''), p.nom) as producteur, t.nom as appellation_nom
       from vin_carte v left join producteur p on p.id = v.producteur_id left join terroir t on t.id = v.appellation_id
      where v.id = $1 and v.restaurant_id = $2`, [vinId, resto]);
  if (!v) return;
  const libelle = txt(f, 'libelle')
    ?? composerIntitule({ appellation, nom: txt(f, 'nom_vin'), cepage: txt(f, 'cepages'), producteur: v.producteur });
  const memeQueAvant = appellation && v.appellation_nom && cleAppellation(appellation) === cleAppellation(v.appellation_nom);
  await requete(
    `update vin_carte set libelle = coalesce($3, libelle), appellation_texte = $4, nom_vin = $5, cepages = $6, modifie_bo = now()
      where id = any($1) and restaurant_id = $2`,
    [ids, resto, libelle || null, appellation, txt(f, 'nom_vin'), txt(f, 'cepages')]);
  if (memeQueAvant) return;
  const terroirs = appellation
    ? await requete<{ id: string; nom: string; ranking_pat: number | null }>(`select id, nom, ranking_pat from terroir where statut <> 'retire'`)
    : [];
  const t = terroirs.find((x) => cleAppellation(x.nom) === cleAppellation(appellation!));
  await requete(
    `update vin_carte set appellation_id = $3, ranking_terroir = coalesce($4, ranking_terroir) where id = any($1) and restaurant_id = $2`,
    [ids, resto, t?.id ?? null, t?.ranking_pat ?? null]);
}

/**
 * Nouveau vin ajouté par le restaurant : une ligne par contenance cochée (comme à la lecture de la carte),
 * producteur cherché dans la base de Pat, puis ses accords avec chaque plat (seulement ce vin) et sa présentation,
 * en arrière-plan. On revient sur la liste, le vin mis en évidence.
 */
/**
 * Vin choisi dans la base de Pat à l'ajout (« cuvee:<id> » ou « carte:<id d'un vin> ») : le nouveau vin est relié à
 * cette cuvée (et à son producteur s'il n'en a pas), plutôt que d'en créer une seconde sous un intitulé un peu différent.
 */
async function relierAuVinDeLaBase(resto: string, vinIds: string[], cle: string | null) {
  const [type, ref] = (cle ?? '').split(/:(.*)/s);
  if (!ref || !['cuvee', 'carte'].includes(type)) return;
  const [c] = await requete<{ id: string; producteur_id: string }>(
    type === 'cuvee' ? 'select id, producteur_id from cuvee where id = $1'
      : 'select c.id, c.producteur_id from vin_carte v join cuvee c on c.id = v.cuvee_id where v.id = $1', [ref]);
  if (!c) return;
  await requete(
    `update vin_carte set producteur_id = coalesce(producteur_id, $3), cuvee_id = $4
      where restaurant_id = $1 and id = any($2) and coalesce(producteur_id, $3) = $3`, [resto, vinIds, c.producteur_id, c.id]);
}

/**
 * Vin choisi dans la base de Pat, sans photo déposée : il reprend l'étiquette connue de la base (celle de la cuvée,
 * sinon la photo d'un vin de la même cuvée ou du vin de carte choisi), avant le partage des étiquettes.
 */
async function reprendreEtiquetteDeLaBase(resto: string, vinIds: string[], cle: string | null) {
  const [type, ref] = (cle ?? '').split(/:(.*)/s);
  if (!ref || !['cuvee', 'carte'].includes(type)) return;
  const PROPRES = ['fichier', 'wine_labs', 'restaurant'];
  // Vin rapproché d'un vin de la base qui a une étiquette validée : il la reprend, jamais une photo propre copiée d'ailleurs.
  const [validee] = await requete<{ etiquette_url: string }>(
    `select c.etiquette_url from vin_carte v join cuvee c on c.id = v.cuvee_id
      where v.restaurant_id = $1 and v.id = any($2) and c.etiquette_url is not null and c.etiquette_source is distinct from 'restaurant' limit 1`, [resto, vinIds]);
  if (validee) {
    await requete(`update vin_carte set etiquette_url = $3, etiquette_source = 'cuvee', etiquette_statut = 'trouvee'
                    where restaurant_id = $1 and id = any($2) and etiquette_url is null`, [resto, vinIds, validee.etiquette_url]);
    return;
  }
  let e: { url: string; source: string } | undefined;
  if (type === 'cuvee') {
    const [c] = await requete<{ etiquette_url: string | null }>('select etiquette_url from cuvee where id = $1', [ref]);
    if (c?.etiquette_url) e = { url: c.etiquette_url, source: 'cuvee' };
    else {
      const [v] = await requete<{ etiquette_url: string; etiquette_source: string }>(
        'select etiquette_url, etiquette_source from vin_carte where cuvee_id = $1 and etiquette_url is not null and etiquette_source = any($2) limit 1', [ref, PROPRES]);
      if (v) e = { url: v.etiquette_url, source: v.etiquette_source };
    }
  } else {
    const [v] = await requete<{ etiquette_url: string | null; etiquette_source: string | null }>('select etiquette_url, etiquette_source from vin_carte where id = $1', [ref]);
    if (v?.etiquette_url) e = { url: v.etiquette_url, source: PROPRES.includes(v.etiquette_source ?? '') ? v.etiquette_source! : 'fichier' };
  }
  if (!e) return;
  await requete(
    `update vin_carte set etiquette_url = $3, etiquette_source = $4, etiquette_statut = 'trouvee'
      where restaurant_id = $1 and id = any($2) and etiquette_url is null`, [resto, vinIds, e.url, e.source]);
}

/** Ajout d'un vin : vins de la base de Pat proches de l'intitulé tapé, pour préremplir la fiche (sans prix ni classement). */
export async function chercherDansBase(resto: string, texte: string): Promise<VinTrouve[]> {
  await exigerAcces(resto);
  return chercherVinsBase(String(texte ?? '').slice(0, 200), resto);
}

/**
 * Catalogue d'un distributeur de Quid Vinum pour l'ajout d'un vin : chaque vin décrit comme un vin trouvé dans la base
 * (fiche du vin de la base quand il y est relié), avec son offre au prix du restaurant. Jamais le prix QV ni la marge.
 */
export async function catalogueAjout(resto: string, distributeurId: string): Promise<VinTrouve[]> {
  await exigerAcces(resto);
  const vins = await requete<{ id: string; libelle: string; couleur: string | null; section: string | null; producteur: string | null; millesime: string | null;
    etiquette: string | null; cuvee_id: string | null; cuvee: string | null; appellation: string | null; cepages: string | null }>(
    `select v.id, v.libelle, coalesce(c.couleur::text, v.couleur) as couleur, coalesce(v.section, t.sous_region, t.region) as section,
            coalesce(p.nom, v.producteur_texte) as producteur, v.millesime, coalesce(v.etiquette_url, c.etiquette_url) as etiquette,
            c.id as cuvee_id, c.nom as cuvee, coalesce(c.appellation_texte, t.nom) as appellation, c.cepages
       from distributeur_vin v join distributeur d on d.id = v.distributeur_id and d.actif
       left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id and c.statut <> 'retire'
       left join terroir t on t.id = c.appellation_id
      where v.distributeur_id = $1 and v.actif and ${distributeurPermis('$2')} order by v.ordre, v.libelle`, [String(distributeurId), resto]);
  const offres = new Map((await offresDistributeurs(resto, { vins: vins.map((v) => v.id) })).map((o) => [o.id, o]));
  return vins.map((v) => {
    const o = offres.get(v.id);
    const { cuvee_id: _c, ...offre } = o ?? ({} as NonNullable<typeof o>); // eslint-disable-line @typescript-eslint/no-unused-vars
    return { cle: v.cuvee_id ? `cuvee:${v.cuvee_id}` : `distrib:${v.id}`, libelle: v.cuvee ?? v.libelle, couleur: v.couleur, section: v.section,
      appellation: v.appellation, nom_vin: null, cepages: v.cepages, producteur: v.producteur, etiquette: v.etiquette, complet: true,
      millesime: v.millesime, offres: o ? [offre] : [] };
  });
}

export async function ajouterVin(resto: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const couleur = txt(f, 'couleur');
  if (!couleur || !['bulles', 'blanc', 'rose', 'orange', 'rouge', 'doux', 'sans_alcool'].includes(couleur)) return { erreur: 'Choisissez la couleur du vin.' };
  const champs = { appellation: txt(f, 'appellation_texte'), nom: txt(f, 'nom_vin'), cepage: txt(f, 'cepages'), producteur: txt(f, 'producteur_texte') };
  const libelle = txt(f, 'libelle') ?? (composerIntitule(champs) || null);
  if (!libelle) return { erreur: 'Indiquez au moins l’appellation ou le nom du vin.' };
  // Un vin n'est qu'une fois dans vos vins (même millésime) : même vin du catalogue, même vin de la base ou même intitulé.
  const deja = await vinDejaPresent(resto, libelle, txt(f, 'millesime'), txt(f, 'distributeur_vin'), txt(f, 'base_cle'));
  if (deja) return { erreur: `« ${deja.libelle}${deja.millesime && !deja.libelle.includes(deja.millesime) ? ` ${deja.millesime}` : ''} » est déjà dans vos vins${deja.disponible ? '' : ' (pas encore sur votre carte)'} : ouvrez sa fiche depuis « Ma cave » pour changer ses contenances ou ses prix.` };
  let etiquette: string | null = null;
  const image = fichier(f, 'etiquette');
  if (image) {
    try { etiquette = await deposerImage(image, `${resto}/etiquettes`); } catch (e) { return { erreur: (e as Error).message }; }
  }
  // Première ligne : la première contenance cochée (le verre seul : une ligne « au verre »).
  const cochees = ordonner(f.getAll('contenances').filter((x): x is string => typeof x === 'string'));
  const premiere = cochees.find((c) => c !== 'verre');
  const format = premiere ? FORMATS[premiere as keyof typeof FORMATS] : 'au verre';
  const lettre = ({ bulles: 'E', blanc: 'B', rose: 'P', orange: 'O', rouge: 'R', doux: 'D', sans_alcool: 'S' } as Record<string, string>)[couleur];
  const [{ n }] = await requete<{ n: number }>('select count(*)::int as n from vin_carte where restaurant_id = $1 and couleur = $2::couleur_vin', [resto, couleur]);
  const id = await nouvelId(`${resto}-${lettre}${String(n + 1).padStart(2, '0')}`);
  await requete(
    `insert into vin_carte (id, restaurant_id, couleur, section, libelle, producteur_texte, millesime, format, prix, contenances, ordre, disponible,
                            etiquette_url, etiquette_source, etiquette_statut, modifie_bo)
     values ($1, $2, $3::couleur_vin, $4, $5, $6, $7, $8, $9, $10,
             (select coalesce(max(ordre), 0) + 1 from vin_carte where restaurant_id = $2), true,
             $11, case when $11::text is not null then 'restaurant' end, case when $11::text is not null then 'trouvee' end, now())`,
    [id, resto, couleur, txt(f, 'section'), libelle, champs.producteur, txt(f, 'millesime'), format,
      premiere ? nombre(f, `prix_${premiere}`) : null, cochees, etiquette]);
  await enregistrerProducteurDuVin(resto, id, champs.producteur, null);
  await enregistrerContenances(resto, id, f);
  await enregistrerIntitule(resto, id, f);
  const ids = await memeVin(resto, id);
  await relierAuVinDeLaBase(resto, ids, txt(f, 'base_cle'));
  if (!etiquette) await reprendreEtiquetteDeLaBase(resto, ids, txt(f, 'base_cle'));
  await partagerEtiquettes(requete, { vins: ids, nouvellePhoto: etiquette ? id : undefined }).catch((e) => console.error('[etiquettes] partage', e));
  const offre = await relierAuDistributeur(resto, ids, txt(f, 'distributeur_vin'), txt(f, 'base_cle'));
  // Vin pris dans le catalogue d'un distributeur, relié par lui à un vin de la base : il en reprend aussi l'étiquette.
  if (!etiquette && !txt(f, 'base_cle') && offre?.cuvee_id) await reprendreEtiquetteDeLaBase(resto, ids, `cuvee:${offre.cuvee_id}`);
  // Vin décrit à la main (ni vin de la base, ni vin d'un catalogue) : « En attente de validation » comme un vin lu sur la carte
  // (ce que le restaurant a saisi est gardé) ; reconnu tout de suite s'il correspond à un vin validé de la base de Pat.
  if (!txt(f, 'base_cle') && !txt(f, 'distributeur_vin')) {
    await requete(`update vin_carte set lu_sur_carte = $3::jsonb where restaurant_id = $1 and id = any($2) and lu_sur_carte is null`,
      [resto, ids, JSON.stringify({ libelle, producteur: champs.producteur, appellation: champs.appellation, millesime: txt(f, 'millesime'), manuel: true })]);
    await reconnaitreVins(requete, resto).catch((e) => console.error('[ajout] reconnaissance', id, e));
  }
  await completerBase(ids).catch((e) => console.error('[base] compléter', id, e));
  // Accords avec les plats, et présentation du vin (base de Pat, sinon recherche web) : même sans plats au menu.
  const plats = await requete<{ id: string }>('select id from plat where restaurant_id = $1 and actif order by ordre', [resto]);
  await lancerPreparation(resto, plats.map((p) => p.id), u.email, { vins: ids }).catch((e) => console.error('[ajout] vin', id, e));
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  // Retour à la base de vins ; un vin pris chez un distributeur : proposé à la commande.
  redirect(avec(`/admin/${resto}/stocks`, { ajoute: id, ...(offre ? { commander: '1' } : {}),
    ok: `« ${libelle} » ajouté : Pat prépare ses accords avec vos plats (quelques minutes).` }));
}

/** Vin déjà dans les vins du restaurant (même millésime) : le même vin d'un catalogue, de la base de Pat, ou le même intitulé. */
async function vinDejaPresent(resto: string, libelle: string, millesime: string | null, distributeurVin: string | null, baseCle: string | null) {
  const [type, ref] = (baseCle ?? '').split(/:(.*)/s);
  const [v] = await requete<{ id: string; libelle: string; millesime: string | null; disponible: boolean }>(
    `select v.id, v.libelle, v.millesime, v.disponible from vin_carte v
      where v.restaurant_id = $1 and (
            ($2::text is not null and v.distributeur_vin_id = $2)
         or (coalesce(v.millesime, '') = coalesce($5, '') and (
                lower(btrim(v.libelle)) = lower(btrim($4))
             or ($3::text is not null and v.cuvee_id = case $6 when 'cuvee' then $3 when 'carte' then (select x.cuvee_id from vin_carte x where x.id = $3) end))))
      order by v.disponible desc limit 1`,
    [resto, distributeurVin, ref || null, libelle, millesime, type]);
  return v ?? null;
}

/** Vin pris dans le catalogue d'un distributeur de Quid Vinum : rattaché au distributeur, et relié au vin de la base s'il l'est. */
async function relierAuDistributeur(resto: string, vinIds: string[], distributeurVin: string | null, baseCle: string | null) {
  if (!distributeurVin) return null;
  const o = await rattacherAuDistributeur(resto, vinIds, distributeurVin);
  if (o && !baseCle && o.cuvee_id) await relierAuVinDeLaBase(resto, vinIds, `cuvee:${o.cuvee_id}`);
  return o;
}

/** Étiquettes manquantes de la carte : demandées à Wine Labs (une par cuvée), réservé au super-admin (crédits). */
export async function chercherEtiquettes(resto: string) {
  await exigerAdmin();
  let n = 0;
  try {
    n = await chercherEtiquettesManquantes(resto, { relancer: true });
  } catch (e) {
    redirect(avec(`/admin/${resto}/carte`, { erreur: (e as Error).message }));
  }
  revalidatePath(`/admin/${resto}/carte`);
  redirect(avec(`/admin/${resto}/carte`, n ? { ok: `${n} étiquette(s) demandée(s) à Wine Labs.` } : { erreur: 'Aucune étiquette à demander (déjà en recherche, introuvables ou partagées par la base).' }));
}

/**
 * Producteur d'un vin.
 * - choix = id d'un producteur de la base : le vin y est relié et reprend son ranking.
 * - choix = « nouveau » : le nom saisi devient un producteur proposé à Pat (ranking 3), relié au vin.
 * - nom saisi ou changé sans choix : recherche dans la base. Un seul nom correspondant → relié ;
 *   aucun nom proche → nouveau producteur proposé (ranking 3) ; des noms proches → ils sont proposés au choix.
 * - nom vidé : le vin n'est plus relié (« Producteur à préciser »).
 */
async function enregistrerProducteurDuVin(resto: string, vinId: string, nom: string | null, choix: string | null) {
  const [v] = await requete<{ producteur_id: string | null; producteur_texte: string | null; pays: string | null; section: string | null; couleur: string }>(
    'select producteur_id, producteur_texte, pays, section, couleur::text from vin_carte where id = $1 and restaurant_id = $2', [vinId, resto]);
  if (!v) return;
  // Le producteur vaut pour toutes les contenances du vin (verre, bouteille, magnum… : lignes séparées de la carte).
  const ids = await memeVin(resto, vinId);
  const lignes = ids.length ? ids : [vinId];
  const relier = async (id: string, texte: string | null) => {
    const [p] = await requete<{ nom: string; ranking_pat: number | null }>(`select nom, ranking_pat from producteur where id = $1 and statut <> 'retire'`, [id]);
    if (!p) return;
    await requete(
      `update vin_carte set producteur_id = $3, producteur_texte = $4, ranking_producteur = coalesce($5, ranking_producteur)
        where id = any($1) and restaurant_id = $2`,
      [lignes, resto, id, texte ?? p.nom, p.ranking_pat],
    );
  };
  const proposer = async (texte: string) => {
    const base = `bo-prod-${texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}`;
    const [deja] = await requete<{ id: string }>(`select id from producteur where id = $1 or (statut = 'propose' and lower(nom) = lower($2))`, [base, texte]);
    const id = deja?.id ?? base;
    if (!deja) {
      await requete(
        `insert into producteur (id, nom, pays, region, couleurs, ranking_pat, statut, source, a_verifier)
         values ($1, $2, $3, $4, $5, 3, 'propose', $6, 'Ajouté depuis le back-office : fiche à compléter par Pat')`,
        [id, texte, v.pays, v.section, [v.couleur], `back-office ${resto} (${vinId})`],
      );
    }
    await requete(
      `update vin_carte set producteur_id = $3, producteur_texte = $4, ranking_producteur = 3 where id = any($1) and restaurant_id = $2`,
      [lignes, resto, id, texte],
    );
  };

  if (choix === 'nouveau' && nom) return proposer(nom);
  if (choix && choix !== 'nouveau' && choix !== v.producteur_id) return relier(choix, nom);
  if (!nom) {
    await requete('update vin_carte set producteur_id = null, producteur_texte = null where id = any($1) and restaurant_id = $2', [lignes, resto]);
    return;
  }
  // Inchangé : les autres contenances qui n'avaient pas encore ce producteur le reçoivent aussi.
  if (nom === v.producteur_texte && v.producteur_id) return relier(v.producteur_id, nom);
  // Nom saisi ou changé : recherche dans la base de Pat.
  const suggestions = await suggestionsProducteurs(nom, 5);
  const exact = suggestions.filter((p) => p.nom.toLowerCase() === nom.toLowerCase());
  if (exact.length === 1) return relier(exact[0].id, nom);
  if (!suggestions.length) return proposer(nom);
  // Des noms proches existent : le restaurant choisit (le vin n'est relié qu'après son choix).
  await requete('update vin_carte set producteur_id = null, producteur_texte = $3 where id = any($1) and restaurant_id = $2', [lignes, resto, nom]);
}

// ───────── Accords ─────────
export async function changerNote(resto: string, platId: string, vinId: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const note = Number(f.get('note'));
  if (note >= 1 && note <= 5) {
    await requete(
      `update accord set note = $4, origine = 'sommelier', modifie_par = $5, calcule_le = now()
        where restaurant_id = $1 and plat_id = $2 and vin_id = $3`,
      [resto, platId, vinId, note, u.email],
    );
  }
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: 'Note enregistrée.' };
}

/**
 * Commentaire d'accord réécrit par le restaurant : remplace celui de Pat chez le client et n'est plus régénéré.
 * Texte vide : le commentaire redevient celui de Pat (réécrit à la prochaine régénération).
 */
export async function modifierCommentaire(resto: string, platId: string, vinId: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const texte = (txt(f, 'commentaire') ?? '').replace(/\s+/g, ' ').slice(0, 400) || null;
  await requete(
    `update accord set commentaire_sommelier = $4, explication = coalesce($4, explication), modifie_par = $5
      where restaurant_id = $1 and plat_id = $2 and vin_id = $3`,
    [resto, platId, vinId, texte, u.email],
  );
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: texte ? 'Commentaire enregistré.' : 'Commentaire de Pat rétabli.' };
}

export async function validerPlat(resto: string, platId: string): Promise<Retour> {
  const u = await exigerAcces(resto);
  await requete(
    `update accord set statut = 'valide', valide_le = now(), modifie_par = coalesce(modifie_par, $3)
      where restaurant_id = $1 and plat_id = $2 and statut = 'propose'`, [resto, platId, u.email]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: 'Accords du plat validés.' };
}

export async function validerTout(resto: string) {
  const u = await exigerAcces(resto);
  await requete(
    `update accord set statut = 'valide', valide_le = now(), modifie_par = coalesce(modifie_par, $2)
      where restaurant_id = $1 and statut = 'propose'`, [resto, u.email]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(`/admin/${resto}/accords`);
}

// ───────── Régénération des accords par Pat ─────────
/**
 * Lance le traitement de la file : fonctions Netlify d'arrière-plan (PLATS_EN_PARALLELE au plus) ;
 * hors Netlify (développement local), le serveur traite la file lui-même, sans faire attendre la page.
 */
async function lancerFonctions(fonction: string, nombre: number, surPlace: () => Promise<unknown>) {
  const h = await headers();
  const origine = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const appels = await Promise.all(Array.from({ length: Math.min(PLATS_EN_PARALLELE, nombre) }, () =>
    fetch(`${origine}/.netlify/functions/${fonction}`, { method: 'POST' }).then((r) => r.status).catch(() => 0)));
  if (!appels.some((s) => s === 202 || s === 200)) void surPlace().catch((e) => console.error(`[${fonction}]`, e));
}

async function lancerTravailleurs(nombre: number) {
  await lancerFonctions('generer-accords-background', nombre, async () => travaillerEnParallele(requete, nombre, 'accords'));
}

async function regenerer(resto: string, platIds: string[], retour: Record<string, string>) {
  const u = await exigerAcces(resto);
  if (!process.env.ANTHROPIC_API_KEY) redirect(avec(`/admin/${resto}/accords`, { ...retour, erreur: 'Pat ne peut pas travailler pour le moment : contactez Quid Vinum.' }));
  const { crees } = await creerLot(requete, resto, platIds, u.email);
  if (crees) await lancerTravailleurs(crees);
  revalidatePath(`/admin/${resto}/accords`);
  redirect(avec(`/admin/${resto}/accords`, { ...retour, regeneration: crees ? '1' : 'deja' }));
}

/**
 * « Régénérer tous les accords » sans recharger la page : la file est créée et les travailleurs lancés ;
 * le bloc d'avancement (RegenerationAccords) suit la régénération et rafraîchit la page une fois à la fin.
 */
export async function lancerRegenerationTout(resto: string): Promise<Retour> {
  const u = await exigerAcces(resto);
  if (!process.env.ANTHROPIC_API_KEY) return { erreur: 'Pat ne peut pas travailler pour le moment : contactez Quid Vinum.' };
  const plats = await requete<{ id: string }>('select id from plat where restaurant_id = $1 and actif order by ordre', [resto]);
  const { crees } = await creerLot(requete, resto, plats.map((p) => p.id), u.email);
  if (crees) await lancerTravailleurs(crees);
  return crees ? { ok: 'Pat refait les accords (quelques minutes).' } : { ok: 'Pat refait déjà les accords.' };
}

export async function regenererTout(resto: string) {
  await exigerAcces(resto);
  const plats = await requete<{ id: string }>('select id from plat where restaurant_id = $1 and actif order by ordre', [resto]);
  await regenerer(resto, plats.map((p) => p.id), {});
}

/** Seulement les plats actifs qui n'ont encore aucun accord (génération en échec ou jamais faite). */
export async function relancerPlatsSansAccord(resto: string) {
  await exigerAcces(resto);
  const plats = await requete<{ id: string }>(
    `select pl.id from plat pl where pl.restaurant_id = $1 and pl.actif
        and not exists (select 1 from accord a where a.plat_id = pl.id) order by pl.ordre`, [resto]);
  await regenerer(resto, plats.map((p) => p.id), {});
}

// ───────── Carte imprimée ─────────
/**
 * Bouton « Imprimer la carte » : Pat écrit d'abord les présentations qui manquent (en arrière-plan, une tâche par couleur),
 * la page d'attente ouvre ensuite le menu d'impression. S'il ne manque rien, on y va directement.
 * Renvoie l'adresse à ouvrir (dans un nouvel onglet, par le bouton BoutonCarteImprimee).
 */
export async function preparerImpression(resto: string): Promise<string> {
  const u = await exigerAcces(resto);
  const imprimer = `/admin/${resto}/carte/imprimer`;
  if (!process.env.ANTHROPIC_API_KEY) return imprimer;
  const manquantes = await presentationsManquantes(requete, resto);
  const crees = manquantes.length ? await creerLotPresentations(requete, resto, manquantes.map((m) => m.couleur), u.email) : 0;
  if (crees) await lancerFonctions('generer-presentations-background', crees, () => travaillerPresentations(requete, { finAvant: Date.now() + 60 * 60 * 1000 }));
  if (!crees && !(await preparationEnCours(requete, resto))) return imprimer;
  return `/admin/${resto}/carte/preparer`;
}

/**
 * « Pat réécrit ses présentations » : toutes celles de Pat (pas celles corrigées par le restaurant) sont refaites, avec les plats
 * du menu ; la page d'attente ouvre ensuite la carte à imprimer.
 */
export async function reecrirePresentations(resto: string) {
  await exigerAcces(resto);
  if (!process.env.ANTHROPIC_API_KEY) redirect(`/admin/${resto}/supports?erreur=${encodeURIComponent('Pat ne peut pas travailler pour le moment : contactez Quid Vinum.')}`);
  await requete(`update vin_carte set presentation_carte = null where restaurant_id = $1 and disponible and presentation_carte_perso is null`, [resto]);
  redirect(await preparerImpression(resto));
}

/** Relecture d'une présentation (rubrique Supports) : le texte du restaurant prime et n'est jamais régénéré ; vide = celle de Pat. */
export async function enregistrerPresentation(resto: string, vinId: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  const texte = (txt(f, 'presentation') ?? '').replace(/\s+/g, ' ').slice(0, 600) || null;
  await requete(`update vin_carte set presentation_carte_perso = $3 where restaurant_id = $1 and id = $2`, [resto, vinId, texte]);
  revalidatePath(`/admin/${resto}/supports`);
  return { ok: texte ? 'Présentation enregistrée.' : 'Présentation de Pat rétablie.' };
}

/** « Autre proposition » : Pat réécrit la présentation de ce vin (en voyant celles des autres vins de la même couleur). */
export async function autrePresentation(resto: string, vinId: string) {
  await exigerAcces(resto);
  const retour = `/admin/${resto}/supports`;
  if (!process.env.ANTHROPIC_API_KEY) redirect(`${retour}?erreur=${encodeURIComponent('Pat ne peut pas travailler pour le moment : contactez Quid Vinum.')}#${vinId}`);
  // Le vin est repris même si le restaurant avait corrigé son texte : il demande explicitement une nouvelle proposition.
  const [vin] = await requete<VinPresentation>(SQL_VINS_A_PRESENTER.replace('and v.presentation_carte_perso is null', '') + ' and v.id = $2', [resto, vinId]);
  const [r] = await requete<{ nom: string }>('select nom from restaurant where id = $1', [resto]);
  if (!vin || !r) redirect(retour);
  const existants = await requete<{ couleur: string; texte: string }>(
    `select couleur::text as couleur, coalesce(presentation_carte_perso, presentation_carte) as texte from vin_carte
      where restaurant_id = $1 and couleur::text = $2 and disponible and id <> $3 and coalesce(presentation_carte_perso, presentation_carte) is not null`,
    [resto, vin.couleur, vinId]);
  const [actuel] = await requete<{ texte: string | null }>(`select coalesce(presentation_carte_perso, presentation_carte) as texte from vin_carte where id = $1`, [vinId]);
  let erreur: string | null = null;
  try {
    // L'ancien texte est montré au modèle comme « déjà écrit » : la proposition sera différente.
    const textes = await genererPresentations([vin], r.nom, clientClaude({ maxRetries: 3, suivi: { poste: 'présentations', restaurant: resto } }), modeleAccords(),
      { existants: [...existants, ...(actuel?.texte ? [{ couleur: vin.couleur, texte: actuel.texte }] : [])] });
    if (textes[vinId]) {
      await requete(`update vin_carte set presentation_carte = $3, presentation_carte_perso = null where restaurant_id = $1 and id = $2`, [resto, vinId, textes[vinId]]);
    } else erreur = 'Pat n’a pas trouvé de proposition valide : réessayez, ou écrivez le texte vous-même.';
  } catch (e) {
    console.error('[presentation]', e);
    erreur = 'Pat n’a pas pu écrire de proposition pour le moment : réessayez dans un instant.';
  }
  revalidatePath(retour);
  redirect(erreur ? `${retour}?erreur=${encodeURIComponent(erreur)}#${vinId}` : `${retour}?nouvelle=${encodeURIComponent(vinId)}#${vinId}`);
}

// ───────── Règles ─────────
export async function enregistrerReglages(resto: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  // Ajustements = écarts avec les règles de Pat en service (une valeur égale suit les futures versions de Pat).
  const base = await parametresEnService(requete);
  const diff: Partial<Reglages> = {};
  for (const k of Object.keys(base) as (keyof Reglages)[]) {
    if (REGLAGES_INTERNES.includes(k)) continue;
    const pat = base[k];
    if (typeof pat === 'boolean') {
      const v = f.get(k) === 'on';
      if (v !== pat) (diff[k] as boolean) = v;
    } else {
      const v = nombre(f, k);
      if (v !== null && v !== pat) (diff[k] as number) = v;
    }
  }
  if ((diff.premiers ?? base.premiers) > (diff.maximum ?? base.maximum)) diff.maximum = diff.premiers;
  await requete('update restaurant set reglages_selection = $2 where id = $1', [resto, JSON.stringify(diff)]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: 'Réglages enregistrés.' };
}

export async function retablirReglage(resto: string, cle: string) {
  await exigerAcces(resto);
  await requete(`update restaurant set reglages_selection = reglages_selection - $2 where id = $1`, [resto, cle]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(`/admin/${resto}/regles`);
}

export async function retablirTout(resto: string) {
  await exigerAcces(resto);
  await requete(`update restaurant set reglages_selection = '{}' where id = $1`, [resto]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(`/admin/${resto}/regles`);
}

export async function retirerVin(resto: string, f: FormData) {
  await exigerAcces(resto);
  const vin = txt(f, 'vin');
  if (vin) {
    const [v] = await requete<{ libelle: string }>('select libelle from vin_carte where id = $1 and restaurant_id = $2', [vin, resto]);
    if (v) {
      await requete(
        `insert into regle_sommelier (id, restaurant_id, type, portee, cible, texte, date_fin, actif)
         values ($1, $2, 'exclure', 'vin', $3, $4, $5, true) on conflict (id) do update set actif = true, date_fin = excluded.date_fin`,
        [`${resto}-bo-exclure-${vin.toLowerCase()}`, resto, vin, `Ne plus proposer ${v.libelle}`, txt(f, 'jusqua')],
      );
    }
  }
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(`/admin/${resto}/regles`);
}

/**
 * Supprime un vin de la carte (et ses accords). Pour une simple rupture, « Disponible » suffit : le vin revient
 * quand on recoche. La suppression est définitive ; la cuvée et son étiquette restent dans la base de Pat.
 */
/** Plat retiré définitivement du menu : ses accords, son profil et ses règles partent avec lui. */
export async function supprimerPlat(resto: string, platId: string) {
  await exigerAcces(resto);
  const [p] = await requete<{ nom: string; categorie: string }>('select nom, categorie::text from plat where id = $1 and restaurant_id = $2', [platId, resto]);
  if (!p) redirect(`/admin/${resto}/menu`);
  await requete(`delete from regle_sommelier where restaurant_id = $1 and portee = 'plat' and cible = $2`, [resto, platId]);
  await requete('delete from plat where id = $1 and restaurant_id = $2', [platId, resto]); // accords supprimés avec lui
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(avec(`/admin/${resto}/menu`, { supprime: p.nom }));
}

type PlanCarte = { rubrique: string; vins: string[][] }[];

/**
 * Applique l'organisation d'une couleur : `plan` = [{ rubrique, vins: [[ids des lignes d'un vin], …] }, …] dans l'ordre affiché.
 * Les numéros d'ordre déjà utilisés par ces vins sont redistribués : les autres couleurs ne bougent pas.
 */
async function appliquerPlan(resto: string, couleur: string, plan: PlanCarte) {
  const lignes = await requete<{ id: string; ordre: number }>(
    'select id, ordre from vin_carte where restaurant_id = $1 and couleur::text = $2 order by ordre, id', [resto, couleur]);
  const connus = new Set(lignes.map((l) => l.id));
  const ids: string[] = [];
  const rubriques: (string | null)[] = [];
  for (const r of plan) {
    const nom = typeof r.rubrique === 'string' ? r.rubrique.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    for (const vin of Array.isArray(r.vins) ? r.vins : []) {
      for (const id of Array.isArray(vin) ? vin : []) {
        if (typeof id !== 'string' || !connus.has(id) || ids.includes(id)) continue;
        ids.push(id);
        rubriques.push(nom || null);
      }
    }
  }
  // Vins oubliés par le plan (ajoutés entre-temps) : gardés à la fin, sans changer leur rubrique.
  const reste = lignes.filter((l) => !ids.includes(l.id)).map((l) => l.id);
  const ordres = lignes.map((l) => l.ordre).sort((a, b) => a - b);
  await requete(
    `update vin_carte v set ordre = n.ordre, section = case when n.garder then v.section else n.section end
       from unnest($2::text[], $3::int[], $4::text[], $5::boolean[]) as n(id, ordre, section, garder)
      where v.id = n.id and v.restaurant_id = $1`,
    [resto, [...ids, ...reste], ordres.slice(0, ids.length + reste.length), [...rubriques, ...reste.map(() => null)],
      [...ids.map(() => false), ...reste.map(() => true)]]);
  revalidatePath(`/admin/${resto}/carte`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
}

/** Carte des vins (glisser-déposer d'une ligne) : enregistre l'ordre d'une couleur sans changer de page. */
export async function enregistrerOrdreCarte(resto: string, couleur: string, plan: PlanCarte): Promise<{ ok: boolean }> {
  await exigerAcces(resto);
  if (!Array.isArray(plan)) return { ok: false };
  await appliquerPlan(resto, couleur, plan);
  return { ok: true };
}

/** Carte des vins : catégories spéciales de l'app cochées par le restaurant (coups de cœur, nature, bio, au verre). */
export async function changerCategoriesCarte(resto: string, categories: string[]): Promise<{ ok: boolean }> {
  await exigerAcces(resto);
  const ok = (Array.isArray(categories) ? categories : []).map(String).filter((c) => ['frigo', 'coups_de_coeur', 'nature', 'bio', 'au_verre'].includes(c));
  await requete('update restaurant set categories_carte = $2, modifie_bo = now() where id = $1', [resto, [...new Set(ok)]]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: true };
}

/**
 * depuisVins : supprimé depuis la page Vins (Base des vins) ou sa fiche : le vin entier (toutes ses contenances),
 * retour sur la page Vins. Sinon (carte des vins) : cette ligne de la carte.
 */
export async function supprimerVin(resto: string, vinId: string, depuisVins = false) {
  await exigerAcces(resto);
  const [v] = await requete<{ libelle: string; couleur: string }>('select libelle, couleur::text from vin_carte where id = $1 and restaurant_id = $2', [vinId, resto]);
  const liste = depuisVins ? `/admin/${resto}/stocks` : `/admin/${resto}/carte`;
  if (!v) redirect(avec(liste, { erreur: 'Vin introuvable.' }));
  const ids = depuisVins ? await memeVin(resto, vinId) : [vinId];
  await requete(`delete from regle_sommelier where restaurant_id = $1 and portee = 'vin' and cible = any($2)`, [resto, ids]);
  await requete('delete from vin_carte where id = any($1) and restaurant_id = $2', [ids, resto]); // accords supprimés avec lui
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(depuisVins ? avec(liste, { ok: `« ${v.libelle} » a été supprimé de vos vins et de la carte.` })
    : avec(liste, { c: v.couleur, ok: `« ${v.libelle} » a été supprimé de la carte.` }));
}

export async function remettreVin(resto: string, id: string) {
  await exigerAcces(resto);
  await requete(`delete from regle_sommelier where id = $1 and restaurant_id = $2 and id like '%-bo-%'`, [id, resto]);
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  redirect(`/admin/${resto}/regles`);
}

// ───────── Apparence ─────────
function claire(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const m = (x: number) => Math.round(x + (255 - x) * 0.93).toString(16).padStart(2, '0');
  return `#${m((n >> 16) & 255)}${m((n >> 8) & 255)}${m(n & 255)}`.toUpperCase();
}

export async function enregistrerApparence(resto: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  const couleur = txt(f, 'couleur');
  if (!couleur || !/^#[0-9a-f]{6}$/i.test(couleur)) return { erreur: 'Couleur invalide : utilisez un code comme #BA4037.' };
  let logo: string | null = null;
  let logoFonce: string | null = null;
  let ratio: number | null = null;
  let ratioFonce: number | null = null;
  try {
    const l = fichier(f, 'logo');
    if (l) ({ url: logo, ratio } = await deposerLogo(l, `${resto}/logo`)); // marges vides retirées, proportions mesurées
    const lf = fichier(f, 'logo_fonce');
    if (lf) ({ url: logoFonce, ratio: ratioFonce } = await deposerLogo(lf, `${resto}/logo`));
  } catch (e) {
    return { erreur: (e as Error).message };
  }
  const accroche = [txt(f, 'accroche1'), txt(f, 'accroche2')].filter(Boolean).join('|') || null;
  await requete(
    `update restaurant set couleur = $2, couleur_claire = $3, accroche = $4, logo_url = coalesce($5, logo_url),
            logo_fonce_url = coalesce($6, logo_fonce_url), logo_ratio = case when $5::text is not null then $7 else logo_ratio end,
            logo_fonce_ratio = case when $6::text is not null then $8 else logo_fonce_ratio end, logo_choix = $9,
            page_accueil = coalesce($10, page_accueil), demander_pat = coalesce($11, demander_pat),
            titre_carte = case when $12 then $13 else titre_carte end, question_carte = case when $12 then $14 else question_carte end, modifie_bo = now()
      where id = $1`,
    [resto, couleur.toUpperCase(), claire(couleur), accroche, logo, logoFonce, ratio, ratioFonce,
      ['clair', 'fonce'].includes(txt(f, 'logo_choix') ?? '') ? txt(f, 'logo_choix') : null,
      ['menu', 'carte', 'carte_seule'].includes(txt(f, 'page_accueil') ?? '') ? txt(f, 'page_accueil') : null,
      // Barre « Demandez à Pat… » : la case n'est envoyée que cochée (champ témoin demander_pat_envoye).
      f.has('demander_pat_envoye') ? f.get('demander_pat') === 'on' : null,
      f.has('titre_carte'), txt(f, 'titre_carte')?.slice(0, 40) ?? null, txt(f, 'question_carte')?.slice(0, 60) ?? null],
  );
  // Logo unique (Apparence) : un nouveau logo remplace aussi l'ancienne version foncée, et c'est lui qui s'affiche partout.
  if (logo && f.get('logo_unique') === '1') {
    await requete(`update restaurant set logo_fonce_url = null, logo_fonce_ratio = null, logo_choix = 'clair' where id = $1`, [resto]);
  }
  // Mise en page de l'app des clients : Crème et courbes (par défaut), Classique ou Sombre.
  const mise = txt(f, 'design_app');
  if (mise && ['creme', 'classique', 'sombre', 'bento', 'brut', 'edito', 'relief', 'greige', 'ardoise'].includes(mise)) await requete('update restaurant set design_app = $2 where id = $1', [resto, mise]);
  // Couleur des impressions : vide = automatique.
  if (f.has('couleur_impression_envoyee')) {
    const ci = txt(f, 'couleur_impression');
    await requete('update restaurant set couleur_impression = $2 where id = $1', [resto, ci && /^#[0-9a-f]{6}$/i.test(ci) ? ci.toUpperCase() : null]);
  }
  revalidatePath(`/admin/${resto}`, 'layout');
  revalidatePath(`/${resto}`, 'layout');
  return { ok: 'Apparence enregistrée : l’app de vos clients est à jour.' };
}

// ───────── Centre d'impression ─────────
/** Logo des impressions (vide : celui de l'app), couleur des impressions et design de la carte des vins imprimée. */
export async function enregistrerImpression(resto: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  try {
    const l = fichier(f, 'logo_impression');
    if (l) {
      const { url } = await deposerLogo(l, `${resto}/logo`);
      await requete('update restaurant set logo_impression_url = $2 where id = $1', [resto, url]);
    } else if (f.get('logo_impression_retirer') === '1') {
      await requete('update restaurant set logo_impression_url = null where id = $1', [resto]);
    }
  } catch (e) {
    return { erreur: (e as Error).message };
  }
  if (f.has('couleur_impression_envoyee')) {
    const ci = txt(f, 'couleur_impression');
    await requete('update restaurant set couleur_impression = $2 where id = $1', [resto, ci && /^#[0-9a-f]{6}$/i.test(ci) ? ci.toUpperCase() : null]);
  }
  const design = txt(f, 'design_impression');
  if (design && estDesignCarte(design)) await requete('update restaurant set design_impression = $2 where id = $1', [resto, design]);
  revalidatePath(`/admin/${resto}`, 'layout');
  return { ok: 'Enregistré : vos impressions sont à jour.' };
}

// ───────── Accès ─────────
/**
 * Nouvel accès à l'espace du restaurant. Sans mot de passe : une invitation part par e-mail (la personne choisit le sien en
 * cliquant sur le lien). Avec un mot de passe : le compte est prêt tout de suite, à communiquer soi-même (aucun e-mail).
 * Un compte qui existe déjà (autre restaurant) est simplement relié à celui-ci.
 */
export async function creerAcces(resto: string, f: FormData) {
  await exigerAcces(resto);
  const email = (txt(f, 'email') ?? '').toLowerCase();
  const mdp = String(f.get('mdp') ?? '');
  // Utilisateurs : dans Paramètres du restaurant.
  const retour = (m: Record<string, string>) => redirect(`${avec(`/admin/${resto}/parametres`, m)}#utilisateurs`);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) retour({ erreur: 'Adresse e-mail invalide.' });
  if (mdp && mdp.length < MDP_MINIMUM) retour({ erreur: `Mot de passe : ${MDP_MINIMUM} caractères minimum.` });
  if (mdp && mdp !== f.get('mdp2')) retour({ erreur: 'Les deux mots de passe sont différents.' });

  const { id, existait } = await creerCompte(email, mdp || null);
  await requete(`insert into acces_restaurant (user_id, email, restaurant_id) values ($1, $2, $3) on conflict do nothing`, [id, email, resto]);
  revalidatePath(`/admin/${resto}`, 'layout');
  // Compte existant avec un mot de passe (autre restaurant) : simplement relié à celui-ci, sans toucher à son mot de passe.
  // Compte existant sans mot de passe (invitation jamais partie, ou jamais ouverte) : traité comme un nouveau compte.
  const sansMotDePasse = existait && !(await trouverCompte(email))?.aMotDePasse;
  if (existait && !sansMotDePasse) retour({ ok: `${email} avait déjà un compte : il a maintenant accès à ce restaurant, avec son mot de passe habituel.` });
  if (mdp) {
    if (sansMotDePasse) await definirMotDePasse(id, mdp);
    retour({ ok: `Utilisateur ${email} ajouté : communiquez-lui son mot de passe.` });
  }
  const r = await inviter(id, email, await emailsCoupes(resto));
  retour(r.envoye ? { ok: `Invitation envoyée à ${email} : la personne choisit son mot de passe en cliquant sur le lien reçu.` }
    : { ok: `Utilisateur ${email} invité. ${r.erreur ? r.erreur.replace(/\.$/, '') : 'L’envoi d’e-mails n’est pas encore activé'} ; transmettez-lui ce lien (valable 7 jours) pour choisir son mot de passe.`, lien: r.lien });
}

export async function retirerAcces(resto: string, userId: string) {
  await exigerAcces(resto);
  await requete('delete from acces_restaurant where restaurant_id = $1 and user_id = $2', [resto, userId]);
  revalidatePath(`/admin/${resto}`, 'layout');
  redirect(`/admin/${resto}/parametres#utilisateurs`);
}

// ───────── Base de Pat (administrateur) ─────────

/** Fiche du vin : Pat écrit la présentation des vins de la carte qui n'en ont pas (base de Pat, sinon recherche web). */
export async function ecrirePresentations(resto: string, vinId: string, retour: string | null) {
  const u = await exigerAcces(resto);
  await lancerPreparation(resto, [], u.email).catch((e) => console.error('[présentation]', e));
  revalidatePath(`/admin/${resto}`, 'layout');
  redirect(`/admin/${resto}/carte/${encodeURIComponent(vinId)}?${new URLSearchParams({ ...(retour ? { retour } : {}), presentation: 'en_cours' })}`);
}

/** Avis de Quid Vinum fermé par le restaurant (« Compris ») : il ne s'affiche plus. */
export async function fermerAvis(resto: string, id: string) {
  await exigerAcces(resto);
  await requete('update avis_restaurant set lu_le = now() where id = $1 and restaurant_id = $2 and lu_le is null', [id, resto]);
  revalidatePath(`/admin/${resto}`, 'layout');
}

/**
 * Carte des vins (liste) : le prix de vente d'une contenance, changé directement dans le tableau.
 * Même règle que la fiche du vin : bouteille, ½, ¼, magnum sur la ligne de cette contenance ; le verre sur la ligne
 * « au verre », sinon porté par la bouteille. Champ vidé : plus de prix pour cette contenance.
 */
export async function changerPrixCarte(resto: string, vinId: string, code: string, valeur: string): Promise<{ ok: boolean; erreur?: string }> {
  await exigerAcces(resto);
  const brut = valeur.replace(/\s|€/g, '').replace(',', '.');
  const prix = brut === '' ? null : Number(brut);
  if (prix !== null && (!Number.isFinite(prix) || prix < 0 || prix >= 100000)) return { ok: false, erreur: 'Prix illisible : écrivez par exemple 24,50.' };
  const p = prix === null ? null : Math.round(prix * 100) / 100;
  const lignes = await requete<{ id: string; couleur: string; libelle: string; millesime: string | null; format: string }>(
    'select id, couleur::text, libelle, millesime, format from vin_carte where restaurant_id = $1 order by ordre, id', [resto]);
  const v = lignes.find((l) => l.id === vinId);
  if (!v) return { ok: false, erreur: 'Vin introuvable.' };
  const groupe = grouperMemeVin(lignes, (l) => l.format).find((g) => g.includes(v)) ?? [v];
  const ligneDe = (c: string) => groupe.find((l) => contenanceDuFormat(l.format) === c);
  if (code === 'verre') {
    const verre = ligneDe('verre');
    if (verre) await requete('update vin_carte set prix_verre = $2 where id = $1', [verre.id, p]);
    else {
      const porteur = (ligneDe('bouteille') ?? groupe[0]).id;
      await requete('update vin_carte set prix_verre = case when id = $2 then $3::numeric end where id = any($1)', [groupe.map((l) => l.id), porteur, p]);
    }
  } else if (['bouteille', 'demi', 'quart', 'magnum'].includes(code)) {
    const ligne = ligneDe(code);
    if (!ligne) return { ok: false, erreur: 'Cette contenance se règle dans la fiche du vin.' };
    await requete('update vin_carte set prix = $2 where id = $1', [ligne.id, p]);
  } else return { ok: false, erreur: 'Contenance inconnue.' };
  revalidatePath(`/${resto}`, 'layout'); // l'app des clients
  revalidatePath(`/admin/${resto}/carte`);
  return { ok: true };
}

/** Centre d'impression : la couleur des impressions, enregistrée dès qu'on la change (les aperçus suivent). Vide : automatique. */
export async function changerCouleurImpression(resto: string, valeur: string): Promise<{ ok: boolean }> {
  await exigerAcces(resto);
  const v = valeur.trim();
  if (v && !/^#[0-9a-f]{6}$/i.test(v)) return { ok: false };
  await requete('update restaurant set couleur_impression = $2 where id = $1', [resto, v ? v.toUpperCase() : null]);
  revalidatePath(`/admin/${resto}/impression`);
  return { ok: true };
}
