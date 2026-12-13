// Alertes des frigos pour l'app iPhone, vérifiées toutes les minutes (src/instrumentation-node.ts) :
//  - retraits : une bouteille quitte la plaque d'un frigo en service ;
//  - ventes : une bouteille sortie depuis 30 minutes devient une vente ;
//  - anomalies : bouteille sortie d'un frigo qui n'est pas en service, frigo déconnecté (10 minutes), température hors 4–20 °C.
// Chaque alerte a une clé, notée une fois envoyée : jamais deux fois la même. On ne regarde que les événements récents,
// pour ne pas envoyer d'un coup tout l'historique (premier lancement, réglages ajoutés plus tard).
// Sans « server-only » : la base est passée en paramètre, testé seul.
import type { Base } from '../centiloc/releve';
import { envoyerApns, reglagesApns, type Notification, type ReglagesApns } from './apns';

export type TypeAlerte = 'retraits' | 'ventes' | 'anomalies';
export interface Alerte extends Notification { type: TypeAlerte; cles: string[] }

export const TEMPERATURE_MIN = 4, TEMPERATURE_MAX = 20, DECONNEXION_MIN = 10;

const nomVin = `coalesce(case when c.statut::text <> 'retire' then c.nom end, dv.libelle)`;
const deja = (cle: string) => `not exists (select 1 from alerte_envoyee a where a.cle = ${cle})`;
const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const liste = (noms: string[]) => (noms.length > 4 ? [...noms.slice(0, 4), `et ${noms.length - 4} autre${noms.length > 5 ? 's' : ''}`] : noms).join(', ');

interface Sortie { cle: string; restaurant: string; frigo: string; en_service: boolean; vin: string }
interface Vente { cle: string; restaurant: string; vin: string; prix: number | null }
interface Frigo { cle: string; restaurant: string; frigo: string; statut: number; depuis: string; temperature: number | null }

/** Regroupe par restaurant : une notification par restaurant et par sorte d'événement. */
function parRestaurant<T extends { restaurant: string; cle: string }>(lignes: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const l of lignes) m.set(l.restaurant, [...(m.get(l.restaurant) ?? []), l]);
  return [...m];
}

const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' });

export async function detecterAlertes(q: Base): Promise<Alerte[]> {
  const sorties = await q<Sortie>(
    `select 'sortie:' || m.id as cle, r.nom as restaurant, f.nom as frigo, coalesce(f.cycle, 0) = 0 as en_service,
            ${nomVin} || coalesce(' ' || t.millesime, '') as vin
       from centiloc_mouvement m
       -- Le frigo d'où la bouteille sort : celui de sa dernière entrée (Centiloc peut ne plus donner de plaque à la sortie).
       left join lateral (select p.plaque_sn from centiloc_mouvement p where p.uid = m.uid and p.id < m.id and p.etat = 'IN' order by p.id desc limit 1) avant on true
       join centiloc_plaque pl on pl.sn = coalesce(avant.plaque_sn, m.plaque_sn)
       join frigo f on f.id = pl.frigo_id join restaurant r on r.id = f.restaurant_id
       join centiloc_tag t on t.uid = m.uid join distributeur_vin dv on dv.id = t.distributeur_vin_id left join cuvee c on c.id = dv.cuvee_id
      where m.etat <> 'IN' and m.vu_le > now() - interval '15 minutes' and ${deja(`'sortie:' || m.id`)}
      order by m.id`);
  const ventes = await q<Vente>(
    `select 'vente:' || v.bouteille_id || ':' || v.sortie_le::text as cle, r.nom as restaurant,
            v.libelle || coalesce(' ' || nullif(v.millesime, ''), '') as vin, v.prix::float8 as prix
       from frigo_vente v join restaurant r on r.id = v.restaurant_id
      where v.sortie_le > now() - interval '3 hours' and ${deja(`'vente:' || v.bouteille_id || ':' || v.sortie_le::text`)}
      order by v.sortie_le`);
  const deconnectes = await q<Frigo>(
    `select 'connexion:' || f.id || ':' || f.statut_depuis::text as cle, r.nom as restaurant, f.nom as frigo, f.statut, f.statut_depuis::text as depuis, null::float8 as temperature
       from frigo f join restaurant r on r.id = f.restaurant_id
      where coalesce(f.cycle, 0) = 0 and f.statut in (1, 2)
        and f.statut_depuis < now() - make_interval(mins => $1) and f.statut_depuis > now() - interval '1 day'
        and ${deja(`'connexion:' || f.id || ':' || f.statut_depuis::text`)}`, [DECONNEXION_MIN]);
  // Température : au plus une alerte par frigo et par jour.
  const chauds = await q<Frigo>(
    `select 'temperature:' || f.id || ':' || to_char(now() at time zone 'Europe/Brussels', 'YYYY-MM-DD') as cle, r.nom as restaurant, f.nom as frigo,
            f.statut, f.temperature_le::text as depuis, f.temperature::float8 as temperature
       from frigo f join restaurant r on r.id = f.restaurant_id
      where coalesce(f.cycle, 0) = 0 and f.temperature is not null and f.temperature_le > now() - interval '1 hour'
        and (f.temperature < $1 or f.temperature > $2)
        and ${deja(`'temperature:' || f.id || ':' || to_char(now() at time zone 'Europe/Brussels', 'YYYY-MM-DD')`)}`, [TEMPERATURE_MIN, TEMPERATURE_MAX]);
  return composerAlertes(sorties, ventes, deconnectes, chauds);
}

/** Les notifications à partir des événements (séparé pour être testé sans base). */
export function composerAlertes(sorties: Sortie[], ventes: Vente[], deconnectes: Frigo[], chauds: Frigo[]): Alerte[] {
  const alertes: Alerte[] = [];
  for (const [resto, s] of parRestaurant(sorties.filter((x) => x.en_service))) alertes.push({
    type: 'retraits', cles: s.map((x) => x.cle), groupe: `retraits:${resto}`,
    titre: s.length > 1 ? `${s.length} bouteilles retirées · ${resto}` : `Bouteille retirée · ${resto}`,
    texte: liste(s.map((x) => x.vin)) });
  for (const [resto, s] of parRestaurant(sorties.filter((x) => !x.en_service))) alertes.push({
    type: 'anomalies', cles: s.map((x) => x.cle), groupe: `anomalies:${resto}`,
    titre: `⚠️ Sortie d’un frigo hors service · ${resto}`,
    texte: `${liste(s.map((x) => x.vin))} (${[...new Set(s.map((x) => x.frigo))].join(', ')}, pas en service).` });
  for (const [resto, v] of parRestaurant(ventes)) alertes.push({
    type: 'ventes', cles: v.map((x) => x.cle), groupe: `ventes:${resto}`,
    titre: v.length > 1 ? `${v.length} bouteilles vendues · ${resto}` : `Bouteille vendue · ${resto}`,
    texte: liste(v.map((x) => `${x.vin}${x.prix != null ? ` (${euros(x.prix)} HTVA)` : ''}`)) });
  for (const f of deconnectes) alertes.push({
    type: 'anomalies', cles: [f.cle], groupe: `anomalies:${f.restaurant}`,
    titre: `⚠️ Frigo ${f.statut === 2 ? 'en erreur' : 'déconnecté'} · ${f.restaurant}`,
    texte: `${f.frigo} ne répond plus depuis ${heure(f.depuis)}.` });
  for (const f of chauds) alertes.push({
    type: 'anomalies', cles: [f.cle], groupe: `anomalies:${f.restaurant}`,
    titre: `⚠️ Température anormale · ${f.restaurant}`,
    texte: `${f.frigo} : ${f.temperature!.toFixed(1).replace('.', ',')} °C.` });
  return alertes;
}

interface Appareil { token: string; environnement: 'production' | 'sandbox'; retraits: boolean; ventes: boolean; anomalies: boolean }

/** Envoie une notification à un iPhone ; passe à l'autre serveur d'Apple si le jeton en vient ; oublie un iPhone désinscrit. */
export async function notifier(q: Base, r: ReglagesApns, a: Appareil, n: Notification): Promise<{ ok: boolean; detail?: string }> {
  let env = a.environnement;
  let res = await envoyerApns(r, a.token, env, n);
  if (res.resultat === 'mauvais-environnement') {
    env = env === 'production' ? 'sandbox' : 'production';
    res = await envoyerApns(r, a.token, env, n);
    if (res.resultat === 'ok') await q('update app_appareil set environnement = $2 where token = $1', [a.token, env]);
  }
  if (res.resultat === 'inconnu') await q('delete from app_appareil where token = $1', [a.token]);
  return { ok: res.resultat === 'ok', detail: res.detail };
}

let enCours = false;
/** Vérifie les frigos et envoie les alertes. Sans réglages APNs : rien (et rien n'est noté comme envoyé). */
export async function envoyerAlertesFrigos(q: Base): Promise<number> {
  const r = reglagesApns();
  if (!r || enCours) return 0;
  enCours = true;
  try {
    const alertes = await detecterAlertes(q);
    if (!alertes.length) return 0;
    const appareils = await q<Appareil>(
      `select a.token, a.environnement, a.retraits, a.ventes, a.anomalies from app_appareil a join acces_app c on c.id = a.acces_id where c.retire_le is null`);
    let envoyees = 0;
    for (const al of alertes) {
      for (const a of appareils.filter((x) => x[al.type])) {
        const res = await notifier(q, r, a, al);
        if (res.ok) envoyees++; else console.error('[alertes]', res.detail);
      }
      await q('insert into alerte_envoyee (cle) select unnest($1::text[]) on conflict do nothing', [al.cles]);
    }
    await q(`delete from alerte_envoyee where envoye_le < now() - interval '7 days'`);
    return envoyees;
  } finally { enCours = false; }
}
