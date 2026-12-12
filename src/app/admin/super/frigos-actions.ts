'use server';
// Super-admin — parc des frigos : l'état d'un frigo (en service, au dépôt, en maintenance), posé dans WineMS depuis Quid Vinum.
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { changerCycleFrigo, CYCLES_FRIGO, vinsDuFrigoDansLaCave } from '@/lib/frigos/winems';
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

/**
 * Prix des vins du frigo pour un restaurant (fiche du restaurant) : son prix d'achat (prix_<vin>) et son prix de vente sur la
 * carte (vente_<vin>), HTVA. Les deux vides : le vin n'a plus de prix convenu avec ce restaurant. Les bouteilles du frigo et la
 * cave du restaurant suivent tout de suite.
 */
export async function enregistrerPrixFrigoRestaurant(resto: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const lire = (k: string): number | null | undefined => {
    const v = f.get(k);
    if (typeof v !== 'string' || !v.trim()) return null;
    const n = Number(v.replace(/\s|€/g, '').replace(',', '.'));
    return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined;
  };
  const ids = [...f.keys()].filter((k) => k.startsWith('prix_')).map((k) => k.slice(5));
  // Seulement des vins de LVQNEP : c'est lui qui met les bouteilles en consignation.
  const connus = new Set((await requete<{ id: string }>(
    `select v.id from distributeur_vin v join distributeur d on d.id = v.distributeur_id where lower(d.nom) like '%lvqnep%' and v.id = any($1)`, [ids])).map((v) => v.id));
  let illisibles = 0;
  for (const id of ids.filter((x) => connus.has(x))) {
    const prix = lire(`prix_${id}`), vente = lire(`vente_${id}`);
    if (prix === undefined || vente === undefined) { illisibles++; continue; }
    if (prix == null && vente == null) await requete('delete from distributeur_vin_prix_restaurant where distributeur_vin_id = $1 and restaurant_id = $2', [id, resto]);
    else await requete(`insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente) values ($1, $2, $3, $4)
                        on conflict (distributeur_vin_id, restaurant_id) do update set prix = excluded.prix, prix_vente = excluded.prix_vente`, [id, resto, prix, vente]);
  }
  await vinsDuFrigoDansLaCave(resto).catch((e) => console.error('[frigos]', (e as Error).message));
  revalidatePath(`/admin/super/restaurants/${resto}`);
  revalidatePath(`/admin/${resto}/frigos`);
  return illisibles ? { erreur: `Enregistré, sauf ${illisibles} vin${illisibles > 1 ? 's' : ''} au prix illisible (écrivez par exemple 12,50).` } : { ok: 'Prix des vins du frigo enregistrés.' };
}

/** Remise d'un restaurant chez LVQNEP (fiche du restaurant) : un pourcentage sur le prix restaurant de la cave ; vide : pas de remise. */
export async function enregistrerRemiseLvqnep(resto: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const v = f.get('remise');
  const texte = typeof v === 'string' ? v.replace(/\s|%/g, '').replace(',', '.') : '';
  const remise = texte === '' ? null : Number(texte);
  if (remise != null && !(Number.isFinite(remise) && remise >= 0 && remise < 100)) return { erreur: 'La remise doit être un pourcentage, par exemple 8 (ou vide : pas de remise).' };
  const r = await requete(
    `update fournisseur f set remise = $2 from distributeur d
      where d.id = f.distributeur_id and lower(d.nom) like '%lvqnep%' and f.restaurant_id = $1 returning f.id`, [resto, remise == null ? null : Math.round(remise * 100) / 100]);
  if (!r.length) return { erreur: 'Ce restaurant n’a pas LVQNEP parmi ses distributeurs.' };
  revalidatePath(`/admin/super/restaurants/${resto}`);
  revalidatePath(`/admin/${resto}/stocks`);
  return { ok: remise == null ? 'Remise retirée.' : `Remise de ${String(remise).replace('.', ',')} % enregistrée.` };
}
