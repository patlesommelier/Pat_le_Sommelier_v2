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

import { normaliserMac, macLisible, macDuQr } from './mac';
export { normaliserMac, macLisible, macDuQr };

/** Jeton secret d'un boîtier : donné une fois au Pi ; seule son empreinte est gardée. */
export const nouveauJetonBoitier = () => `qvb_${randomBytes(24).toString('base64url')}`;
export const empreinteJetonBoitier = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

// Pourcentage de la pile : dans ble-historique.ts (sans dépendance serveur, utilisable dans le navigateur).
export { pourcentagePile } from './ble-historique';

/** Signal lissé : moyenne glissante (70 % l'ancien, 30 % le nouveau), pour ne pas réagir à une mesure isolée. */
export const lisser = (ancien: number | null | undefined, nouveau: number) => (ancien == null ? nouveau : Math.round(0.7 * ancien + 0.3 * nouveau));

/** Dans le frigo : entendu au-dessus du seuil depuis moins que le délai de sortie. */
export function dansLeFrigo(fortLe: Date | null, maintenant: Date, delaiSortieS: number): boolean {
  return Boolean(fortLe && maintenant.getTime() - fortLe.getTime() < delaiSortieS * 1000);
}

/** Accélération mesurée par le beacon (MOKO « 3-axis Acc »), en millièmes de g. Z : perpendiculaire au beacon, donc dans l'axe de la bouteille. */
export interface Acceleration { x: number; y: number; z: number }

export interface BeaconEntendu { mac: string; rssi: number; batterie_mv?: number | null; acc?: Acceleration | null; secousse_mg?: number | null; temp_c?: number | null }

/** Hausse de température (puce du beacon) qui compte comme une manipulation : une main la réchauffe de quelques degrés. */
export const HAUSSE_TEMPERATURE = 3;
/** Bouteille « posée » dans le frigo : aucun mouvement pendant 5 minutes après son arrivée (ou son dernier mouvement). */
export const STABILITE_S = 300;

/** Posée maintenant ? Pas encore posée, arrivée (ou bougée pour la dernière fois) il y a au moins 5 minutes. */
export function estPosee(arriveeLe: Date | null, bougeLe: Date | null, maintenant: Date): boolean {
  if (!arriveeLe) return false;
  const repere = bougeLe && bougeLe > arriveeLe ? bougeLe : arriveeLe;
  return maintenant.getTime() - repere.getTime() >= STABILITE_S * 1000;
}

/** Un point d'historique par beacon toutes les 15 minutes (plus chaque événement). */
export const INTERVALLE_HISTORIQUE_S = 900;

/**
 * Température de référence d'un beacon dans le frigo : suit lentement sa température (2 % par relevé de 30 s, environ
 * 25 minutes pour suivre un changement), pour qu'une hausse rapide (prise en main) s'en détache. null : pas de mesure.
 */
export function temperatureDeBase(base: number | null | undefined, temp: number | null | undefined): number | null {
  if (temp == null) return base ?? null;
  return base == null ? temp : Math.round((base + 0.02 * (temp - base)) * 100) / 100;
}

/**
 * Hausse rapide de température du beacon (au moins 3 °C au-dessus de sa référence), sauf si le frigo entier se réchauffe
 * (beacon de référence du frigo lui aussi monté d'au moins 2 °C : porte restée ouverte). null : pas de hausse suspecte.
 */
export function hausseTemperature(temp: number | null | undefined, base: number | null | undefined, frigo?: { temp: number | null; base: number | null } | null): string | null {
  if (temp == null || base == null || temp - base < HAUSSE_TEMPERATURE) return null;
  if (frigo?.temp != null && frigo.base != null && frigo.temp - frigo.base >= 2) return null;
  return `réchauffée de ${(temp - base).toFixed(1).replace('.', ',')} °C`;
}

/** Changement de position qui compte comme un mouvement (le capteur au repos varie de 1 à 2°). */
export const ANGLE_MOUVEMENT = 15;
/** Écart à la pesanteur (1 g) qui compte comme une manipulation, en millièmes de g (au repos : moins de 30). */
export const SECOUSSE_MOUVEMENT = 200;

/**
 * La bouteille a-t-elle bougé ? Oui si sa position au repos a tourné d'au moins 15° depuis la mesure précédente, ou si
 * une mesure de la période s'écarte d'au moins 0,2 g de la pesanteur (prise en main, secousse). null : pas de mouvement.
 */
export function mouvement(avant: Acceleration | null | undefined, apres: Acceleration | null | undefined, secousseMg?: number | null): string | null {
  if (avant && apres) {
    const na = Math.hypot(avant.x, avant.y, avant.z), nb = Math.hypot(apres.x, apres.y, apres.z);
    if (na > 0 && nb > 0) {
      const cos = (avant.x * apres.x + avant.y * apres.y + avant.z * apres.z) / (na * nb);
      const angle = Math.round((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI);
      if (angle >= ANGLE_MOUVEMENT) return `position changée de ${angle}°`;
    }
  }
  if (secousseMg != null && secousseMg >= SECOUSSE_MOUVEMENT) return `manipulée (${(secousseMg / 1000).toFixed(2).replace('.', ',')} g)`;
  return null;
}

export type Orientation = 'horizontale' | 'verticale' | 'inclinee';

/**
 * Position de la bouteille d'après l'accéléromètre de son beacon, collé à plat sous le fond : bouteille debout, la pesanteur
 * est sur l'axe Z du beacon ; couchée, elle est sur X et Y. Angle avec la verticale : 0° debout, 90° couchée.
 * Verticale sous 30°, horizontale au-delà de 60°, inclinée entre les deux. null : mesure prise en plein mouvement (loin de 1 g).
 */
export function orientation(acc: Acceleration | null | undefined): { orientation: Orientation; angle: number } | null {
  if (!acc) return null;
  const g = Math.hypot(acc.x, acc.y, acc.z);
  if (g < 700 || g > 1300) return null;
  const angle = Math.round((Math.acos(Math.min(1, Math.abs(acc.z) / g)) * 180) / Math.PI);
  return { orientation: angle < 30 ? 'verticale' : angle > 60 ? 'horizontale' : 'inclinee', angle };
}

/** Un relevé envoyé par le Pi : les beacons entendus (le plus fort signal de chacun sur la période), et la version du programme. */
export function lireReleve(corps: unknown): { beacons: BeaconEntendu[]; version: string | null } | null {
  if (!corps || typeof corps !== 'object') return null;
  const c = corps as { beacons?: unknown; version?: unknown };
  if (!Array.isArray(c.beacons)) return null;
  const beacons = new Map<string, BeaconEntendu>();
  for (const b of c.beacons.slice(0, 2000)) {
    const x = b as { mac?: unknown; rssi?: unknown; batterie_mv?: unknown; acc?: unknown; secousse_mg?: unknown; temp_c?: unknown };
    const mac = normaliserMac(String(x?.mac ?? ''));
    const rssi = Number(x?.rssi);
    if (!mac || !Number.isFinite(rssi) || rssi > 20 || rssi < -127) continue;
    const mv = Number(x?.batterie_mv);
    const a = (x?.acc ?? null) as { x?: unknown; y?: unknown; z?: unknown } | null;
    const axes = a && typeof a === 'object' ? [Number(a.x), Number(a.y), Number(a.z)] : [];
    const acc = axes.length === 3 && axes.every((v) => Number.isFinite(v) && Math.abs(v) <= 16000)
      ? { x: Math.round(axes[0]), y: Math.round(axes[1]), z: Math.round(axes[2]) } : null;
    const sec = Number(x?.secousse_mg);
    const secousse = acc && Number.isFinite(sec) && sec >= 0 && sec <= 16000 ? Math.round(sec) : null;
    const t = x?.temp_c == null ? NaN : Number(x.temp_c);
    const temp = Number.isFinite(t) && t > -40 && t < 85 ? Math.round(t * 100) / 100 : null;
    const deja = beacons.get(mac);
    if (!deja || rssi > deja.rssi) beacons.set(mac, { mac, rssi: Math.round(rssi), batterie_mv: Number.isFinite(mv) && mv > 0 && mv < 5000 ? Math.round(mv) : deja?.batterie_mv ?? null,
      ...(acc ?? deja?.acc ? { acc: acc ?? deja?.acc } : {}), ...(secousse != null ? { secousse_mg: secousse } : {}),
      ...((temp ?? deja?.temp_c) != null ? { temp_c: temp ?? deja?.temp_c } : {}) });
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
  const [f] = boitier.frigo_id ? await q<{ id: string; restaurant_id: string; source: string; cycle: number | null; seuil: number; delai: number; lieu: string }>(
    `select f.id, f.restaurant_id, f.source, f.cycle, f.ble_seuil_rssi as seuil, f.ble_delai_sortie_s as delai, r.nom || ' · ' || f.nom as lieu
       from frigo f join restaurant r on r.id = f.restaurant_id where f.id = $1`, [boitier.frigo_id]) : [];
  // Le frigo est vu « connecté » à chaque relevé (statut 0) : un Pi qui ne répond plus ne retire aucune bouteille.
  if (f) await q(`update frigo set statut = 0, statut_depuis = case when statut is distinct from 0 then $2::timestamptz else statut_depuis end, synchro_le = $2::timestamptz where id = $1`, [f.id, maintenant]);
  // Boîtier sans frigo (chez le vigneron, en transport) : les beacons entendus alimentent seulement l'historique.
  // Dans l'entrepôt d'un distributeur : « LVQNEP · Warehouse » (distributeur · nom du boîtier).
  const [nomBoitier] = f ? [] : await q<{ nom: string; entrepot: string | null; distributeur_id: string | null }>(
    'select b.nom, d.nom as entrepot, b.distributeur_id from boitier_ble b left join distributeur d on d.id = b.distributeur_id where b.id = $1', [boitier.id]);
  const lieu = f?.lieu ?? (nomBoitier ? (nomBoitier.entrepot ? `${nomBoitier.entrepot} · ${nomBoitier.nom}` : nomBoitier.nom) : null);
  // Température du frigo : son beacon de référence (s'il en a un), pour ne pas prendre une porte restée ouverte pour une manipulation.
  const [ref] = f ? await q<{ temp: number | null; base: number | null }>(
    'select temp_c::float8 as temp, temp_base::float8 as base from beacon_ble where reference_frigo_id = $1 order by vu_le desc nulls last limit 1', [f.id]) : [];

  // 1. Les beacons entendus : signal, signal lissé (affiché), pile, température ; « fort » si le signal de la période (le plus
  //    fort des 30 dernières secondes, déjà un lissage) passe le seuil du frigo.
  for (const b of releve.beacons) {
    const [avant] = await q<{ rssi_lisse: number | null; fort_le: string | null; acc_x: number | null; acc_y: number | null; acc_z: number | null;
      temp_base: number | null; alerte_le: string | null; historique_le: string | null; bouteille_id: string | null; reference_frigo_id: string | null;
      arrivee_le: string | null; posee_le: string | null; bouge_le: string | null; entrepot_id: string | null; frigo_id: string | null }>(
      `select rssi_lisse, fort_le::text, acc_x, acc_y, acc_z, temp_base::float8 as temp_base, alerte_le::text, historique_le::text, bouteille_id, reference_frigo_id,
              arrivee_le::text, posee_le::text, bouge_le::text, entrepot_id, frigo_id
         from beacon_ble where mac = $1`, [b.mac]);
    const lisse = lisser(avant?.rssi_lisse, b.rssi);
    const seuil = f ? f.seuil : 1000; // sans frigo : jamais « fort »
    await q(`insert into beacon_ble (mac, vu_le, fort_le, vu_par, rssi, rssi_lisse, batterie_mv, temp_c)
             values ($1, $2::timestamptz, case when $4::int >= $7::int then $2::timestamptz end, $3, $4::int, $5::int, $6::int, $8::numeric)
             on conflict (mac) do update set vu_le = $2::timestamptz, vu_par = $3, rssi = $4::int, rssi_lisse = $5::int,
               batterie_mv = coalesce($6::int, beacon_ble.batterie_mv), temp_c = coalesce($8::numeric, beacon_ble.temp_c),
               fort_le = case when $4::int >= $7::int then $2::timestamptz else beacon_ble.fort_le end`,
      [b.mac, maintenant, boitier.id, b.rssi, lisse, b.batterie_mv ?? null, seuil, b.temp_c ?? null]);
    const dansFrigo = Boolean(f) && b.rssi >= seuil;
    const evenements: string[] = [];
    // Bouteille envoyée par LVQNEP à ce restaurant, entendue par le Pi d'un de ses frigos au-dessus du seuil : reçue, elle entre
    // dans ce frigo (« Au restaurant ») ; elle y apparaît à l'étape 3, comme une bouteille appairée à ce frigo.
    if (dansFrigo && avant?.bouteille_id && !avant.frigo_id && await recevoirAuRestaurant(q, f!, b.mac, maintenant)) evenements.push('reception');
    // Bouteille déjà dans le frigo avant ce relevé (sinon : elle arrive ; ni mouvement ni alerte à son arrivée).
    const dejaDedans = f ? dansLeFrigo(avant?.fort_le ? new Date(avant.fort_le) : null, maintenant, f.delai) : false;
    if (dansFrigo && !dejaDedans) {
      evenements.push('arrivee');
      await q('update beacon_ble set arrivee_le = $2::timestamptz, posee_le = null where mac = $1', [b.mac, maintenant]);
    } else if (dansFrigo && !avant?.arrivee_le) {
      // Bouteille déjà dans le frigo avant le suivi de l'arrivée : on commence à compter à partir de maintenant.
      await q('update beacon_ble set arrivee_le = $2::timestamptz where mac = $1', [b.mac, maintenant]);
    }
    // Posée : déjà dans le frigo avant ce relevé, et plus un mouvement depuis 5 minutes. Avant, les mouvements sont le rangement.
    const posee = dejaDedans && Boolean(avant?.posee_le);
    let angle: number | null = null;
    if (dansFrigo) {
      // Position de la bouteille : mesurée seulement dans le frigo ; ailleurs l'accélération est ignorée.
      const o = orientation(b.acc);
      angle = o?.angle ?? null;
      const precedente = dejaDedans && avant?.acc_x != null && avant.acc_y != null && avant.acc_z != null ? { x: avant.acc_x, y: avant.acc_y, z: avant.acc_z } : null;
      const bouge = dejaDedans ? mouvement(precedente, o ? b.acc : null, b.secousse_mg) : null;
      // Température : référence lente, remise à la mesure à l'arrivée ; une hausse rapide est un signe de prise en main.
      const base = dejaDedans ? temperatureDeBase(avant?.temp_base, b.temp_c) : (b.temp_c ?? null);
      const estReference = avant?.reference_frigo_id === f!.id;
      const chaud = dejaDedans && !estReference ? hausseTemperature(b.temp_c, avant?.temp_base, ref) : null;
      if (bouge) {
        evenements.push('mouvement');
        await q(`update beacon_ble set bouge_le = $2::timestamptz, bouge_detail = $3::text where mac = $1`, [b.mac, maintenant, bouge]);
      }
      // Alerte « manipulée sans sortir » : mouvement ou hausse de température dans le frigo. Comptée une fois par
      // manipulation (10 minutes d'écart) ; elle n'est montrée que si la bouteille est restée dans le frigo ensuite.
      const motif = [bouge, chaud].filter(Boolean).join(' · ');
      if (!bouge && dejaDedans && !avant?.posee_le && estPosee(avant?.arrivee_le ? new Date(avant.arrivee_le) : null, avant?.bouge_le ? new Date(avant.bouge_le) : null, maintenant)) {
        evenements.push('posee');
        await q('update beacon_ble set posee_le = $2::timestamptz where mac = $1', [b.mac, maintenant]);
      }
      if (motif && posee && !estReference) {
        evenements.push('alerte');
        const nouvelle = !avant?.alerte_le || maintenant.getTime() - new Date(avant.alerte_le).getTime() > 600_000;
        await q(`update beacon_ble set alerte_le = $2::timestamptz, alerte_detail = $3::text, alertes_nb = alertes_nb + $4::int where mac = $1`,
          [b.mac, maintenant, motif, nouvelle ? 1 : 0]);
      }
      await q(`update beacon_ble set temp_base = $2::numeric where mac = $1`, [b.mac, base]);
      if (o && b.acc)
        await q(`update beacon_ble set acc_x = $2::int, acc_y = $3::int, acc_z = $4::int, acc_le = $5::timestamptz,
                   orientation_depuis = case when orientation is distinct from $6::text then $5::timestamptz else orientation_depuis end,
                   orientation = $6::text, orientation_angle = $7::int
                 where mac = $1`, [b.mac, b.acc.x, b.acc.y, b.acc.z, maintenant, o.orientation, o.angle]);
    } else if (!f && nomBoitier?.distributeur_id && avant?.bouteille_id && !avant.entrepot_id
      && await recevoirALEntrepot(q, nomBoitier.distributeur_id, b.mac, maintenant)) {
      // Bouteille envoyée par un producteur, arrivée à l'entrepôt : reçue, désormais en stock (mouvements suivis au relevé suivant).
      evenements.push('reception');
    } else if (!f && nomBoitier?.entrepot && avant?.entrepot_id) {
      // Bouteille en stock, entendue par le boîtier d'un entrepôt : position et mouvements (manipulation dans la cave),
      // sans seuil de signal, sans alerte ni vente.
      const o = orientation(b.acc);
      angle = o?.angle ?? null;
      const precedente = avant.acc_x != null && avant.acc_y != null && avant.acc_z != null ? { x: avant.acc_x, y: avant.acc_y, z: avant.acc_z } : null;
      const bouge = mouvement(precedente, o ? b.acc : null, b.secousse_mg);
      if (bouge) {
        evenements.push('mouvement');
        await q(`update beacon_ble set bouge_le = $2::timestamptz, bouge_detail = $3::text where mac = $1`, [b.mac, maintenant, bouge]);
      }
      if (o && b.acc)
        await q(`update beacon_ble set acc_x = $2::int, acc_y = $3::int, acc_z = $4::int, acc_le = $5::timestamptz,
                   orientation_depuis = case when orientation is distinct from $6::text then $5::timestamptz else orientation_depuis end,
                   orientation = $6::text, orientation_angle = $7::int
                 where mac = $1`, [b.mac, b.acc.x, b.acc.y, b.acc.z, maintenant, o.orientation, o.angle]);
    }
    // 2. Historique : un point toutes les 15 minutes par beacon, plus chaque événement.
    const du = !avant?.historique_le || maintenant.getTime() - new Date(avant.historique_le).getTime() >= INTERVALLE_HISTORIQUE_S * 1000;
    if (du || evenements.length) {
      await q(`insert into beacon_historique (mac, bouteille_id, le, boitier_id, frigo_id, lieu, rssi, temp_c, angle, evenement, batterie_mv)
               values ($1, $2, $3::timestamptz, $4, $5, $6, $7::int, $8::numeric, $9::int, $10, $11::int)`,
        [b.mac, avant?.bouteille_id ?? null, maintenant, boitier.id, dansFrigo ? f!.id : null, lieu, b.rssi, b.temp_c ?? null, angle,
          ['alerte', 'posee', 'mouvement'].find((e) => evenements.includes(e)) ?? evenements[0] ?? null, b.batterie_mv ?? null]);
      await q('update beacon_ble set historique_le = $2::timestamptz where mac = $1', [b.mac, maintenant]);
    }
  }
  if (!f) return null;
  if (f.source !== 'quidvinum') return f.restaurant_id;

  // 2. Bouteille vendue (sortie depuis 30 minutes, retirée du frigo par les ventes) : son beacon est libéré pour une autre bouteille.
  // Sa fiche est close à la date de la vente : l'historique de la bouteille reste consultable.
  await q(`update beacon_bouteille bb set fin_le = coalesce(v.sortie_le, $2::timestamptz), fin_motif = 'vendue'
             from beacon_ble b join frigo_vente v on v.bouteille_id = b.bouteille_id
            where bb.id = b.bouteille_id and bb.fin_le is null and b.frigo_id = $1
              and not exists (select 1 from frigo_bouteille fb where fb.id = b.bouteille_id)`, [f.id, maintenant]);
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
    for (const a of sortis) {
      const notee = await q<{ id: string }>(`update frigo_bouteille set absente_depuis = coalesce($2::timestamptz, $3::timestamptz) where id = $1 and absente_depuis is null returning id`,
        [a.bouteille_id, a.fort_le, maintenant]);
      if (notee.length) // Historique : la sortie, au moment où le beacon a été entendu fort pour la dernière fois.
        await q(`insert into beacon_historique (mac, bouteille_id, le, frigo_id, lieu, evenement) values ($1, $2, coalesce($3::timestamptz, $4::timestamptz), $5, $6, 'sortie')`,
          [a.mac, a.bouteille_id, a.fort_le, maintenant, f.id, f.lieu]);
    }
  }
  return f.restaurant_id;
}

/**
 * Appaire un beacon (adresse lue sur son QR code ou son étiquette) à un vin du catalogue LVQNEP et à un frigo : il devient une
 * nouvelle bouteille, présente dès que le Pi l'entend dans le frigo. Refusé si le beacon porte déjà une bouteille présente.
 */
/**
 * Destination d'un appairage, telle qu'elle arrive des formulaires (super-admin, app iPhone) : l'id d'un frigo, ou
 * « entrepot:<id du distributeur> » pour une bouteille en stock dans son entrepôt (sans frigo de destination).
 */
export function destinationAppairage(valeur: string): { frigoId: string | null; entrepotId: string | null } {
  return valeur.startsWith('entrepot:') ? { frigoId: null, entrepotId: valeur.slice('entrepot:'.length) } : { frigoId: valeur, entrepotId: null };
}

export async function appairerBeacon(q: Base, a: { qr: string; distributeurVinId: string; millesime: number | null; frigoId: string | null; entrepotId?: string | null; maintenant?: Date }): Promise<{ ok?: string; erreur?: string }> {
  const mac = macDuQr(a.qr);
  if (!mac) return { erreur: 'Adresse du beacon illisible : 12 chiffres et lettres A à F, comme sur son étiquette (ex. 78500505AC6D).' };
  const [actuel] = await q<{ bouteille_id: string | null; present: boolean; distributeur_vin_id: string | null; millesime: number | null; appaire_le: string | null }>(
    `select b.bouteille_id, exists (select 1 from frigo_bouteille fb where fb.id = b.bouteille_id and fb.absente_depuis is null) as present,
            b.distributeur_vin_id, b.millesime, b.appaire_le::text
       from beacon_ble b where b.mac = $1`, [mac]);
  if (actuel?.present) return { erreur: `Le beacon ${macLisible(mac)} porte déjà une bouteille présente dans un frigo : retirez-la d’abord (« Libérer »).` };
  const maintenant = a.maintenant ?? new Date();
  // Même vin, même millésime (ex. envoyée de l'entrepôt vers un frigo) : c'est la même bouteille, elle garde son identifiant et
  // son historique depuis le premier appairage. Sinon : nouvelle bouteille, la précédente du beacon est close.
  const meme = Boolean(actuel?.bouteille_id && actuel.appaire_le && actuel.distributeur_vin_id === a.distributeurVinId && (actuel.millesime ?? null) === a.millesime);
  const appaire = meme ? new Date(actuel!.appaire_le!) : maintenant;
  // Identifiant de la bouteille (aussi celui de la bouteille du frigo, créée à son arrivée dans le frigo de destination).
  const bouteille = meme ? actuel!.bouteille_id! : `ble-${mac}-${Math.floor(maintenant.getTime() / 1000)}`;
  if (!meme) {
    await fermerFiche(q, mac, maintenant, 'réappairé');
    await q(`insert into beacon_bouteille (id, mac, distributeur_vin_id, libelle, millesime, appaire_le)
             select $1, $2, $3, (select coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle) from distributeur_vin dv left join cuvee cv on cv.id = dv.cuvee_id where dv.id = $3), $4, $5 on conflict (id) do nothing`,
      [bouteille, mac, a.distributeurVinId, a.millesime, maintenant]);
  }
  await q(`insert into beacon_ble (mac, qr, distributeur_vin_id, millesime, frigo_id, entrepot_id, bouteille_id, appaire_le) values ($1, $2, $3, $4, $5, $6, $7, $8)
           on conflict (mac) do update set qr = excluded.qr, distributeur_vin_id = excluded.distributeur_vin_id, millesime = excluded.millesime,
             frigo_id = excluded.frigo_id, entrepot_id = excluded.entrepot_id, bouteille_id = excluded.bouteille_id, appaire_le = excluded.appaire_le`,
    [mac, a.qr.trim().slice(0, 200), a.distributeurVinId, a.millesime, a.frigoId, a.frigoId ? null : a.entrepotId ?? null, bouteille, appaire]);
  return { ok: a.frigoId ? `Beacon ${macLisible(mac)} appairé : la bouteille apparaîtra dans le frigo dès que le Pi l’entendra.`
    : `Beacon ${macLisible(mac)} appairé : bouteille en stock à l’entrepôt.` };
}

/** Clôt la fiche de la bouteille en cours d'un beacon (son historique reste consultable). */
async function fermerFiche(q: Base, mac: string, maintenant: Date, motif: string): Promise<void> {
  await q(`update beacon_bouteille set fin_le = $2::timestamptz, fin_motif = $3 where mac = $1 and fin_le is null`, [mac, maintenant, motif]);
}

/** Libère un beacon : plus relié à aucune bouteille. Une bouteille encore notée dans le frigo en est retirée, sans vente (correction). */
export async function libererBeacon(q: Base, mac: string, maintenant = new Date()): Promise<void> {
  await fermerFiche(q, mac, maintenant, 'libérée');
  const [b] = await q<{ bouteille_id: string | null }>('select bouteille_id from beacon_ble where mac = $1', [mac]);
  if (b?.bouteille_id) await q('delete from frigo_bouteille where id = $1', [b.bouteille_id]);
  await q(`update beacon_ble set distributeur_vin_id = null, millesime = null, frigo_id = null, entrepot_id = null, bouteille_id = null, appaire_le = null where mac = $1`, [mac]);
}

/**
 * Balise entendue par le boîtier de l'entrepôt d'un distributeur : si sa bouteille est en route vers cet entrepôt (envoi d'un
 * producteur), elle est reçue (en stock à l'entrepôt), et l'envoi l'est quand toutes ses bouteilles le sont. true : reçue à l'instant.
 */
export async function recevoirALEntrepot(q: Base, distributeurId: string, mac: string, maintenant: Date): Promise<boolean> {
  const recues = await q<{ envoi_id: string }>(
    `update envoi_bouteille eb set recue_le = $3::timestamptz
       from envoi e, beacon_ble b
      where e.id = eb.envoi_id and e.distributeur_id = $1 and e.restaurant_id is null and e.recu_le is null and eb.mac = $2 and eb.recue_le is null
        and b.mac = eb.mac and b.bouteille_id = eb.bouteille_id
      returning eb.envoi_id`, [distributeurId, mac, maintenant]);
  if (!recues.length) return false;
  await q('update beacon_ble set entrepot_id = $2 where mac = $1 and frigo_id is null', [mac, distributeurId]);
  await q(`update envoi set recu_le = $2::timestamptz
            where id = any($1::text[]) and recu_le is null and not exists (select 1 from envoi_bouteille eb where eb.envoi_id = envoi.id and eb.recue_le is null)`,
    [recues.map((r) => r.envoi_id), maintenant]);
  return true;
}

/**
 * Balise entendue au-dessus du seuil par le Pi d'un frigo : si sa bouteille est en transit vers ce restaurant (envoi de LVQNEP),
 * elle est reçue et entre dans ce frigo ; l'envoi est reçu quand toutes ses bouteilles le sont. true : reçue à l'instant.
 */
export async function recevoirAuRestaurant(q: Base, f: { id: string; restaurant_id: string }, mac: string, maintenant: Date): Promise<boolean> {
  const recues = await q<{ envoi_id: string }>(
    `update envoi_bouteille eb set recue_le = $3::timestamptz
       from envoi e, beacon_ble b
      where e.id = eb.envoi_id and e.restaurant_id = $1 and e.recu_le is null and eb.mac = $2 and eb.recue_le is null
        and b.mac = eb.mac and b.bouteille_id = eb.bouteille_id and b.frigo_id is null
      returning eb.envoi_id`, [f.restaurant_id, mac, maintenant]);
  if (!recues.length) return false;
  await q('update beacon_ble set frigo_id = $2, entrepot_id = null where mac = $1', [mac, f.id]);
  await q(`update envoi set recu_le = $2::timestamptz
            where id = any($1::text[]) and recu_le is null and not exists (select 1 from envoi_bouteille eb where eb.envoi_id = envoi.id and eb.recue_le is null)`,
    [recues.map((r) => r.envoi_id), maintenant]);
  return true;
}
