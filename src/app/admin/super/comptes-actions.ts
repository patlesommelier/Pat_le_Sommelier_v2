'use server';
// Super-admin — comptes (une adresse e-mail + un mot de passe) : lien pour choisir un mot de passe, changement d'adresse,
// suppression. Un même compte peut servir à l'espace restaurant, au club LVQNEP et au portail des producteurs.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { emailsAdmin, exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { creerLien, envoyerLien } from '@/lib/comptes/comptes';
import type { Retour } from '@/components/admin/FormulaireAdmin';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Où mène le lien, et au nom de qui part l'e-mail : le club, le portail des producteurs, sinon l'espace restaurant. */
async function destination(compteId: string) {
  const [r] = await requete<{ club: boolean; producteur: boolean; restaurant: boolean }>(
    `select exists (select 1 from client_boutique where compte_id = c.id) as club,
            exists (select 1 from acces_producteur where compte_id = c.id) as producteur,
            exists (select 1 from acces_restaurant a where a.user_id = c.id or lower(a.email) = lower(c.email)) as restaurant
       from compte c where c.id = $1`, [compteId]);
  if (r?.restaurant || !r || (!r.club && !r.producteur)) return { suite: '/admin/mot-de-passe', marque: 'Quid Vinum' };
  return r.club ? { suite: '/club/mot-de-passe', marque: 'LVQNEP' } : { suite: '/producteurs/mot-de-passe', marque: 'LVQNEP' };
}

/** Un lien (7 jours) pour choisir un nouveau mot de passe : envoyé par e-mail, et affiché pour le transmettre soi-même. */
export async function lienMotDePasseCompte(compteId: string): Promise<Retour> {
  await exigerAdmin();
  const [c] = await requete<{ email: string }>('select email from compte where id = $1', [compteId]);
  if (!c) return { erreur: 'Compte introuvable : rechargez la page.' };
  const { suite, marque } = await destination(compteId);
  const lien = await creerLien(compteId, suite, 7);
  const r = await envoyerLien(c.email, lien, `${marque} : choisir votre mot de passe`,
    'Bonjour,\n\nPour choisir votre mot de passe, ouvrez ce lien (valable 7 jours) :', marque);
  return r.envoye ? { ok: `E-mail envoyé à ${c.email}. Le lien, valable 7 jours, si besoin : ${lien}` }
    : { erreur: `L’e-mail n’est pas parti${r.erreur ? ` (${r.erreur})` : ''}. Transmettez vous-même ce lien (valable 7 jours) : ${lien}` };
}

/** Nouvelle adresse e-mail du compte (et de ses accès restaurant). Refusé si un autre compte l'a déjà. */
export async function changerEmailCompte(compteId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const e = String(f.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL.test(e)) return { erreur: 'Adresse e-mail invalide.' };
  const [c] = await requete<{ email: string }>('select email from compte where id = $1', [compteId]);
  if (!c) return { erreur: 'Compte introuvable : rechargez la page.' };
  if (c.email.toLowerCase() === e) return { ok: 'Adresse inchangée.' };
  const admins = emailsAdmin();
  if (admins.includes(c.email.toLowerCase())) return { erreur: 'C’est un compte super-admin : son adresse se change dans la configuration du serveur.' };
  const [autre] = await requete<{ id: string }>('select id from compte where lower(email) = $1 and id <> $2', [e, compteId]);
  if (autre) return { erreur: `Un autre compte utilise déjà ${e}. Supprimez d’abord celui qui est en trop.` };
  await requete('update acces_restaurant set email = $2 where user_id = $1 or lower(email) = lower($3)', [compteId, e, c.email]);
  await requete('update compte set email = $2 where id = $1', [compteId, e]);
  revalidatePath('/admin/super/comptes');
  return { ok: `Adresse changée : ${e}. La personne se connecte désormais avec elle, et le même mot de passe.` };
}

/**
 * Supprime le compte : ses accès (restaurants, club, portail des producteurs), son panier et ses sessions. Les commandes
 * du club déjà envoyées restent, avec le nom et l'adresse du client. Les comptes super-admin ne se suppriment pas ici.
 */
export async function supprimerCompte(compteId: string) {
  await exigerAdmin();
  const [c] = await requete<{ email: string }>('select email from compte where id = $1', [compteId]);
  let message: Record<string, string>;
  if (!c) message = { erreur: 'Compte introuvable : rechargez la page.' };
  else if (emailsAdmin().includes(c.email.toLowerCase())) message = { erreur: 'C’est un compte super-admin : il ne se supprime pas ici.' };
  else {
    await requete(`update commande_boutique k set client_nom = coalesce(k.client_nom, b.nom), client_email = coalesce(k.client_email, $2)
                     from client_boutique b where k.compte_id = $1 and b.compte_id = $1`, [compteId, c.email]);
    await requete(`update commande_boutique set client_email = coalesce(client_email, $2) where compte_id = $1`, [compteId, c.email]);
    await requete(`delete from commande_boutique where compte_id = $1 and statut = 'brouillon'`, [compteId]);
    await requete('delete from panier_boutique where compte_id = $1', [compteId]);
    await requete('delete from client_boutique where compte_id = $1', [compteId]);
    await requete('delete from acces_restaurant where user_id = $1 or lower(email) = lower($2)', [compteId, c.email]);
    await requete('delete from compte where id = $1', [compteId]); // accès producteurs, sessions et liens partent avec lui
    message = { ok: `Compte ${c.email} supprimé.` };
  }
  revalidatePath('/admin/super/comptes');
  revalidatePath('/admin/super/boutique');
  redirect(`/admin/super/comptes?${new URLSearchParams(message)}`);
}
