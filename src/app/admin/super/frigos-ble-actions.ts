'use server';
// Super-admin — frigos Bluetooth : boîtiers (Raspberry Pi), réglages de détection, appairage des beacons aux vins.
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import type { Retour } from '@/components/admin/FormulaireAdmin';
import { appairerBeacon, destinationAppairage, empreinteJetonBoitier, libererBeacon, nouveauJetonBoitier } from '@/lib/frigos/ble';
import { adresseSite } from '@/lib/comptes/comptes';

const PAGE = '/admin/super/frigos-ble';
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };

/** Le jeton est montré une seule fois, avec ce qu'il faut copier sur le Pi. */
/** Le nouveau jeton d'un boîtier : seul dans un cadre à copier, avec le nom du boîtier (pour ne pas le coller dans un autre Pi). */
async function messageJeton(jeton: string, nom: string): Promise<{ ok: string; copier: string }> {
  const url = `${await adresseSite('/api')}/api/frigos/ble`;
  return { ok: `Nouveau jeton du boîtier « ${nom} », affiché une seule fois : copiez-le maintenant dans les réglages de CE Pi (QV_JETON). Adresse du site (QV_URL) : ${url}. L’ancien jeton de ce boîtier ne marche plus.`, copier: jeton };
}

/**
 * Nouveau boîtier, relié à un frigo existant, ou à un nouveau frigo créé pour le restaurant choisi (suivi par Quid Vinum).
 */
/**
 * Lieu choisi dans le formulaire : un frigo existant, un nouveau frigo (créé pour le restaurant choisi), l'entrepôt d'un
 * distributeur (« entrepot:<id> ») ou aucun (chez le vigneron, en transport). Sans frigo, le boîtier alimente seulement
 * l'historique des bouteilles : ni présence ni vente.
 */
async function lieuDuFormulaire(f: FormData): Promise<{ frigo: string | null; distributeur: string | null } | { erreur: string }> {
  const choix = txt(f, 'frigo');
  if (!choix || choix === 'aucun') return { frigo: null, distributeur: null };
  if (choix.startsWith('entrepot:')) return { frigo: null, distributeur: choix.slice('entrepot:'.length) };
  if (choix !== 'nouveau') return { frigo: choix, distributeur: null };
  const resto = txt(f, 'restaurant');
  if (!resto) return { erreur: 'Choisissez le restaurant du nouveau frigo.' };
  const frigo = `ble-${randomUUID().slice(0, 8)}`;
  await requete(`insert into frigo (id, restaurant_id, nom, capacite, statut, synchro_le, cycle, source) values ($1, $2, $3, 48, 1, now(), 0, 'quidvinum')`,
    [frigo, resto, txt(f, 'frigo_nom') ?? 'Frigo']);
  return { frigo, distributeur: null };
}

export async function creerBoitier(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const nom = txt(f, 'nom') ?? 'Raspberry Pi';
  const lieu = await lieuDuFormulaire(f);
  if ('erreur' in lieu) return lieu;
  const jeton = nouveauJetonBoitier();
  await requete('insert into boitier_ble (id, frigo_id, distributeur_id, nom, jeton) values ($1, $2, $3, $4, $5)',
    [`pi-${randomUUID().slice(0, 8)}`, lieu.frigo, lieu.distributeur, nom.slice(0, 60), empreinteJetonBoitier(jeton)]);
  revalidatePath(PAGE);
  return messageJeton(jeton, nom.slice(0, 60));
}

/**
 * Boîtier déplacé (autre frigo, entrepôt, transport) : son jeton reste le même, rien à changer sur le Pi. Les bouteilles
 * appairées à l'ancien frigo n'en sortent pas toutes seules (plus aucun relevé de ce frigo) : libérez-les avant.
 */
export async function deplacerBoitier(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const lieu = await lieuDuFormulaire(f);
  if ('erreur' in lieu) return lieu;
  const nom = txt(f, 'nom');
  await requete('update boitier_ble set frigo_id = $2, distributeur_id = $3, nom = coalesce($4, nom) where id = $1',
    [id, lieu.frigo, lieu.distributeur, nom?.slice(0, 60) ?? null]);
  revalidatePath(PAGE);
  return { ok: 'Boîtier déplacé : le nouveau lieu s’applique au prochain relevé du Pi (jeton inchangé).' };
}

/** Nouveau jeton (Pi réinstallé, jeton perdu) : l'ancien ne marche plus. */
export async function renouvelerJeton(id: string): Promise<Retour> {
  await exigerAdmin();
  const jeton = nouveauJetonBoitier();
  const [b] = await requete<{ nom: string }>('update boitier_ble set jeton = $2 where id = $1 returning nom', [id, empreinteJetonBoitier(jeton)]);
  revalidatePath(PAGE);
  return messageJeton(jeton, b?.nom ?? id);
}

export async function supprimerBoitier(id: string): Promise<Retour> {
  await exigerAdmin();
  await requete('delete from boitier_ble where id = $1', [id]);
  revalidatePath(PAGE);
  return { ok: 'Boîtier supprimé : son jeton ne marche plus.' };
}

/** Seuil de signal et délai de sortie d'un frigo. */
export async function reglerDetection(frigoId: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const seuil = Number(txt(f, 'seuil')), delai = Number(txt(f, 'delai'));
  if (!Number.isInteger(seuil) || seuil > -30 || seuil < -110) return { erreur: 'Seuil : un nombre entre -110 et -30 (dBm).' };
  if (!Number.isInteger(delai) || delai < 30 || delai > 3600) return { erreur: 'Délai : entre 30 et 3600 secondes.' };
  await requete('update frigo set ble_seuil_rssi = $2, ble_delai_sortie_s = $3 where id = $1', [frigoId, seuil, delai]);
  revalidatePath(PAGE);
  return { ok: 'Réglages enregistrés : ils s’appliquent au prochain relevé.' };
}

/** Appairage d'un beacon (QR code ou adresse de l'étiquette) à un vin et un millésime, dans un frigo ou en stock dans un entrepôt. */
export async function appairer(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const vin = txt(f, 'vin'), frigo = txt(f, 'frigo'), qr = txt(f, 'qr');
  if (!qr || !vin || !frigo) return { erreur: 'Indiquez le beacon, le vin et le frigo.' };
  const m = txt(f, 'millesime');
  const millesime = m && /^\d{4}$/.test(m) ? Number(m) : null;
  const r = await appairerBeacon(requete, { qr, distributeurVinId: vin, millesime, ...destinationAppairage(frigo) });
  revalidatePath(PAGE);
  return r;
}

export async function liberer(mac: string): Promise<Retour> {
  await exigerAdmin();
  await libererBeacon(requete, mac);
  revalidatePath(PAGE);
  return { ok: 'Beacon libéré.' };
}

/** Alerte « manipulée sans sortir » vérifiée sur place : elle disparaît jusqu'à la prochaine manipulation. */
export async function marquerVerifiee(mac: string): Promise<void> {
  await exigerAdmin();
  await requete('update beacon_ble set verifie_le = now() where mac = $1', [mac]);
  revalidatePath(PAGE);
}

/**
 * Beacon de référence d'un frigo (fixé dans le frigo, pas sur une bouteille) : sa température est celle du frigo, montrée
 * dans l'historique des bouteilles ; s'il se réchauffe aussi, une hausse de température n'est pas prise pour une manipulation.
 */
export async function choisirReference(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const mac = txt(f, 'mac'), frigo = txt(f, 'frigo');
  if (!mac) return { erreur: 'Choisissez le beacon.' };
  await requete('update beacon_ble set reference_frigo_id = $2 where mac = $1', [mac, frigo === 'aucun' ? null : frigo]);
  revalidatePath(PAGE);
  return { ok: frigo === 'aucun' ? 'Ce beacon n’est plus la référence d’un frigo.' : 'Beacon de référence enregistré : sa température sera celle du frigo.' };
}
