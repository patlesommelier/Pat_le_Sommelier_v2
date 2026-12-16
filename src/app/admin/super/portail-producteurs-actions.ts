'use server';
// Super-admin — portail des producteurs de LVQNEP : inviter un producteur (son accès à lvqnep.com/producteurs), le retirer.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { creerCompte, creerLien, envoyerLien, trouverCompte } from '@/lib/comptes/comptes';
import type { Retour } from '@/components/admin/FormulaireAdmin';

const PAGE = '/admin/super/lvqnep/producteurs';
const SIGNATURE = 'LVQNEP — Les Vins Qui N’Existent Pas';

/** Envoie au compte le lien du portail : choisir son mot de passe s'il n'en a pas encore, sinon ouvrir le portail. */
async function envoyerInvitation(compteId: string, email: string, producteur: string) {
  const compte = await trouverCompte(email);
  const lien = await creerLien(compteId, compte?.aMotDePasse ? '/producteurs' : '/producteurs/mot-de-passe', 7);
  const r = await envoyerLien(email, lien, `Vos bouteilles ${producteur} chez LVQNEP`,
    `Bonjour,\n\nVous avez maintenant accès au portail des producteurs de LVQNEP. Vous y voyez où se trouvent vos bouteilles ${producteur} : `
    + `dans le stock de LVQNEP et dans les frigos des restaurants, ce qui s’en consomme et les températures des frigos.\n\n`
    + `${compte?.aMotDePasse ? 'Pour ouvrir le portail' : 'Pour choisir votre mot de passe et ouvrir le portail'}, suivez ce lien (valable 7 jours) :`, SIGNATURE);
  return { ...r, lien };
}

const resultat = (r: { envoye: boolean; erreur?: string; lien: string }, email: string, quoi: string): Retour =>
  r.envoye ? { ok: `${quoi} : l’e-mail est parti à ${email}.` }
    : { ok: `${quoi}. L’e-mail n’a pas pu partir${r.erreur ? ` (${r.erreur})` : ''} : transmettez ce lien vous-même, valable 7 jours : ${r.lien}` };

export async function inviterProducteur(producteurId: string, f: FormData): Promise<Retour> {
  const admin = await exigerAdmin();
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erreur: 'Une adresse e-mail valable.' };
  const [p] = await requete<{ nom: string }>('select nom from producteur where id = $1', [producteurId]);
  if (!p) return { erreur: 'Producteur introuvable.' };
  const { id } = await creerCompte(email);
  const [deja] = await requete('select 1 from acces_producteur where compte_id = $1 and producteur_id = $2', [id, producteurId]);
  if (deja) return { erreur: `${email} a déjà accès à ${p.nom}. Utilisez « Renvoyer » pour lui renvoyer le lien.` };
  await requete('insert into acces_producteur (compte_id, producteur_id, cree_par) values ($1, $2, $3)', [id, producteurId, admin.email]);
  revalidatePath(PAGE);
  return resultat(await envoyerInvitation(id, email, p.nom), email, `Accès à ${p.nom} créé pour ${email}`);
}

export async function renvoyerInvitationProducteur(compteId: string, producteurId: string): Promise<Retour> {
  await exigerAdmin();
  const [a] = await requete<{ email: string; nom: string }>(
    `select c.email, p.nom from acces_producteur a join compte c on c.id = a.compte_id join producteur p on p.id = a.producteur_id
      where a.compte_id = $1 and a.producteur_id = $2`, [compteId, producteurId]);
  if (!a) return { erreur: 'Cet accès n’existe plus.' };
  return resultat(await envoyerInvitation(compteId, a.email, a.nom), a.email, 'Lien renvoyé');
}

export async function retirerAccesProducteur(compteId: string, producteurId: string): Promise<Retour> {
  await exigerAdmin();
  await requete('delete from acces_producteur where compte_id = $1 and producteur_id = $2', [compteId, producteurId]);
  revalidatePath(PAGE);
  return { ok: 'Accès retiré : cette personne ne voit plus ce producteur.' };
}
