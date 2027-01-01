'use server';
// Super-admin, « Envois » : LVQNEP envoie des bouteilles en stock dans son entrepôt à un restaurant.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';
import { creerEnvoiRestaurant } from '@/lib/lvqnep/envois';

export async function envoyerAuRestaurant(restaurantId: string, capteur: string, macs: string[]): Promise<{ ok?: string; erreur?: string }> {
  const compte = await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Distributeur LVQNEP introuvable.' };
  const r = await creerEnvoiRestaurant(requete, { distributeurId: d.id, restaurantId: String(restaurantId ?? ''), compteId: compte.id, capteur,
    macs: Array.isArray(macs) ? macs.map(String).slice(0, 2000) : [] });
  if (r.ok) { revalidatePath('/admin/super/envois'); revalidatePath('/admin/super/frigos-ble'); }
  return r;
}
