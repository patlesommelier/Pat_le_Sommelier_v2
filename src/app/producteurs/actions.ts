'use server';
// Portail des producteurs de LVQNEP : connexion, déconnexion, mot de passe. L'accès lui-même est donné par Pat (invitation).
import { redirect } from 'next/navigation';
import { MDP_MINIMUM, compteConnecte, definirMotDePasse, fermerSession, motDePasseOublie, ouvrirSession, verifierIdentifiants } from '@/lib/comptes/comptes';

const vers = (chemin: string, m: Record<string, string>) => `${chemin}?${new URLSearchParams(m)}`;

export async function seConnecterProducteur(f: FormData) {
  const email = String(f.get('email') ?? '').trim();
  const id = await verifierIdentifiants(email, String(f.get('mdp') ?? ''));
  if (!id) redirect(vers('/producteurs', { erreur: 'E-mail ou mot de passe incorrect.', email }));
  await ouvrirSession(id!);
  redirect('/producteurs');
}

export async function seDeconnecterProducteur() {
  await fermerSession();
  redirect('/producteurs');
}

export async function motDePasseOublieProducteur(f: FormData) {
  const email = String(f.get('email') ?? '').trim();
  const envoye = await motDePasseOublie(email, '/producteurs/mot-de-passe');
  redirect(vers('/producteurs', envoye
    ? { info: 'Si cette adresse a un accès, un lien pour choisir un nouveau mot de passe vient de partir.' }
    : { erreur: 'L’envoi d’e-mails n’est pas disponible : contactez LVQNEP.' }));
}

export async function changerMotDePasseProducteur(f: FormData) {
  const u = await compteConnecte();
  if (!u) redirect('/producteurs');
  const mdp = String(f.get('mdp') ?? ''), mdp2 = String(f.get('mdp2') ?? '');
  if (mdp.length < MDP_MINIMUM) redirect(vers('/producteurs/mot-de-passe', { erreur: `${MDP_MINIMUM} caractères au moins.` }));
  if (mdp !== mdp2) redirect(vers('/producteurs/mot-de-passe', { erreur: 'Les deux mots de passe ne sont pas les mêmes.' }));
  await definirMotDePasse(u!.id, mdp);
  redirect(vers('/producteurs', { info: 'Votre mot de passe est enregistré.' }));
}
