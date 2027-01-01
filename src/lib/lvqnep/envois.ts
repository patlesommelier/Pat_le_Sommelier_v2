// Envois des bouteilles à balise Bluetooth, et leurs statuts :
//  1. « Au chai » : le vigneron associe une balise à chaque bouteille (espace producteur, rubrique « Association ») ;
//  2. « En transit » : il envoie des bouteilles au chai à l'entrepôt de LVQNEP, avec le capteur de température (rubrique « Envois ») ;
//  3. « En stock » : le boîtier de l'entrepôt entend les balises, bouteilles reçues (voir recevoirALEntrepot) ;
//  4. « En transit » : LVQNEP envoie des bouteilles en stock à un restaurant (super-admin, « Envois ») ;
//  5. « Au restaurant » : le Pi d'un frigo du restaurant les entend, elles entrent dans ce frigo (voir recevoirAuRestaurant).
// Sans « server-only » : la base est passée en paramètre, testé seul.
import { randomBytes } from 'node:crypto';
import type { Base } from '../centiloc/releve';
import { appairerBeacon, libererBeacon, macDuQr, macLisible } from '../frigos/ble';

/** Un vin du producteur, tous millésimes confondus (le millésime se saisit ensuite). */
export interface VinAAssocier { id: string; libelle: string; contenance: string | null; etiquette_url: string | null }

interface LigneVin { id: string; libelle: string; millesime: string | null; contenance: string | null; etiquette_url: string | null }

const lignesVins = (q: Base, distributeurId: string, producteurId: string) => q<LigneVin>(
  `select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, nullif(v.millesime, 'NM') as millesime,
          v.contenance, coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url
     from distributeur_vin v left join cuvee c on c.id = v.cuvee_id
    where v.distributeur_id = $1 and v.producteur_id = $2 and v.archive_le is null
    order by 2, v.contenance, v.millesime desc nulls last`, [distributeurId, producteurId]);

const cleVin = (l: { libelle: string; contenance: string | null }) => `${l.libelle.toLowerCase()}|${l.contenance ?? ''}`;

/** Vins du producteur au catalogue de LVQNEP (hors archivés), un par nom et contenance, sans millésime. */
export async function vinsAAssocier(q: Base, distributeurId: string, producteurId: string): Promise<VinAAssocier[]> {
  const vus = new Map<string, VinAAssocier>();
  for (const l of await lignesVins(q, distributeurId, producteurId)) {
    const cle = cleVin(l);
    const deja = vus.get(cle);
    if (!deja) vus.set(cle, { id: l.id, libelle: l.libelle, contenance: l.contenance, etiquette_url: l.etiquette_url });
    else if (!deja.etiquette_url && l.etiquette_url) deja.etiquette_url = l.etiquette_url;
  }
  return [...vus.values()];
}

/** Millésime saisi : une année plausible, ou null (non millésimé). undefined : illisible. */
export function lireMillesime(texte: unknown): number | null | undefined {
  const t = String(texte ?? '').trim();
  if (!t || /^nm$/i.test(t)) return null;
  const n = Number(t);
  return Number.isInteger(n) && n > 1900 && n < 2100 ? n : undefined;
}

/**
 * Associe la balise d'un QR code à une bouteille du producteur. Le vin choisi est complété par le millésime saisi : la ligne
 * du catalogue de ce millésime si elle existe, sinon celle choisie. Une balise libre, ou déjà associée par ce producteur à une
 * bouteille pas encore envoyée (correction) ; jamais une balise utilisée ailleurs.
 */
export async function associerBalise(q: Base, a: { producteurId: string; distributeurId: string; distributeurVinId: string; millesime: number | null; qr: string; maintenant?: Date }):
  Promise<{ ok?: string; erreur?: string; mac?: string }> {
  const mac = macDuQr(a.qr);
  if (!mac) return { erreur: 'Ce QR code n’est pas celui d’une balise.' };
  const lignes = await lignesVins(q, a.distributeurId, a.producteurId);
  const choisi = lignes.find((l) => l.id === a.distributeurVinId);
  if (!choisi) return { erreur: 'Choisissez d’abord un de vos vins.' };
  const memeVin = lignes.filter((l) => cleVin(l) === cleVin(choisi));
  const vin = memeVin.find((l) => (l.millesime ?? null) === (a.millesime == null ? null : String(a.millesime))) ?? choisi;
  const [b] = await q<{ distributeur_vin_id: string | null; frigo_id: string | null; entrepot_id: string | null; reference: boolean; producteur_id: string | null; envoyee: boolean }>(
    `select b.distributeur_vin_id, b.frigo_id, b.entrepot_id, b.reference_frigo_id is not null as reference, bb.producteur_id,
            exists (select 1 from envoi_bouteille eb where eb.bouteille_id = b.bouteille_id) as envoyee
       from beacon_ble b left join beacon_bouteille bb on bb.id = b.bouteille_id and bb.fin_le is null where b.mac = $1`, [mac]);
  const lisible = macLisible(mac);
  if (b?.reference) return { erreur: `La balise ${lisible} sert de référence de température dans un frigo : prenez-en une autre.`, mac };
  if (b?.distributeur_vin_id) {
    if (b.producteur_id !== a.producteurId || b.frigo_id || b.entrepot_id) return { erreur: `La balise ${lisible} est déjà sur une autre bouteille : prenez-en une autre.`, mac };
    if (b.envoyee) return { erreur: `La balise ${lisible} est sur une bouteille déjà envoyée.`, mac };
  }
  const r = await appairerBeacon(q, { qr: a.qr, distributeurVinId: vin.id, millesime: a.millesime, frigoId: null, entrepotId: null, maintenant: a.maintenant });
  if (r.erreur) return { erreur: r.erreur, mac };
  await q(`update beacon_bouteille set producteur_id = $2 where id = (select bouteille_id from beacon_ble where mac = $1)`, [mac, a.producteurId]);
  return { ok: `${vin.libelle}${a.millesime ? ` ${a.millesime}` : ''}`, mac };
}

export interface BouteillePrete { mac: string; bouteille_id: string; libelle: string | null; millesime: number | null; appaire_le: string; etiquette_url: string | null }

/** Bouteilles associées par le producteur, pas encore envoyées (ni à l'entrepôt, ni dans un frigo). */
export const bouteillesPretes = (q: Base, producteurId: string) => q<BouteillePrete>(
  `select b.mac, bb.id as bouteille_id, bb.libelle, bb.millesime, bb.appaire_le::text, coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url
     from beacon_ble b join beacon_bouteille bb on bb.id = b.bouteille_id and bb.fin_le is null
     left join distributeur_vin v on v.id = bb.distributeur_vin_id left join cuvee c on c.id = v.cuvee_id
    where bb.producteur_id = $1 and b.frigo_id is null and b.entrepot_id is null
      and not exists (select 1 from envoi_bouteille eb where eb.bouteille_id = bb.id)
    order by bb.libelle, bb.millesime, bb.appaire_le`, [producteurId]);

/** Retire la balise d'une bouteille pas encore envoyée (erreur d'association) : la balise redevient libre. */
export async function retirerBalise(q: Base, producteurId: string, mac: string): Promise<boolean> {
  const prete = (await bouteillesPretes(q, producteurId)).find((b) => b.mac === mac);
  if (!prete) return false;
  await libererBeacon(q, mac);
  return true;
}

/** Texte lu sur le QR code d'un capteur : son adresse MAC si on la trouve, sinon le texte (court). */
export function identifiantAppareil(texte: unknown): string | null {
  const t = String(texte ?? '').trim();
  if (!t) return null;
  const mac = macDuQr(t);
  return mac ? macLisible(mac) : t.slice(0, 80);
}

/** Envoie des bouteilles au chai du producteur (celles choisies, toutes si `macs` est absent) à l'entrepôt d'un distributeur,
 *  avec le capteur de température de l'envoi. Elles passent « En transit » jusqu'à leur réception. */
export async function creerEnvoi(q: Base, e: { producteurId: string; distributeurId: string; compteId: string | null; capteur?: unknown; macs?: string[]; maintenant?: Date }):
  Promise<{ ok?: string; erreur?: string; id?: string }> {
  const auChai = await bouteillesPretes(q, e.producteurId);
  const choisies = e.macs ? new Set(e.macs) : null;
  const pretes = choisies ? auChai.filter((b) => choisies.has(b.mac)) : auChai;
  if (!pretes.length) return { erreur: auChai.length ? 'Cochez au moins une bouteille à envoyer.' : 'Aucune bouteille à envoyer : associez d’abord les balises.' };
  const capteur = identifiantAppareil(e.capteur);
  if (!capteur) return { erreur: 'Scannez le QR code du capteur de température avant d’envoyer.' };
  const id = `env-${randomBytes(5).toString('hex')}`;
  await q(`insert into envoi (id, producteur_id, distributeur_id, cree_par, envoye_le, capteur) values ($1, $2, $3, $4, $5::timestamptz, $6)`,
    [id, e.producteurId, e.distributeurId, e.compteId, e.maintenant ?? new Date(), capteur]);
  for (const b of pretes) await q('insert into envoi_bouteille (envoi_id, bouteille_id, mac) values ($1, $2, $3)', [id, b.bouteille_id, b.mac]);
  return { ok: `Envoi parti : ${pretes.length} bouteille${pretes.length > 1 ? 's' : ''} en transit.`, id };
}

export interface EnvoiProducteur {
  id: string; envoye_le: string; recu_le: string | null; destination: string; capteur: string | null;
  total: number; recues: number; bouteilles: { libelle: string | null; millesime: number | null; mac: string; recue_le: string | null }[];
}

/** Les envois du producteur (vers l'entrepôt), les plus récents d'abord, avec leurs bouteilles. */
export const envoisProducteur = (q: Base, producteurId: string) =>
  chargerEnvois(q, 'e.producteur_id = $1 and e.restaurant_id is null', producteurId, 'd.nom');

/** Les envois de LVQNEP depuis son entrepôt vers les restaurants ; destination = le restaurant. */
export const envoisVersRestaurants = (q: Base, distributeurId: string) =>
  chargerEnvois(q, 'e.distributeur_id = $1 and e.restaurant_id is not null', distributeurId, 'r.nom');

async function chargerEnvois(q: Base, condition: string, param: string, destination: string): Promise<EnvoiProducteur[]> {
  const envois = await q<Omit<EnvoiProducteur, 'bouteilles'>>(
    `select e.id, e.envoye_le::text, e.recu_le::text, ${destination} as destination, e.capteur,
            count(eb.*)::int as total, count(eb.recue_le)::int as recues
       from envoi e join distributeur d on d.id = e.distributeur_id left join restaurant r on r.id = e.restaurant_id
       left join envoi_bouteille eb on eb.envoi_id = e.id
      where ${condition} group by e.id, d.nom, r.nom order by e.envoye_le desc limit 50`, [param]);
  if (!envois.length) return [];
  const lignes = await q<{ envoi_id: string; libelle: string | null; millesime: number | null; mac: string; recue_le: string | null }>(
    `select eb.envoi_id, bb.libelle, bb.millesime, eb.mac, eb.recue_le::text from envoi_bouteille eb join beacon_bouteille bb on bb.id = eb.bouteille_id
      where eb.envoi_id = any($1::text[]) order by bb.libelle, bb.millesime, eb.mac`, [envois.map((e) => e.id)]);
  return envois.map((e) => ({ ...e, bouteilles: lignes.filter((l) => l.envoi_id === e.id).map(({ envoi_id: _, ...l }) => l) }));
}

export interface BouteilleEnStock extends BouteillePrete { producteur: string | null }

/** Bouteilles en stock dans l'entrepôt d'un distributeur : balise appairée, entendue ou reçue là, pas dans un envoi en cours. */
export const bouteillesEnStock = (q: Base, distributeurId: string) => q<BouteilleEnStock>(
  `select b.mac, bb.id as bouteille_id, bb.libelle, bb.millesime, bb.appaire_le::text, coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url,
          coalesce(p.nom, v.producteur_texte) as producteur
     from beacon_ble b join beacon_bouteille bb on bb.id = b.bouteille_id and bb.fin_le is null
     left join distributeur_vin v on v.id = bb.distributeur_vin_id left join cuvee c on c.id = v.cuvee_id left join producteur p on p.id = v.producteur_id
    where b.entrepot_id = $1 and b.frigo_id is null
      and not exists (select 1 from envoi_bouteille eb where eb.bouteille_id = bb.id and eb.recue_le is null)
    order by bb.libelle, bb.millesime, b.mac`, [distributeurId]);

/**
 * Envoie des bouteilles en stock à un restaurant : elles quittent l'entrepôt (« En transit ») jusqu'à ce qu'un frigo du
 * restaurant les entende. Le frigo n'est pas choisi : c'est celui dont le Pi entend la balise au-dessus de son seuil.
 */
export async function creerEnvoiRestaurant(q: Base, e: { distributeurId: string; restaurantId: string; compteId: string | null; capteur?: unknown; macs: string[]; maintenant?: Date }):
  Promise<{ ok?: string; erreur?: string; id?: string }> {
  const [resto] = await q<{ nom: string }>('select nom from restaurant where id = $1', [e.restaurantId]);
  if (!resto) return { erreur: 'Choisissez le restaurant.' };
  const choisies = new Set(e.macs);
  const pretes = (await bouteillesEnStock(q, e.distributeurId)).filter((b) => choisies.has(b.mac));
  if (!pretes.length) return { erreur: 'Cochez ou scannez au moins une bouteille en stock.' };
  const capteur = identifiantAppareil(e.capteur);
  if (!capteur) return { erreur: 'Scannez le QR code du capteur de température avant d’envoyer.' };
  const id = `env-${randomBytes(5).toString('hex')}`;
  await q(`insert into envoi (id, producteur_id, distributeur_id, restaurant_id, cree_par, envoye_le, capteur) values ($1, null, $2, $3, (select id from compte where id = $4::uuid), $5::timestamptz, $6)`,
    [id, e.distributeurId, e.restaurantId, e.compteId, e.maintenant ?? new Date(), capteur]);
  for (const b of pretes) await q('insert into envoi_bouteille (envoi_id, bouteille_id, mac) values ($1, $2, $3)', [id, b.bouteille_id, b.mac]);
  await q('update beacon_ble set entrepot_id = null where mac = any($1::text[]) and frigo_id is null', [pretes.map((b) => b.mac)]);
  return { ok: `Envoi parti vers ${resto.nom} : ${pretes.length} bouteille${pretes.length > 1 ? 's' : ''} en transit.`, id };
}
