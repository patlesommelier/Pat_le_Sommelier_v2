'use server';
// Boutique LVQNEP pour les particuliers : inscription (accès validé par Pat), connexion, demande de commande.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requete } from '@/lib/db';
import { envoyerEmail } from '@/lib/email';
import { adressePour } from '@/lib/domaines';
import { MDP_MINIMUM, compteConnecte, creerCompte, definirMotDePasse, fermerSession, motDePasseOublie, ouvrirSession, trouverCompte, verifierIdentifiants } from '@/lib/comptes/comptes';
import { referenceCommande } from '@/lib/bon-commande';
import { bonBoutique, catalogueBoutique, clientConnecte, demande, emailBoutique, panierBoutique } from '@/lib/boutique/donnees';
import { lignesDemande } from '@/lib/boutique/panier';
import { verifierJetonGoogle } from '@/lib/comptes/google';

const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
const vers = (chemin: string, m: Record<string, string>) => `${chemin}?${new URLSearchParams(m)}`;
const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const site = () => adressePour('/club') ?? '';
/** Numéro de la carte scannée, recopié dans les formulaires de l'écran d'une carte libre. */
const carteDuFormulaire = (f: FormData) => { const n = Number(txt(f, 'n')); return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null; };
/** Retour vers l'écran de la carte (en cas d'erreur), sinon vers le club. */
const retourCarte = (n: number | null, m: Record<string, string>) => vers('/club', { ...(n ? { product_serial_number: String(n) } : {}), ...m });
/** Note la carte avec la demande (ou le compte) si le membre n'a pas encore de numéro et que la carte est libre. */
async function noterCarte(compteId: string, n: number | null) {
  if (!n) return;
  await requete(`update client_boutique set numero_demande = $2 where compte_id = $1 and numero_membre is null
                   and not exists (select 1 from client_boutique where numero_membre = $2)`, [compteId, n]);
}

export async function seConnecterBoutique(f: FormData) {
  const email = txt(f, 'email') ?? '';
  const id = await verifierIdentifiants(email, String(f.get('mdp') ?? ''));
  const n = carteDuFormulaire(f);
  if (!id) redirect(retourCarte(n, { erreur: 'E-mail ou mot de passe incorrect.', email }));
  await ouvrirSession(id!);
  await noterCarte(id!, n);
  redirect('/club');
}

export async function seDeconnecterBoutique() {
  await fermerSession();
  redirect('/club');
}

/**
 * Inscription : crée le compte (ou reprend celui de cette adresse, si le mot de passe est le bon) et la demande d'accès, en
 * attente. Pat est prévenu par e-mail ; la personne voit le catalogue une fois l'accès validé.
 */
export async function sInscrireBoutique(f: FormData) {
  const nom = txt(f, 'nom')?.slice(0, 120), email = (txt(f, 'email') ?? '').toLowerCase(), mdp = String(f.get('mdp') ?? '');
  const n = carteDuFormulaire(f);
  // Depuis l'écran d'une carte libre, on y revient en cas d'erreur.
  const retour = (erreur: string) => redirect(n ? retourCarte(n, { erreur, ...(nom ? { nom } : {}), ...(email ? { email } : {}) })
    : vers('/club/inscription', { erreur, ...(nom ? { nom } : {}), ...(email ? { email } : {}) }));
  if (!nom) retour('Indiquez votre nom.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) retour('L’adresse e-mail ne semble pas valide.');
  if (mdp.length < MDP_MINIMUM) retour(`Le mot de passe doit faire ${MDP_MINIMUM} caractères au moins.`);
  if (mdp !== f.get('mdp2')) retour('Les deux mots de passe sont différents.');
  if (f.get('majeur') !== 'on') retour('La vente d’alcool est réservée aux personnes majeures : cochez la case pour le confirmer.');
  const existant = await trouverCompte(email);
  let id: string;
  if (existant) {
    // Adresse déjà connue (restaurant, App) : on ne touche pas à son mot de passe ; il faut le connaître pour demander l'accès.
    const ok = existant.aMotDePasse ? await verifierIdentifiants(email, mdp) : null;
    if (!ok) retour('Un compte existe déjà avec cette adresse : connectez-vous avec son mot de passe, puis demandez l’accès à la boutique.');
    id = existant.id;
  } else id = (await creerCompte(email, mdp)).id;
  await demanderAcces(id, email, nom!, txt(f, 'telephone'), txt(f, 'adresse'), n);
  await ouvrirSession(id);
  redirect('/club');
}

/** Mes coordonnées : nom (celui de la carte), téléphone, adresse de livraison. L'e-mail ne change pas ici. */
export async function enregistrerCoordonnees(f: FormData) {
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') redirect('/club');
  const nom = txt(f, 'nom')?.slice(0, 120);
  if (!nom) redirect(vers('/club/coordonnees', { erreur: 'Indiquez votre prénom et votre nom.' }));
  await requete('update client_boutique set nom = $2, telephone = $3, adresse = $4 where compte_id = $1',
    [compte!.id, nom, txt(f, 'telephone')?.slice(0, 40) ?? null, txt(f, 'adresse')?.slice(0, 300) ?? null]);
  redirect(vers('/club/coordonnees', { info: 'Vos coordonnées sont enregistrées.' }));
}

/** Compte déjà connecté (restaurant, App) qui demande l'accès à la boutique. */
export async function demanderAccesBoutique(f: FormData) {
  const compte = await compteConnecte();
  if (!compte) redirect('/club');
  const nom = txt(f, 'nom')?.slice(0, 120);
  if (!nom) redirect(vers('/club', { erreur: 'Indiquez votre nom.' }));
  if (f.get('majeur') !== 'on') redirect(vers('/club', { erreur: 'La vente d’alcool est réservée aux personnes majeures : cochez la case pour le confirmer.' }));
  await demanderAcces(compte!.id, compte!.email, nom!, txt(f, 'telephone'), txt(f, 'adresse'), carteDuFormulaire(f));
  redirect('/club');
}

async function demanderAcces(id: string, email: string, nom: string, telephone: string | null, adresse: string | null, carte: number | null = null) {
  const r = await requete(`insert into client_boutique (compte_id, nom, telephone, adresse) values ($1, $2, $3, $4) on conflict (compte_id) do nothing returning compte_id`,
    [id, nom, telephone?.slice(0, 40) ?? null, adresse?.slice(0, 300) ?? null]);
  if (!r.length) return;
  await noterCarte(id, carte);
  const avecCarte = carte ? ` avec la carte n° ${carte}` : '';
  await envoyerEmail({ a: await emailBoutique(), repondreA: email, sujet: `Club LVQNEP : ${nom} demande l’accès${avecCarte}`,
    texte: `Bonjour,\n\n${nom} (${email}${telephone ? `, ${telephone}` : ''}) demande l’accès au club${avecCarte}.\n\nPour valider ou refuser : ${site()}/admin/super/boutique\n` })
    .catch(() => null);
}

export async function motDePasseOublieBoutique(f: FormData) {
  const actif = await motDePasseOublie(txt(f, 'email') ?? '', '/club/mot-de-passe');
  redirect(vers('/club', actif
    ? { info: 'Si ce compte existe, un e-mail vient de partir avec un lien pour choisir un nouveau mot de passe.' }
    : { erreur: 'L’envoi d’e-mails n’est pas encore activé : écrivez-nous pour retrouver votre accès.', oubli: '1' }));
}

export async function changerMotDePasseBoutique(f: FormData) {
  const compte = await compteConnecte();
  if (!compte) redirect('/club');
  const mdp = String(f.get('mdp') ?? '');
  if (mdp.length < MDP_MINIMUM) redirect(vers('/club/mot-de-passe', { erreur: `${MDP_MINIMUM} caractères minimum.` }));
  if (mdp !== f.get('mdp2')) redirect(vers('/club/mot-de-passe', { erreur: 'Les deux mots de passe sont différents.' }));
  await definirMotDePasse(compte!.id, mdp);
  redirect(vers('/club', { info: 'Votre mot de passe est enregistré. Bienvenue dans la cave en ligne de LVQNEP.' }));
}

/** Panier : le nombre de bouteilles d'un vin du catalogue (0 : retiré), sans dépasser le stock. Renvoie le nombre retenu. */
export async function reglerPanierBoutique(vinId: string, quantite: number): Promise<number> {
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') return 0;
  const vin = (await catalogueBoutique()).find((v) => v.id === vinId);
  const q = vin ? Math.max(0, Math.min(vin.stock, Math.floor(Number(quantite)) || 0)) : 0;
  if (q > 0) await requete(`insert into panier_boutique (compte_id, distributeur_vin_id, quantite) values ($1, $2, $3)
                            on conflict (compte_id, distributeur_vin_id) do update set quantite = excluded.quantite, maj_le = now()`, [compte.id, vinId, q]);
  else await requete('delete from panier_boutique where compte_id = $1 and distributeur_vin_id = $2', [compte.id, vinId]);
  return q;
}

/**
 * Panier validé : il devient un bon de commande à approuver (statut « brouillon », que LVQNEP ne voit pas encore). Les prix
 * sont ceux du catalogue à ce moment. Un bon précédent resté à approuver est remplacé.
 */
export async function validerPanierBoutique() {
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') redirect('/club');
  const [catalogue, panier] = await Promise.all([catalogueBoutique(), panierBoutique(compte!.id)]);
  const { lignes, refus, total } = lignesDemande(catalogue, panier);
  if (refus.length) redirect(vers('/club/catalogue', { erreur: `Ce vin n’est plus disponible en cette quantité : ${refus.join(' ; ')}. Réduisez la quantité.` }));
  if (!lignes.length) redirect(vers('/club/catalogue', { erreur: 'Votre panier est vide : ajoutez au moins une bouteille.' }));
  await requete(`delete from commande_boutique where compte_id = $1 and statut = 'brouillon'`, [compte!.id]);
  const [k] = await requete<{ id: string }>(`insert into commande_boutique (compte_id, statut, total) values ($1, 'brouillon', $2) returning id`, [compte!.id, total]);
  await requete(`insert into commande_boutique_ligne (commande_id, distributeur_vin_id, libelle, quantite, prix)
                 select $1, x.id, x.libelle, x.quantite, x.prix from unnest($2::text[], $3::text[], $4::int[], $5::numeric[]) as x(id, libelle, quantite, prix)`,
    [k.id, lignes.map((l) => l.id), lignes.map((l) => l.libelle), lignes.map((l) => l.quantite), lignes.map((l) => l.prix)]);
  redirect(`/club/commande/${k.id}`);
}

/** Bon à approuver abandonné : retour au catalogue, le panier est resté tel quel. */
export async function modifierPanierBoutique(id: string) {
  const { compte } = await clientConnecte();
  if (compte) await requete(`delete from commande_boutique where id = $1 and compte_id = $2 and statut = 'brouillon'`, [id, compte.id]);
  redirect('/club/catalogue');
}

/**
 * Bon de commande approuvé par le client : il part chez LVQNEP (e-mail avec le PDF), qui le valide. Le panier est vidé.
 * Rien n'est payé en ligne ; le stock n'est pas réservé avant la validation.
 */
export async function approuverCommandeBoutique(id: string, f: FormData) {
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') redirect('/club');
  const message = txt(f, 'message')?.slice(0, 1000) ?? null;
  const adresse = txt(f, 'adresse')?.slice(0, 300) ?? null;
  if (adresse) await requete('update client_boutique set adresse = $2 where compte_id = $1', [compte!.id, adresse]);
  const [ok] = await requete<{ id: string }>(
    `update commande_boutique set statut = 'nouvelle', message = $3, approuvee_le = now(), maj_le = now() where id = $1 and compte_id = $2 and statut = 'brouillon' returning id`,
    [id, compte!.id, message]);
  if (!ok) redirect(vers('/club/catalogue', { erreur: 'Ce bon de commande n’est plus à approuver.' }));
  await requete('delete from panier_boutique where compte_id = $1', [compte!.id]);
  const k = (await demande(id, compte!.id))!;
  const ref = referenceCommande({ numero: k.numero, date: new Date(k.cree_le) });
  const pieceJointe = { nom: `bon-de-commande-${ref}.pdf`, octets: await bonBoutique(k) };
  const detail = k.lignes.map((l) => `- ${l.quantite} × ${l.libelle} : ${euros(l.prix)} la bouteille`).join('\n');
  // À LVQNEP, puis au client : un envoi qui échoue n'empêche pas la commande d'être enregistrée.
  await envoyerEmail({ a: await emailBoutique(), repondreA: compte!.email, sujet: `Boutique LVQNEP : commande ${ref} de ${client!.nom}, à valider`, pieceJointe,
    texte: `Bonjour,\n\n${client!.nom} (${compte!.email}${client!.telephone ? `, ${client!.telephone}` : ''}) a approuvé son bon de commande, en pièce jointe :\n\n${detail}\n\nTotal : ${euros(k.total)} TVAC\n${message ? `\nSon message : ${message}\n` : ''}\nPour la valider : ${site()}/admin/super/boutique\n` })
    .catch(() => null);
  await envoyerEmail({ a: compte!.email, repondreA: await emailBoutique(), sujet: `LVQNEP : votre commande ${ref} est bien reçue`, pieceJointe,
    texte: `Bonjour ${client!.nom},\n\nNous avons bien reçu votre commande, dont le bon est en pièce jointe :\n\n${detail}\n\nTotal : ${euros(k.total)} TVAC\n\nRien n’est encore payé : nous la validons, puis nous vous écrivons pour confirmer la disponibilité, la remise des bouteilles et le paiement.\n\nLes Vins Qui N’Existent Pas\n` })
    .catch(() => null);
  revalidatePath('/admin/super/boutique');
  redirect(vers('/club/catalogue', { info: 'Votre commande a été envoyée, nous vous recontactons dans les plus brefs délais.' }));
}

/**
 * « Se connecter avec Google » (bouton ou One Tap) : le jeton signé par Google atteste l'adresse e-mail. Le compte de cette
 * adresse est ouvert (créé s'il n'existe pas, sans mot de passe). Un membre entre dans le club (la carte scannée, libre, est
 * notée) ; une nouvelle personne arrive sur la demande d'accès, avec son nom Google, que Pat valide.
 */
export async function connecterAvecGoogle(carte: number | null, jeton: string): Promise<{ vers?: string; erreur?: string }> {
  const g = await verifierJetonGoogle(jeton);
  if (!g) return { erreur: 'Google n’a pas confirmé votre adresse e-mail. Réessayez, ou utilisez votre e-mail et votre mot de passe.' };
  const id = (await trouverCompte(g.email))?.id ?? (await creerCompte(g.email)).id;
  await ouvrirSession(id);
  const n = Number.isInteger(carte) && carte! >= 1 && carte! <= 999 ? carte : null;
  const [client] = await requete<{ statut: string }>('select statut from client_boutique where compte_id = $1', [id]);
  if (client) { await noterCarte(id, n); return { vers: '/club' }; }
  return { vers: vers('/club', { ...(n ? { product_serial_number: String(n) } : {}), ...(g.nom ? { nom: g.nom } : {}) }) };
}
