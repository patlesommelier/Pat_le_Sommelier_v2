'use server';
// Super-admin — parc des frigos : l'état d'un frigo (en service, au dépôt, en maintenance), posé dans WineMS depuis Quid Vinum.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { changerCycleFrigo, CYCLES_FRIGO } from '@/lib/frigos/winems';
import { poserLienTag, reglagesCentiloc } from '@/lib/centiloc/client';
import { cheminTag, lienVersQuidVinum } from '@/lib/centiloc/lien';
import { adresseSite } from '@/lib/comptes/comptes';
import { obstaclesBascule } from '@/lib/frigos/source-quidvinum';

export async function changerEtatFrigo(frigoId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const cycle = Number(f.get('cycle'));
  const [frigo] = await requete<{ restaurant_id: string }>('select restaurant_id from frigo where id = $1', [frigoId]);
  if (!frigo) return { erreur: 'Frigo introuvable.' };
  const refus = await changerCycleFrigo(frigoId, cycle);
  if (refus) return { erreur: refus };
  revalidatePath('/admin/super/centiloc');
  revalidatePath(`/admin/${frigo.restaurant_id}/frigos`);
  return { ok: `État enregistré dans WineMS : ${CYCLES_FRIGO.find(([c]) => c === cycle)![1]}.` };
}

/**
 * Fait pointer un tag vers Quid Vinum : approcher un téléphone de la bouteille ouvre alors /t/<tag>. L'ancien lien est gardé
 * pour pouvoir y revenir. Seule écriture de Quid Vinum chez Centiloc, un tag à la fois.
 */
export async function lierTagAQuidVinum(uid: string): Promise<Retour> {
  await exigerAdmin();
  const r = reglagesCentiloc();
  if (!r) return { erreur: 'L’accès à Centiloc n’est pas réglé.' };
  const [tag] = await requete<{ lien: string | null }>('select lien from centiloc_tag where uid = $1', [uid]);
  if (!tag) return { erreur: 'Tag inconnu du dernier relevé.' };
  if (lienVersQuidVinum(tag.lien, uid)) return { ok: 'Ce tag mène déjà à Quid Vinum.' };
  const lien = `${await adresseSite(cheminTag(uid))}${cheminTag(uid)}`;
  if (!lien.startsWith('https://')) return { erreur: 'L’adresse publique du site n’est pas en https : lien non posé.' };
  try { await poserLienTag(r, uid, lien); } catch (e) { return { erreur: (e as Error).message }; }
  await requete('update centiloc_tag set lien_precedent = coalesce(lien_precedent, lien, \'\'), lien = $2 where uid = $1', [uid, lien]);
  revalidatePath('/admin/super/centiloc');
  return { ok: 'Lien posé. Approchez l’iPhone de la bouteille pour vérifier.' };
}

/** Remet sur un tag le lien qu'il avait avant de pointer vers Quid Vinum. */
export async function remettreLienTag(uid: string): Promise<Retour> {
  await exigerAdmin();
  const r = reglagesCentiloc();
  if (!r) return { erreur: 'L’accès à Centiloc n’est pas réglé.' };
  const [tag] = await requete<{ lien_precedent: string | null }>('select lien_precedent from centiloc_tag where uid = $1', [uid]);
  if (!tag || tag.lien_precedent == null) return { erreur: 'Aucun ancien lien enregistré pour ce tag.' };
  try { await poserLienTag(r, uid, tag.lien_precedent); } catch (e) { return { erreur: (e as Error).message }; }
  await requete('update centiloc_tag set lien = nullif(lien_precedent, \'\'), lien_precedent = null where uid = $1', [uid]);
  revalidatePath('/admin/super/centiloc');
  return { ok: 'Ancien lien remis.' };
}

/**
 * Bascule d'un frigo : ses bouteilles, ses ventes et sa facturation suivent le relevé Centiloc et les tags associés dans
 * Quid Vinum, au lieu de WineMS. Refusée tant qu'une bouteille présente serait perdue de vue (elle serait vendue à tort).
 * Le retour à WineMS est toujours possible.
 */
export async function changerSourceFrigo(frigoId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const source = String(f.get('source') ?? '');
  if (source !== 'winems' && source !== 'quidvinum') return { erreur: 'Source inconnue.' };
  const [frigo] = await requete<{ restaurant_id: string; source: string }>('select restaurant_id, source from frigo where id = $1', [frigoId]);
  if (!frigo) return { erreur: 'Frigo introuvable.' };
  if (frigo.source === source) return { ok: 'Rien à changer.' };
  if (source === 'quidvinum') {
    const obstacles = await obstaclesBascule(requete, frigoId);
    if (obstacles.length) return { erreur: `Bascule refusée. ${obstacles.join(' ')}` };
  }
  await requete('update frigo set source = $2 where id = $1', [frigoId, source]);
  revalidatePath('/admin/super/centiloc');
  revalidatePath(`/admin/${frigo.restaurant_id}/frigos`);
  return { ok: source === 'quidvinum' ? 'Ce frigo est maintenant suivi et facturé par Quid Vinum.' : 'Ce frigo est de nouveau suivi par WineMS.' };
}
