'use server';
// Super-admin — boutique des particuliers (LVQNEP) : valider les accès, suivre les demandes de commande.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { adressePour } from '@/lib/domaines';
import { envoyerEmail } from '@/lib/email';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { emailBoutique, STATUTS_DEMANDE } from '@/lib/boutique/donnees';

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
  revalidatePath('/boutique');
  return { ok: texte ? 'Texte enregistré : il ne sera plus remplacé automatiquement.' : 'Texte vidé : Pat en écrira un nouveau.' };
}

/** Accès d'un particulier : validé (il voit le catalogue, un e-mail le prévient), refusé, ou remis en attente. */
export async function deciderAccesBoutique(compteId: string, statut: 'valide' | 'refuse' | 'attente'): Promise<Retour> {
  await exigerAdmin();
  const [c] = await requete<{ nom: string; email: string; avant: string }>(
    `with avant as (select statut from client_boutique where compte_id = $1)
     update client_boutique b set statut = $2, decide_le = now() from compte c, avant
      where b.compte_id = $1 and c.id = b.compte_id returning b.nom, c.email, avant.statut as avant`, [compteId, statut]);
  if (!c) return { erreur: 'Client introuvable : rechargez la page.' };
  revalidatePath('/admin/super/boutique');
  if (statut === 'valide' && c.avant !== 'valide') {
    const erreur = await envoyerEmail({ a: c.email, repondreA: await emailBoutique(), sujet: 'LVQNEP : votre accès au catalogue est ouvert',
      texte: `Bonjour ${c.nom},\n\nVotre accès est validé. Vous pouvez voir le catalogue et nous envoyer vos demandes :\n${adressePour('/boutique') ?? ''}/boutique\n\nLes Vins Qui N’Existent Pas\n` });
    return { ok: erreur ? `Accès validé. L’e-mail à ${c.email} n’est pas parti : ${erreur}` : `Accès validé, ${c.nom} est prévenu par e-mail.` };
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
  revalidatePath('/boutique');
  return { ok: sens < 0 ? 'Demande livrée : les bouteilles sont sorties du stock.' : sens > 0 ? 'Statut changé : les bouteilles sont revenues dans le stock.' : 'Statut enregistré.' };
}
