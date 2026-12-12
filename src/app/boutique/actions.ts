'use server';
// Boutique LVQNEP pour les particuliers : inscription (accès validé par Pat), connexion, demande de commande.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requete } from '@/lib/db';
import { envoyerEmail } from '@/lib/email';
import { adressePour } from '@/lib/domaines';
import { MDP_MINIMUM, compteConnecte, creerCompte, definirMotDePasse, fermerSession, motDePasseOublie, ouvrirSession, trouverCompte, verifierIdentifiants } from '@/lib/comptes/comptes';
import { catalogueBoutique, clientConnecte, emailBoutique } from '@/lib/boutique/donnees';
import { lignesDemande } from '@/lib/boutique/panier';

const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
const vers = (chemin: string, m: Record<string, string>) => `${chemin}?${new URLSearchParams(m)}`;
const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const site = () => adressePour('/boutique') ?? '';

export async function seConnecterBoutique(f: FormData) {
  const email = txt(f, 'email') ?? '';
  const id = await verifierIdentifiants(email, String(f.get('mdp') ?? ''));
  if (!id) redirect(vers('/boutique', { erreur: 'E-mail ou mot de passe incorrect.', email }));
  await ouvrirSession(id!);
  redirect('/boutique');
}

export async function seDeconnecterBoutique() {
  await fermerSession();
  redirect('/boutique');
}

/**
 * Inscription : crée le compte (ou reprend celui de cette adresse, si le mot de passe est le bon) et la demande d'accès, en
 * attente. Pat est prévenu par e-mail ; la personne voit le catalogue une fois l'accès validé.
 */
export async function sInscrireBoutique(f: FormData) {
  const nom = txt(f, 'nom')?.slice(0, 120), email = (txt(f, 'email') ?? '').toLowerCase(), mdp = String(f.get('mdp') ?? '');
  const retour = (erreur: string) => redirect(vers('/boutique/inscription', { erreur, ...(nom ? { nom } : {}), ...(email ? { email } : {}) }));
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
  await demanderAcces(id, email, nom!, txt(f, 'telephone'), txt(f, 'adresse'));
  await ouvrirSession(id);
  redirect('/boutique');
}

/** Compte déjà connecté (restaurant, App) qui demande l'accès à la boutique. */
export async function demanderAccesBoutique(f: FormData) {
  const compte = await compteConnecte();
  if (!compte) redirect('/boutique');
  const nom = txt(f, 'nom')?.slice(0, 120);
  if (!nom) redirect(vers('/boutique', { erreur: 'Indiquez votre nom.' }));
  if (f.get('majeur') !== 'on') redirect(vers('/boutique', { erreur: 'La vente d’alcool est réservée aux personnes majeures : cochez la case pour le confirmer.' }));
  await demanderAcces(compte!.id, compte!.email, nom!, txt(f, 'telephone'), txt(f, 'adresse'));
  redirect('/boutique');
}

async function demanderAcces(id: string, email: string, nom: string, telephone: string | null, adresse: string | null) {
  const r = await requete(`insert into client_boutique (compte_id, nom, telephone, adresse) values ($1, $2, $3, $4) on conflict (compte_id) do nothing returning compte_id`,
    [id, nom, telephone?.slice(0, 40) ?? null, adresse?.slice(0, 300) ?? null]);
  if (!r.length) return;
  await envoyerEmail({ a: await emailBoutique(), repondreA: email, sujet: `Boutique LVQNEP : ${nom} demande l’accès`,
    texte: `Bonjour,\n\n${nom} (${email}${telephone ? `, ${telephone}` : ''}) demande l’accès à la boutique des particuliers.\n\nPour valider ou refuser : ${site()}/admin/super/boutique\n` })
    .catch(() => null);
}

export async function motDePasseOublieBoutique(f: FormData) {
  const actif = await motDePasseOublie(txt(f, 'email') ?? '', '/boutique/mot-de-passe');
  redirect(vers('/boutique', actif
    ? { info: 'Si ce compte existe, un e-mail vient de partir avec un lien pour choisir un nouveau mot de passe.' }
    : { erreur: 'L’envoi d’e-mails n’est pas encore activé : écrivez-nous pour retrouver votre accès.', oubli: '1' }));
}

export async function changerMotDePasseBoutique(f: FormData) {
  const compte = await compteConnecte();
  if (!compte) redirect('/boutique');
  const mdp = String(f.get('mdp') ?? '');
  if (mdp.length < MDP_MINIMUM) redirect(vers('/boutique/mot-de-passe', { erreur: `${MDP_MINIMUM} caractères minimum.` }));
  if (mdp !== f.get('mdp2')) redirect(vers('/boutique/mot-de-passe', { erreur: 'Les deux mots de passe sont différents.' }));
  await definirMotDePasse(compte!.id, mdp);
  redirect(vers('/boutique', { info: 'Votre mot de passe est changé.' }));
}

/**
 * Demande de commande : les quantités saisies dans le catalogue. Rien n'est payé en ligne : Pat confirme ensuite (disponibilité,
 * livraison ou retrait, paiement). Les prix sont ceux du catalogue au moment de la demande ; le stock n'est pas encore réservé.
 */
export async function envoyerDemande(f: FormData) {
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') redirect('/boutique');
  const catalogue = await catalogueBoutique();
  const quantites = Object.fromEntries([...f.keys()].filter((k) => k.startsWith('q_')).map((k) => [k.slice(2), Number(f.get(k))]));
  const { lignes, refus, total } = lignesDemande(catalogue, quantites);
  if (refus.length) redirect(vers('/boutique', { erreur: `Il n’y a pas assez de bouteilles pour : ${refus.join(' ; ')}. Réduisez la quantité.` }));
  if (!lignes.length) redirect(vers('/boutique', { erreur: 'Indiquez une quantité pour au moins un vin.' }));
  const message = txt(f, 'message')?.slice(0, 1000) ?? null;
  const [k] = await requete<{ id: string; numero: number }>('insert into commande_boutique (compte_id, message, total) values ($1, $2, $3) returning id, numero', [compte!.id, message, total]);
  await requete(`insert into commande_boutique_ligne (commande_id, distributeur_vin_id, libelle, quantite, prix)
                 select $1, x.id, x.libelle, x.quantite, x.prix from unnest($2::text[], $3::text[], $4::int[], $5::numeric[]) as x(id, libelle, quantite, prix)`,
    [k.id, lignes.map((l) => l.id), lignes.map((l) => l.libelle), lignes.map((l) => l.quantite), lignes.map((l) => l.prix)]);
  const detail = lignes.map((l) => `- ${l.quantite} × ${l.libelle} : ${euros(l.prix)} la bouteille`).join('\n');
  // À Pat, puis au client : l'envoi qui échoue n'empêche pas la demande d'être enregistrée.
  await envoyerEmail({ a: await emailBoutique(), repondreA: compte!.email, sujet: `Boutique LVQNEP : demande n° ${k.numero} de ${client!.nom}`,
    texte: `Bonjour,\n\n${client!.nom} (${compte!.email}${client!.telephone ? `, ${client!.telephone}` : ''}) demande :\n\n${detail}\n\nTotal : ${euros(total)} TVAC\n${message ? `\nSon message : ${message}\n` : ''}\nPour la suivre : ${site()}/admin/super/boutique\n` })
    .catch(() => null);
  await envoyerEmail({ a: compte!.email, repondreA: await emailBoutique(), sujet: `LVQNEP : votre demande n° ${k.numero} est bien reçue`,
    texte: `Bonjour ${client!.nom},\n\nNous avons bien reçu votre demande :\n\n${detail}\n\nTotal : ${euros(total)} TVAC\n\nRien n’est encore payé : nous vous écrivons pour confirmer la disponibilité, la remise des bouteilles et le paiement.\n\nLes Vins Qui N’Existent Pas\n` })
    .catch(() => null);
  revalidatePath('/admin/super/boutique');
  redirect(vers('/boutique', { info: `Votre demande n° ${k.numero} est envoyée. Nous vous écrivons pour la confirmer.` }));
}
