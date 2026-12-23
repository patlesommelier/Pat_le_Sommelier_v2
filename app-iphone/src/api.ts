// Appels au site Quid Vinum. Le code d'accès (qv_…) est créé dans « Tags et bouteilles » de l'admin.
import * as SecureStore from 'expo-secure-store';

export const SERVEUR_PAR_DEFAUT = 'https://quidvinum.com';
const CLE_CODE = 'qv-code';
const CLE_SERVEUR = 'qv-serveur';

export interface Acces { code: string; serveur: string }

export async function accesEnregistre(): Promise<Acces | null> {
  const code = await SecureStore.getItemAsync(CLE_CODE);
  if (!code) return null;
  return { code, serveur: (await SecureStore.getItemAsync(CLE_SERVEUR)) ?? SERVEUR_PAR_DEFAUT };
}

export async function enregistrerAcces(a: Acces) {
  await SecureStore.setItemAsync(CLE_CODE, a.code);
  await SecureStore.setItemAsync(CLE_SERVEUR, a.serveur);
}

export async function oublierAcces() {
  await SecureStore.deleteItemAsync(CLE_CODE);
}

export class ErreurApi extends Error {
  constructor(message: string, public statut: number) { super(message); }
}

async function appel<T>(a: Acces, chemin: string, corps?: unknown): Promise<T> {
  let rep: Response;
  try {
    rep = await fetch(`${a.serveur.replace(/\/+$/, '')}${chemin}`, {
      method: corps === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${a.code}`, ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  } catch {
    throw new ErreurApi('Pas de connexion au serveur.', 0);
  }
  const json = await rep.json().catch(() => null) as (T & { erreur?: string }) | null;
  if (!rep.ok || !json) throw new ErreurApi(json?.erreur ?? `Erreur du serveur (${rep.status}).`, rep.status);
  return json;
}

export interface Vin { cle: string; nom: string; producteur: string | null; millesimes: number[]; lignes: { id: string; millesime: number | null }[] }
export type StatutTag = 'associe' | 'deja' | 'autre-vin' | 'invalide';
export interface ResultatTag { uid: string; statut: StatutTag; vin?: string; ancien?: string }
export interface VinFrigo { nom: string; producteur: string | null; millesime: string | number | null; bouteilles: number; image_url: string | null }
export interface Frigo {
  id: string; nom: string; restaurant: string; restaurant_id: string; emplacement: string | null;
  cycle: number; statut: number | null; statut_depuis: string | null; source: string;
  temperature: number | null; temperature_le: string | null; bouteilles: number; vins: VinFrigo[];
}

export const listerVins = (a: Acces) => appel<{ vins: Vin[] }>(a, '/api/app/vins').then((r) => r.vins);
export const associerTags = (a: Acces, vin: string, millesime: number | null, uids: string[], remplacer = false) =>
  appel<{ resultats: ResultatTag[] }>(a, '/api/app/tags', { vin, millesime, uids, remplacer }).then((r) => r.resultats);
export const listerFrigos = (a: Acces) => appel<{ frigos: Frigo[]; releve_le: string | null }>(a, '/api/app/frigos');
export const changerCycle = (a: Acces, id: string, cycle: 0 | 1 | 2) => appel<{ ok: true }>(a, `/api/app/frigos/${id}`, { cycle });

export interface FrigoBle { id: string; nom: string; restaurant: string }
export interface ResultatBeacon { statut: 'associe' | 'invalide' | 'occupe'; mac?: string; message: string; qr: string }
export const listerFrigosBle = (a: Acces) => appel<{ frigos: FrigoBle[] }>(a, '/api/app/beacons').then((r) => r.frigos);
export const appairerBeacon = (a: Acces, vin: string, millesime: number | null, frigo: string, qr: string) =>
  appel<Omit<ResultatBeacon, 'qr'>>(a, '/api/app/beacons', { vin, millesime, frigo, qr }).then((r) => ({ ...r, qr }));

export interface BouteilleRendue { vin: string; millesime: string | null; frigo: string; restaurant: string; sortie: boolean }
/** Sans confirmer : la bouteille trouvée. Avec : rendue à LVQNEP (sortie du frigo sans facture, remise en stock). */
export const rendreBouteille = (a: Acces, cible: { tag?: string; qr?: string }, confirmer: boolean) =>
  appel<{ bouteille: BouteilleRendue; ok?: true }>(a, '/api/app/retour', { ...cible, confirmer });
export type StatutReinit = 'reinitialise' | 'deja-libre' | 'dans-frigo' | 'pas-encore-vendue' | 'invalide';
export interface ResultatReinit { uid: string; statut: StatutReinit; vin?: string; frigo?: string }
export const reinitialiserTags = (a: Acces, uids: string[]) =>
  appel<{ resultats: ResultatReinit[] }>(a, '/api/app/tags/reinitialiser', { uids }).then((r) => r.resultats);

export interface ChoixAlertes { retraits: boolean; ventes: boolean; anomalies: boolean }
export const inscrireAlertes = (a: Acces, token: string, choix: ChoixAlertes) =>
  appel<{ ok: true } & ChoixAlertes>(a, '/api/app/appareil', { token, ...choix });
export const alerteEssai = (a: Acces, token: string) => appel<{ ok: true }>(a, '/api/app/appareil/essai', { token });
