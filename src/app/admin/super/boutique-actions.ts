'use server';
// Super-admin — boutique des particuliers (LVQNEP) : valider les accès, suivre les demandes de commande.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { adressePour } from '@/lib/domaines';
import { envoiEmailConfigure, envoyerEmail } from '@/lib/email';
import { creerLien } from '@/lib/comptes/comptes';
import { emailsAdmin } from '@/lib/admin/auth';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { emailBoutique, STATUTS_DEMANDE } from '@/lib/boutique/donnees';
import { ecrireTextesBoutique, effacerTextesAutomatiques, lancerTextesBoutique } from '@/lib/boutique/textes';

/**
 * Texte d'un vin du catalogue, corrigé à la main : il n'est plus jamais remplacé automatiquement. Vidé : il redevient
 * automatique (repris d'un texte existant, ou écrit par Pat, à la prochaine visite du catalogue).
 */
export async function enregistrerTexteBoutique(vinId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const v = f.get('texte');
  const texte = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 1500) : '';
  await requete(`update distributeur_vin set presentation_boutique = $2, presentation_boutique_auto = $3, presentation_boutique_pour = null, maj_le = now() where id = $1`,
    [vinId, texte || null, !texte]);
  revalidatePath('/admin/super/boutique');
  revalidatePath('/admin/super/vins', 'layout');
  revalidatePath('/club');
  return { ok: texte ? 'Texte enregistré : il ne sera plus remplacé automatiquement.' : 'Texte vidé : Pat en écrira un nouveau.' };
}

/** Numéro de membre d'un client du club (vide : retiré). Il s'affiche sur sa carte virtuelle ; un numéro n'appartient qu'à un membre. */
export async function numeroMembreBoutique(compteId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const v = String(f.get('numero') ?? '').trim();
  const n = v ? Number(v) : null;
  if (n !== null && (!Number.isInteger(n) || n < 1 || n > 999)) return { erreur: 'Un numéro entre 1 et 999.' };
  if (n !== null) {
    const [pris] = await requete<{ nom: string }>('select nom from client_boutique where numero_membre = $1 and compte_id <> $2', [n, compteId]);
    if (pris) return { erreur: `Le n° ${n} est déjà à ${pris.nom}.` };
  }
  await requete('update client_boutique set numero_membre = $2, numero_demande = case when $2::int is null then numero_demande end where compte_id = $1', [compteId, n]);
  revalidatePath('/admin/super/boutique');
  return { ok: n ? `N° ${n} enregistré.` : 'Numéro retiré.' };
}

/** Accès d'un particulier : validé (il voit le catalogue, un e-mail le prévient), refusé, ou remis en attente. */
export async function deciderAccesBoutique(compteId: string, statut: 'valide' | 'refuse' | 'attente') {
  // Le message (et le lien à transmettre si l'e-mail ne part pas) s'affiche en haut de la page : le client change de liste
  // dès qu'il est validé, un message attaché à son bouton disparaîtrait avec lui.
  const r = await deciderAcces(compteId, statut);
  redirect(`/admin/super/boutique?${new URLSearchParams(r.erreur ? { erreur: r.erreur } : { ok: r.ok ?? '' })}`);
}

async function deciderAcces(compteId: string, statut: 'valide' | 'refuse' | 'attente'): Promise<{ ok?: string; erreur?: string }> {
  await exigerAdmin();
  const [c] = await requete<{ nom: string; email: string; avant: string }>(
    `with avant as (select statut from client_boutique where compte_id = $1)
     update client_boutique b set statut = $2, decide_le = now() from compte c, avant
      where b.compte_id = $1 and c.id = b.compte_id returning b.nom, c.email, avant.statut as avant`, [compteId, statut]);
  if (!c) return { erreur: 'Client introuvable : rechargez la page.' };
  // La carte scannée à la demande devient le numéro du membre, si elle est encore libre.
  if (statut === 'valide') await requete(`update client_boutique set numero_membre = numero_demande, numero_demande = null
     where compte_id = $1 and numero_membre is null and numero_demande is not null
       and not exists (select 1 from client_boutique b where b.numero_membre = client_boutique.numero_demande)`, [compteId]);
  revalidatePath('/admin/super/boutique');
  if (statut === 'valide' && c.avant !== 'valide') {
    // Un lien (7 jours) qui ouvre la session. Mot de passe déjà choisi à l'inscription : le lien mène droit au club, sans
    // le changer. Sinon (compte créé sans mot de passe) : il mène au choix du mot de passe, puis au club.
    const [k] = await requete<{ mdp: boolean }>('select mot_de_passe is not null as mdp from compte where id = $1', [compteId]);
    const aMdp = Boolean(k?.mdp);
    const lien = await creerLien(compteId, aMdp ? '/club' : '/club/mot-de-passe', 7);
    const club = `${adressePour('/club') ?? ''}/club`;
    if (!envoiEmailConfigure()) return { erreur: `Accès validé, mais l’envoi d’e-mails n’est pas activé : transmettez vous-même ce lien à ${c.nom} (valable 7 jours) : ${lien}` };
    const erreur = await envoyerEmail({ a: c.email, repondreA: await emailBoutique(), sujet: 'LVQNEP : votre accès au club est ouvert',
      texte: aMdp
        ? `Bonjour ${c.nom},\n\nVotre accès au club LVQNEP est validé.\n\nPour entrer dans le club, ouvrez ce lien (valable 7 jours) :\n${lien}\n\nEnsuite, vous vous connectez ici avec votre adresse e-mail et le mot de passe choisi à votre inscription :\n${club}\n\nLes Vins Qui N’Existent Pas\n`
        : `Bonjour ${c.nom},\n\nVotre accès au club LVQNEP est validé.\n\nPour choisir votre mot de passe et entrer dans le club, ouvrez ce lien (valable 7 jours) :\n${lien}\n\nEnsuite, vous vous connectez ici avec votre adresse e-mail et ce mot de passe :\n${club}\n\nLes Vins Qui N’Existent Pas\n` });
    return erreur
      ? { erreur: `Accès validé, mais l’e-mail à ${c.email} n’est pas parti : ${erreur}. Transmettez-lui ce lien (valable 7 jours) : ${lien}` }
      : { ok: aMdp ? `Accès validé : ${c.nom} reçoit un e-mail avec un lien pour entrer dans le club.` : `Accès validé : ${c.nom} reçoit un e-mail avec un lien pour choisir son mot de passe.` };
  }
  return { ok: statut === 'refuse' ? 'Accès refusé.' : statut === 'valide' ? 'Accès validé.' : 'Remis en attente.' };
}

/**
 * Statut d'une demande. « Livrée » sort les bouteilles du stock de LVQNEP ; quitter « Livrée » les y remet. Les autres statuts
 * ne touchent pas au stock.
 */
export async function changerStatutDemande(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const statut = String(f.get('statut') ?? '');
  if (!(statut in STATUTS_DEMANDE)) return { erreur: 'Statut inconnu.' };
  const [k] = await requete<{ avant: string }>(
    `with avant as (select statut from commande_boutique where id = $1)
     update commande_boutique k set statut = $2, maj_le = now() from avant where k.id = $1 returning avant.statut as avant`, [id, statut]);
  if (!k) return { erreur: 'Demande introuvable : rechargez la page.' };
  const sens = statut === 'livree' && k.avant !== 'livree' ? -1 : statut !== 'livree' && k.avant === 'livree' ? 1 : 0;
  if (sens) {
    await requete(
      `update distributeur_vin v set stock = greatest(v.stock + $2 * x.quantite, 0), maj_le = now()
         from (select distributeur_vin_id, sum(quantite)::int as quantite from commande_boutique_ligne where commande_id = $1 and distributeur_vin_id is not null group by 1) x
        where v.id = x.distributeur_vin_id`, [id, sens]);
    revalidatePath('/admin/super/lvqnep');
  }
  revalidatePath('/admin/super/boutique');
  revalidatePath('/club');
  return { ok: sens < 0 ? 'Demande livrée : les bouteilles sont sorties du stock.' : sens > 0 ? 'Statut changé : les bouteilles sont revenues dans le stock.' : 'Statut enregistré.' };
}

/**
 * Supprime l'accès d'un client à la boutique, et son compte s'il ne sert à rien d'autre. Ses commandes envoyées restent,
 * avec son nom et son e-mail ; son panier et un bon pas encore approuvé disparaissent. Un compte qui sert aussi à un
 * restaurant (ou au super-admin) est gardé : seul son accès à la boutique est supprimé.
 */
export async function supprimerClientBoutique(compteId: string) {
  // Message en haut de la page : la ligne du client, et son bouton, disparaissent.
  const r = await supprimerClient(compteId);
  redirect(`/admin/super/boutique?${new URLSearchParams(r.erreur ? { erreur: r.erreur } : { ok: r.ok ?? '' })}`);
}

async function supprimerClient(compteId: string): Promise<{ ok?: string; erreur?: string }> {
  await exigerAdmin();
  const [c] = await requete<{ nom: string; email: string; restaurant: boolean }>(
    `select b.nom, c.email, exists (select 1 from acces_restaurant a where a.user_id = c.id or lower(a.email) = lower(c.email)) as restaurant
       from client_boutique b join compte c on c.id = b.compte_id where b.compte_id = $1`, [compteId]);
  if (!c) return { erreur: 'Client introuvable : rechargez la page.' };
  await requete(`update commande_boutique set client_nom = $2, client_email = $3 where compte_id = $1`, [compteId, c.nom, c.email]);
  await requete(`delete from commande_boutique where compte_id = $1 and statut = 'brouillon'`, [compteId]);
  await requete('delete from panier_boutique where compte_id = $1', [compteId]);
  await requete('delete from client_boutique where compte_id = $1', [compteId]);
  const garde = c.restaurant || emailsAdmin().includes(c.email.toLowerCase());
  if (!garde) await requete('delete from compte where id = $1', [compteId]); // ses sessions et liens partent avec lui
  revalidatePath('/admin/super/boutique');
  return { ok: garde ? `Accès de ${c.nom} à la boutique supprimé. Son compte sert aussi à l’espace restaurant : il est gardé.` : `Compte de ${c.nom} supprimé.` };
}

/** « Écrire les textes maintenant » : un passage tout de suite (quatre vins au plus), avec son bilan ou la raison d'un échec. */
export async function ecrireTextesMaintenant(): Promise<Retour> {
  await exigerAdmin();
  try {
    const b = await ecrireTextesBoutique({ maintenant: true });
    revalidatePath('/admin/super/boutique');
    revalidatePath('/club');
    if (b.manque) return { erreur: `Textes non écrits : ${b.manque}.${b.repris ? ` ${b.repris} texte(s) repris d’un frigo.` : ''}` };
    if (!b.essayes && !b.repris) return { ok: 'Tous les vins du catalogue ont déjà un texte.' };
    const reste = Math.max(0, b.restants);
    // Le premier passage a réussi : les suivants s'enchaînent en arrière-plan jusqu'au dernier vin.
    if (reste && (b.ecrits || b.repris)) lancerTextesBoutique({ maintenant: true });
    return b.ecrits || b.repris
      ? { ok: `${b.ecrits} texte(s) écrit(s), ${b.repris} repris d’un frigo.${reste ? ` Les ${reste} autres s’écrivent en arrière-plan : rechargez la page dans quelques minutes.` : ''}` }
      : { erreur: `Pat n’a écrit aucun des ${b.essayes} textes essayés (réponse refusée par les contrôles de longueur ou de forme). Réessayez, ou écrivez-les à la main.` };
  } catch (e) {
    return { erreur: `L’écriture a échoué : ${(e as Error).message.slice(0, 300)}` };
  }
}

/** « Réécrire tous les textes » : les textes automatiques sont effacés puis réécrits (Fable) ; ceux corrigés à la main restent. */
export async function reecrireTextesBoutique(): Promise<Retour> {
  await exigerAdmin();
  const n = await effacerTextesAutomatiques();
  const r = await ecrireTextesMaintenant();
  return r && 'erreur' in r && r.erreur ? r : { ok: `${n} texte(s) effacé(s). ${r && 'ok' in r ? r.ok ?? '' : ''}` };
}
