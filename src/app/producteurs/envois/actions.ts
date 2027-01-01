'use server';
// Espace producteur, rubriques « Association » (associer les balises aux bouteilles, retirer une balise) et « Envois » (envoyer).
// Chaque action vérifie que le compte connecté suit bien ce producteur.
import { revalidatePath } from 'next/cache';
import { requete } from '@/lib/db';
import { producteurConnecte } from '@/lib/lvqnep/portail';
import { lvqnep } from '@/lib/lvqnep/donnees';
import { associerBalise, creerEnvoi, lireMillesime, retirerBalise } from '@/lib/lvqnep/envois';

// Les deux rubriques montrent les bouteilles au chai : on les rafraîchit ensemble.
const rafraichir = () => { revalidatePath('/producteurs/association'); revalidatePath('/producteurs/envois'); };

async function autorise(producteurId: string) {
  const { compte, producteurs } = await producteurConnecte();
  if (!compte || !producteurs.some((p) => p.id === producteurId)) return null;
  const d = await lvqnep();
  return d ? { compte, distributeurId: d.id } : null;
}

export type ResultatScan = { ok?: string; erreur?: string; mac?: string };

export async function scannerBalise(producteurId: string, vin: string, millesime: string, qr: string): Promise<ResultatScan> {
  const a = await autorise(producteurId);
  if (!a) return { erreur: 'Session expirée : reconnectez-vous.' };
  const m = lireMillesime(millesime);
  if (m === undefined) return { erreur: 'Millésime illisible : une année, par exemple 2022.' };
  const r = await associerBalise(requete, { producteurId, distributeurId: a.distributeurId, distributeurVinId: vin, millesime: m, qr });
  if (r.ok) rafraichir();
  return r;
}

export async function retirer(producteurId: string, mac: string): Promise<void> {
  if (!(await autorise(producteurId))) return;
  await retirerBalise(requete, producteurId, mac);
  rafraichir();
}

export async function envoyer(producteurId: string, capteur: string, macs: string[]): Promise<{ ok?: string; erreur?: string }> {
  const a = await autorise(producteurId);
  if (!a) return { erreur: 'Session expirée : reconnectez-vous.' };
  const r = await creerEnvoi(requete, { producteurId, distributeurId: a.distributeurId, compteId: a.compte.id, capteur, macs: Array.isArray(macs) ? macs.map(String).slice(0, 2000) : [] });
  if (r.ok) rafraichir();
  return r;
}
