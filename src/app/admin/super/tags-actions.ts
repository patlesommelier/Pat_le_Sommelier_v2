'use server';
// Super-admin — appairage des tags NFC : choisir un vin du frigo (catalogue LVQNEP), puis scanner une ou plusieurs
// bouteilles. Le vin choisi est gardé le temps de la séance (cookie), pour que chaque scan s'y rattache.
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { associerTag, dissocierTag } from '@/lib/centiloc/appairage';
import { COOKIE_APPAIRAGE, lireSeance } from '@/lib/centiloc/seance';
import { poserLienTag, reglagesCentiloc } from '@/lib/centiloc/client';
import { cheminTag, lienVersQuidVinum } from '@/lib/centiloc/lien';
import { adresseSite } from '@/lib/comptes/comptes';
import { creerAcces, retirerAcces } from '@/lib/app-iphone/acces';

const MESSAGES = {
  invalide: 'Identifiant illisible : un UID se compose de 8 à 32 chiffres et lettres de A à F.',
  'vin-inconnu': 'Ce vin n’est plus dans les vins du frigo : choisissez-en un autre.',
};

export async function commencerSeance(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const vin = String(f.get('vin') ?? '');
  const annee = String(f.get('millesime') ?? '').trim();
  if (!vin) return { erreur: 'Choisissez un vin.' };
  // Le millésime se précise toujours : une année, ou « sans » pour un vin non millésimé.
  if (annee !== 'sans' && !/^(19|20)\d{2}$/.test(annee)) return { erreur: 'Choisissez le millésime des bouteilles (quatre chiffres, par exemple 2019), ou « Sans millésime ».' };
  const [connu] = await requete<{ id: string }>('select id from distributeur_vin where id = $1 and frigo', [vin]);
  if (!connu) return { erreur: MESSAGES['vin-inconnu'] };
  (await cookies()).set(COOKIE_APPAIRAGE, JSON.stringify({ vin, millesime: annee === 'sans' ? null : Number(annee), depuis: new Date().toISOString() }),
    { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 4 * 3600 });
  revalidatePath('/admin/tags');
}

export async function terminerSeance(): Promise<Retour> {
  await exigerAdmin();
  (await cookies()).delete(COOKIE_APPAIRAGE);
  revalidatePath('/admin/tags');
}

/** Un tag saisi à la main, ou lu par le téléphone (Android), rattaché au vin de la séance. */
export async function associerALaSeance(uid: string, remplacer = false): Promise<{ ok?: string; erreur?: string; aRemplacer?: string }> {
  const u = await exigerAdmin();
  const seance = await lireSeance();
  if (!seance) return { erreur: 'Choisissez d’abord un vin.' };
  const r = await associerTag(requete, uid, seance.vin, seance.millesime, u.email, remplacer);
  revalidatePath('/admin/tags');
  if (r.statut === 'invalide' || r.statut === 'vin-inconnu') return { erreur: MESSAGES[r.statut] };
  if (r.statut === 'autre-vin') return { erreur: `Ce tag est déjà associé à ${r.ancien}.`, aRemplacer: r.uid };
  return { ok: r.statut === 'deja' ? `Tag ${r.uid} : déjà associé à ${r.vin}.` : `Tag ${r.uid} associé à ${r.vin}.` };
}

export async function associerSaisie(f: FormData): Promise<Retour> {
  const r = await associerALaSeance(String(f.get('uid') ?? ''), f.get('remplacer') === 'on');
  return r.erreur ? { erreur: r.aRemplacer ? `${r.erreur} Cochez « Remplacer » pour le changer.` : r.erreur } : { ok: r.ok };
}

export async function retirerAssociation(uid: string): Promise<Retour> {
  await exigerAdmin();
  await dissocierTag(requete, uid);
  revalidatePath('/admin/tags');
  return { ok: 'Association retirée.' };
}

/**
 * Fait pointer vers Quid Vinum tous les tags connus de Centiloc qui n'y mènent pas encore (au plus 200 par clic) : c'est ce
 * qui permet de les scanner avec un iPhone. L'ancien lien de chaque tag est gardé.
 */
export async function lierTousLesTags(): Promise<Retour> {
  await exigerAdmin();
  const r = reglagesCentiloc();
  if (!r) return { erreur: 'L’accès à Centiloc n’est pas réglé.' };
  const base = await adresseSite(cheminTag('x'));
  if (!base.startsWith('https://')) return { erreur: 'L’adresse publique du site n’est pas en https : liens non posés.' };
  const tags = (await requete<{ uid: string; lien: string | null }>(`select uid, lien from centiloc_tag where etat <> 'DELETED' and lu_le > now() - interval '1 day' order by uid`))
    .filter((t) => !lienVersQuidVinum(t.lien, t.uid)).slice(0, 200);
  let poses = 0;
  for (const t of tags) {
    const lien = `${base}${cheminTag(t.uid)}`;
    try { await poserLienTag(r, t.uid, lien); } catch (e) { revalidatePath('/admin/tags'); return { erreur: `${poses} lien(s) posé(s), puis Centiloc a refusé le tag ${t.uid} : ${(e as Error).message}` }; }
    await requete(`update centiloc_tag set lien_precedent = coalesce(lien_precedent, lien, ''), lien = $2 where uid = $1`, [t.uid, lien]);
    poses++;
  }
  revalidatePath('/admin/tags');
  revalidatePath('/admin/super/centiloc');
  return { ok: poses ? `${poses} tag(s) mènent maintenant à Quid Vinum.` : 'Tous les tags connus mènent déjà à Quid Vinum.' };
}

/** Cookie qui porte, deux minutes, le code d'accès qui vient d'être créé : il n'est montré qu'une fois. */
const COOKIE_CODE_APP = 'qv_code_app';

/** Crée un code d'accès pour l'app iPhone. Il s'affiche une seule fois, juste après. */
export async function creerAccesApp(f: FormData): Promise<Retour> {
  const u = await exigerAdmin();
  const code = await creerAcces(requete, String(f.get('nom') ?? ''), u.email);
  (await cookies()).set(COOKIE_CODE_APP, code, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/admin/tags', maxAge: 120 });
  revalidatePath('/admin/tags');
}

export async function retirerAccesApp(id: number): Promise<Retour> {
  await exigerAdmin();
  await retirerAcces(requete, id);
  revalidatePath('/admin/tags');
  return { ok: 'Accès retiré : cette app ne peut plus se relier.' };
}
