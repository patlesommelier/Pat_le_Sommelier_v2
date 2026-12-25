// Frigos Bluetooth (BLE) : un Raspberry Pi, son lecteur Bluetooth dans le frigo, écoute les beacons MOKO M1 collés sous les
// bouteilles et envoie toutes les 30 secondes ceux qu'il entend, avec le signal (RSSI). Une bouteille est « dans le frigo »
// tant que son beacon est entendu au-dessus du seuil du frigo ; sous le seuil (ou plus entendue) depuis le délai de sortie,
// elle est notée absente, puis vendue 30 minutes plus tard comme dans les autres frigos (mouvements.ts).
// Étalonnage (lecteur dans le frigo, M1 à 0 dBm) : -54 à -57 dBm dans le frigo porte fermée, -85 à -88 juste devant : seuil -75.
// Sans « server-only » : la base est passée en paramètre, testé seul.
import { createHash, randomBytes } from 'node:crypto';
import type { Base } from '../centiloc/releve';

/** Prix de vente conseillé par défaut d'un vin du frigo : son prix d'achat × 2,2, arrondi à l'euro (quand aucun n'est convenu). */
export const COEF_PRIX_CONSEILLE = 2.2;

/** Adresse MAC telle qu'on la garde : 12 chiffres hexadécimaux en majuscules, sans séparateur. null : illisible. */
export function normaliserMac(brut: string): string | null {
  const mac = String(brut ?? '').trim().replace(/[\s:.\-_]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(mac) ? mac : null;
}

/** Adresse MAC lisible : « 78:50:05:05:AC:6D ». */
export const macLisible = (mac: string) => (mac.match(/../g) ?? []).join(':');

/**
 * Adresse MAC lue dans un QR code ou une étiquette de beacon : le texte entier (« 78500505AC6D »), une adresse avec séparateurs,
 * ou une adresse au milieu d'un texte plus long (lien, champs « MAC: … »). null : aucune adresse trouvée.
 */
export function macDuQr(texte: string): string | null {
  const t = String(texte ?? '').trim();
  const direct = normaliserMac(t);
  if (direct) return direct;
  const avecSeparateurs = t.match(/\b([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}\b/);
  if (avecSeparateurs) return normaliserMac(avecSeparateurs[0]);
  const colle = t.match(/(?:^|[^0-9A-Fa-f])([0-9A-Fa-f]{12})(?![0-9A-Fa-f])/);
  return colle ? normaliserMac(colle[1]) : null;
}

/** Jeton secret d'un boîtier : donné une fois au Pi ; seule son empreinte est gardée. */
export const nouveauJetonBoitier = () => `qvb_${randomBytes(24).toString('base64url')}`;
export const empreinteJetonBoitier = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

/** Signal lissé : moyenne glissante (70 % l'ancien, 30 % le nouveau), pour ne pas réagir à une mesure isolée. */
export const lisser = (ancien: number | null | undefined, nouveau: number) => (ancien == null ? nouveau : Math.round(0.7 * ancien + 0.3 * nouveau));

/** Dans le frigo : entendu au-dessus du seuil depuis moins que le délai de sortie. */
export function dansLeFrigo(fortLe: Date | null, maintenant: Date, delaiSortieS: number): boolean {
  return Boolean(fortLe && maintenant.getTime() - fortLe.getTime() < delaiSortieS * 1000);
}

export interface BeaconEntendu { mac: string; rssi: number; batterie_mv?: number | null }

/** Un relevé envoyé par le Pi : les beacons entendus (le plus fort signal de chacun sur la période), et la version du programme. */
export function lireReleve(corps: unknown): { beacons: BeaconEntendu[]; version: string | null } | null {
  if (!corps || typeof corps !== 'object') return null;
  const c = corps as { beacons?: unknown; version?: unknown };
  if (!Array.isArray(c.beacons)) return null;
  const beacons = new Map<string, BeaconEntendu>();
  for (const b of c.beacons.slice(0, 2000)) {
    const x = b as { mac?: unknown; rssi?: unknown; batterie_mv?: unknown };
    const mac = normaliserMac(String(x?.mac ?? ''));
    const rssi = Number(x?.rssi);
    if (!mac || !Number.isFinite(rssi) || rssi > 20 || rssi < -127) continue;
    const mv = Number(x?.batterie_mv);
    const deja = beacons.get(mac);
    if (!deja || rssi > deja.rssi) beacons.set(mac, { mac, rssi: Math.round(rssi), batterie_mv: Number.isFinite(mv) && mv > 0 && mv < 5000 ? Math.round(mv) : deja?.batterie_mv ?? null });
  }
  return { beacons: [...beacons.values()], version: typeof c.version === 'string' ? c.version.slice(0, 40) : null };
}

/** Le boîtier d'un jeton (Authorization: Bearer …), ou null. */
export async function boitierDuJeton(q: Base, jeton: string | null): Promise<{ id: string; frigo_id: string | null } | null> {
  if (!jeton || !/^qvb_[A-Za-z0-9_-]{20,}$/.test(jeton)) return null;
  const [b] = await q<{ id: string; frigo_id: string | null }>('select id, frigo_id from boitier_ble where jeton = $1', [empreinteJetonBoitier(jeton)]);
  return b ?? null;
}

/**
 * Enregistre un relevé du boîtier, puis met à jour les bouteilles de son frigo (frigo suivi par Quid Vinum, en service) :
 * beacon appairé dans le frigo → bouteille présente (créée à son arrivée, ou revenue) ; sorti depuis le délai → absente.
 * Renvoie le restaurant du frigo (pour enchaîner sur les ventes), ou null.
 */
export async function traiterReleve(q: Base, boitier: { id: string; frigo_id: string | null }, releve: { beacons: BeaconEntendu[]; version: string | null }, maintenant = new Date()): Promise<string | null> {
  await q(`update boitier_ble set vu_le = $2::timestamptz, version = coalesce($3::text, version), beacons_vus = $4::int where id = $1`, [boitier.id, maintenant, releve.version, releve.beacons.length]);
  if (!boitier.frigo_id) return null;
  const [f] = await q<{ id: string; restaurant_id: string; source: string; cycle: number | null; seuil: number; delai: number }>(
    `select id, restaurant_id, source, cycle, ble_seuil_rssi as seuil, ble_delai_sortie_s as delai from frigo where id = $1`, [boitier.frigo_id]);
  if (!f) return null;
  // Le frigo est vu « connecté » à chaque relevé (statut 0) : un Pi qui ne répond plus ne retire aucune bouteille.
  await q(`update frigo set statut = 0, statut_depuis = case when statut is distinct from 0 then $2::timestamptz else statut_depuis end, synchro_le = $2::timestamptz where id = $1`, [f.id, maintenant]);

  // 1. Les beacons entendus : signal, signal lissé (affiché), pile ; « fort » si le signal de la période (le plus fort des
  //    30 dernières secondes, déjà un lissage) passe le seuil du frigo.
  for (const b of releve.beacons) {
    const [avant] = await q<{ rssi_lisse: number | null }>('select rssi_lisse from beacon_ble where mac = $1', [b.mac]);
    const lisse = lisser(avant?.rssi_lisse, b.rssi);
    await q(`insert into beacon_ble (mac, vu_le, fort_le, vu_par, rssi, rssi_lisse, batterie_mv)
             values ($1, $2::timestamptz, case when $4::int >= $7::int then $2::timestamptz end, $3, $4::int, $5::int, $6::int)
             on conflict (mac) do update set vu_le = $2::timestamptz, vu_par = $3, rssi = $4::int, rssi_lisse = $5::int,
               batterie_mv = coalesce($6::int, beacon_ble.batterie_mv),
               fort_le = case when $4::int >= $7::int then $2::timestamptz else beacon_ble.fort_le end`,
      [b.mac, maintenant, boitier.id, b.rssi, lisse, b.batterie_mv ?? null, f.seuil]);
  }
  if (f.source !== 'quidvinum') return f.restaurant_id;

  // 2. Bouteille vendue (sortie depuis 30 minutes, retirée du frigo par les ventes) : son beacon est libéré pour une autre bouteille.
  await q(`update beacon_ble b set distributeur_vin_id = null, millesime = null, frigo_id = null, bouteille_id = null, appaire_le = null
            where b.frigo_id = $1 and b.bouteille_id is not null
              and exists (select 1 from frigo_vente v where v.bouteille_id = b.bouteille_id)
              and not exists (select 1 from frigo_bouteille fb where fb.id = b.bouteille_id)`, [f.id]);

  // 3. Les bouteilles du frigo d'après leurs beacons appairés.
  const appaires = await q<{ mac: string; bouteille_id: string; fort_le: string | null }>(
    `select mac, bouteille_id, fort_le::text from beacon_ble where frigo_id = $1 and distributeur_vin_id is not null and bouteille_id is not null`, [f.id]);
  const presents = appaires.filter((a) => dansLeFrigo(a.fort_le ? new Date(a.fort_le) : null, maintenant, f.delai));
  const sortis = appaires.filter((a) => !presents.includes(a));
  if (presents.length) {
    await q(
      `insert into frigo_bouteille (id, frigo_id, restaurant_id, entree_le, millesime, winems_vin_id, nom, producteur, appellation, couleur, prix_achat, prix_conseille, image_url, distributeur_vin_id)
       select b.bouteille_id, $1, $2, $3::timestamptz, b.millesime, dv.winems_vin_id, dv.libelle, coalesce(p.nom, dv.producteur_texte), dv.appellation, dv.couleur,
              -- Prix d'achat : celui convenu pour ce restaurant, sinon le prix restaurant du catalogue LVQNEP.
              -- Prix de vente conseillé : celui convenu, sinon le prix d'achat × 2,2, arrondi à l'euro.
              coalesce(px.prix, dv.prix_catalogue), coalesce(px.prix_vente, round(coalesce(px.prix, dv.prix_catalogue) * ${COEF_PRIX_CONSEILLE})),
              dv.etiquette_url, dv.id
         from beacon_ble b join distributeur_vin dv on dv.id = b.distributeur_vin_id left join producteur p on p.id = dv.producteur_id
         left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = dv.id and px.restaurant_id = $2
        where b.mac = any($4)
       on conflict (id) do update set absente_depuis = null, prix_achat = coalesce(frigo_bouteille.prix_achat, excluded.prix_achat),
         prix_conseille = coalesce(frigo_bouteille.prix_conseille, excluded.prix_conseille)`,
      [f.id, f.restaurant_id, maintenant, presents.map((a) => a.mac)]);
  }
  // Prix convenus du restaurant sans prix de vente : le prix d'achat × 2,2 (repris ensuite sur la carte, s'il n'y a pas de prix).
  await q(`update distributeur_vin_prix_restaurant px set prix_vente = round(px.prix * ${COEF_PRIX_CONSEILLE})
            where px.restaurant_id = $1 and px.prix_vente is null and px.prix is not null
              and px.distributeur_vin_id in (select distributeur_vin_id from frigo_bouteille where frigo_id = $2)`, [f.restaurant_id, f.id]);
  await q(`update frigo_bouteille set prix_conseille = round(prix_achat * ${COEF_PRIX_CONSEILLE}) where frigo_id = $1 and prix_conseille is null and prix_achat is not null`, [f.id]);
  // Frigo au dépôt ou en maintenance : aucune sortie n'est notée (comme pour les autres frigos).
  if (sortis.length && (f.cycle ?? 0) === 0) {
    for (const a of sortis)
      await q(`update frigo_bouteille set absente_depuis = coalesce(absente_depuis, $2::timestamptz, $3::timestamptz) where id = $1`, [a.bouteille_id, a.fort_le, maintenant]);
  }
  return f.restaurant_id;
}

/**
 * Appaire un beacon (adresse lue sur son QR code ou son étiquette) à un vin du catalogue LVQNEP et à un frigo : il devient une
 * nouvelle bouteille, présente dès que le Pi l'entend dans le frigo. Refusé si le beacon porte déjà une bouteille présente.
 */
export async function appairerBeacon(q: Base, a: { qr: string; distributeurVinId: string; millesime: number | null; frigoId: string; maintenant?: Date }): Promise<{ ok?: string; erreur?: string }> {
  const mac = macDuQr(a.qr);
  if (!mac) return { erreur: 'Adresse du beacon illisible : 12 chiffres et lettres A à F, comme sur son étiquette (ex. 78500505AC6D).' };
  const [actuel] = await q<{ bouteille_id: string | null; present: boolean }>(
    `select b.bouteille_id, exists (select 1 from frigo_bouteille fb where fb.id = b.bouteille_id and fb.absente_depuis is null) as present
       from beacon_ble b where b.mac = $1`, [mac]);
  if (actuel?.present) return { erreur: `Le beacon ${macLisible(mac)} porte déjà une bouteille présente dans un frigo : retirez-la d’abord (« Libérer »).` };
  const maintenant = a.maintenant ?? new Date();
  const bouteille = `ble-${mac}-${Math.floor(maintenant.getTime() / 1000)}`;
  await q(`insert into beacon_ble (mac, qr, distributeur_vin_id, millesime, frigo_id, bouteille_id, appaire_le) values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (mac) do update set qr = excluded.qr, distributeur_vin_id = excluded.distributeur_vin_id, millesime = excluded.millesime,
             frigo_id = excluded.frigo_id, bouteille_id = excluded.bouteille_id, appaire_le = excluded.appaire_le`,
    [mac, a.qr.trim().slice(0, 200), a.distributeurVinId, a.millesime, a.frigoId, bouteille, maintenant]);
  return { ok: `Beacon ${macLisible(mac)} appairé : la bouteille apparaîtra dans le frigo dès que le Pi l’entendra.` };
}

/** Libère un beacon : plus relié à aucune bouteille. Une bouteille encore notée dans le frigo en est retirée, sans vente (correction). */
export async function libererBeacon(q: Base, mac: string): Promise<void> {
  const [b] = await q<{ bouteille_id: string | null }>('select bouteille_id from beacon_ble where mac = $1', [mac]);
  if (b?.bouteille_id) await q('delete from frigo_bouteille where id = $1', [b.bouteille_id]);
  await q(`update beacon_ble set distributeur_vin_id = null, millesime = null, frigo_id = null, bouteille_id = null, appaire_le = null where mac = $1`, [mac]);
}
