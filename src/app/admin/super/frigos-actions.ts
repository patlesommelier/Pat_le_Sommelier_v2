'use server';
// Super-admin — parc des frigos : l'état d'un frigo (en service, au dépôt, en maintenance), posé dans WineMS depuis Quid Vinum.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { changerCycleFrigo, CYCLES_FRIGO } from '@/lib/frigos/winems';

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
