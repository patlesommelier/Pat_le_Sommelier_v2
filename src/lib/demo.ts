import 'server-only';
// Plateforme de démonstration (MODE_DEMO=1) : une copie du site, sur sa propre base, avec des données fictives.
// - Préparation (une fois, `npm run preparer-demo`, sur la base de démo remplie par `npm run copier-base`) : la base de Pat
//   (vins, producteurs, appellations, principes, règles, catalogues des distributeurs) est gardée ; tout ce qui concerne
//   les clients réels est effacé (tous les restaurants) ; une trentaine de restaurants fictifs, tous avec un frigo connecté
//   simulé, sont créés, avec des comptes de démo (un restaurant, deux vignerons : Vietti et Sassicaia). L'état obtenu est
//   photographié (schéma demo_ref).
// - Chaque nuit, la base revient à cette photo : ce qui a été changé pendant une démo disparaît.
// - En démo, aucun e-mail ne part et aucun service extérieur n'est appelé (WineMS, Centiloc, notifications iPhone) ;
//   les frigos simulés vendent et reçoivent des bouteilles tout seuls.
import { randomUUID } from 'node:crypto';
import { requete } from './db';
import { hacherMotDePasse } from './comptes/secret';
import { enregistrerVentes } from './frigos/mouvements';

export const modeDemo = () => process.env.MODE_DEMO?.trim() === '1';

const SCHEMA = 'demo_ref';
export const EMAIL_RESTO_DEMO = 'restaurant@demo.quidvinum.com';
/** Les deux vignerons de la démo : un compte chacun pour le portail. */
export const VIGNERONS = [
  { email: 'vietti@demo.quidvinum.com', motif: '%vietti%' },
  { email: 'sassicaia@demo.quidvinum.com', motif: '%sassicaia%', autre: '%san guido%' },
];

/**
 * Restaurants fictifs (noms inventés), tous équipés d'un frigo connecté : une dizaine dans les grandes villes de la
 * gastronomie mondiale, une vingtaine en Europe. Coordonnées : le centre de la ville.
 */
const RESTOS: { nom: string; ville: string; pays: string; lat: number; lon: number; couleur: string; frigos?: number }[] = [
  // Grandes tables du monde
  { nom: 'Nordlys', ville: 'Copenhague', pays: 'Danemark', lat: 55.6761, lon: 12.5683, couleur: '#24343B', frigos: 2 },
  { nom: 'Raíz', ville: 'Lima', pays: 'Pérou', lat: -12.0464, lon: -77.0428, couleur: '#5B2C1E' },
  { nom: 'Kōyō', ville: 'Tokyo', pays: 'Japon', lat: 35.6762, lon: 139.6503, couleur: '#1F2A44', frigos: 2 },
  { nom: 'Saffron Tide', ville: 'Bangkok', pays: 'Thaïlande', lat: 13.7563, lon: 100.5018, couleur: '#7A3E12' },
  { nom: 'Hudson & Vine', ville: 'New York', pays: 'États-Unis', lat: 40.7128, lon: -74.006, couleur: '#2B2B2B', frigos: 2 },
  { nom: 'Itsasoa', ville: 'Saint-Sébastien', pays: 'Espagne', lat: 43.3183, lon: -1.9812, couleur: '#16425B' },
  { nom: 'Maíz Azul', ville: 'Mexico', pays: 'Mexique', lat: 19.4326, lon: -99.1332, couleur: '#1E3A5F' },
  { nom: 'Lumière Rive Gauche', ville: 'Paris', pays: 'France', lat: 48.8566, lon: 2.3522, couleur: '#3A1F3D', frigos: 2 },
  { nom: 'Mar i Muntanya', ville: 'Barcelone', pays: 'Espagne', lat: 41.3874, lon: 2.1686, couleur: '#2E4A3A' },
  { nom: 'Orchid House', ville: 'Singapour', pays: 'Singapour', lat: 1.3521, lon: 103.8198, couleur: '#30473A' },
  // Europe
  { nom: 'La Table d’Émile', ville: 'Bruxelles', pays: 'Belgique', lat: 50.8467, lon: 4.3525, couleur: '#2F4B3C', frigos: 2 },
  { nom: 'Het Zilveren Huis', ville: 'Anvers', pays: 'Belgique', lat: 51.2194, lon: 4.4025, couleur: '#3D3D52' },
  { nom: 'De Gouden Kraan', ville: 'Gand', pays: 'Belgique', lat: 51.0543, lon: 3.7174, couleur: '#4F3A22' },
  { nom: 'Osteria Lumen', ville: 'Liège', pays: 'Belgique', lat: 50.6412, lon: 5.5718, couleur: '#1E3A5F' },
  { nom: 'Bistrot des Halles', ville: 'Namur', pays: 'Belgique', lat: 50.4651, lon: 4.8656, couleur: '#6B3A1E' },
  { nom: 'Maison Sarment', ville: 'Lyon', pays: 'France', lat: 45.764, lon: 4.8357, couleur: '#4A2A4F' },
  { nom: 'Le Chai des Quais', ville: 'Bordeaux', pays: 'France', lat: 44.8378, lon: -0.5792, couleur: '#5A1E2B' },
  { nom: 'Trattoria del Duomo', ville: 'Milan', pays: 'Italie', lat: 45.4642, lon: 9.19, couleur: '#3B2F2F' },
  { nom: 'Enoteca Aurelia', ville: 'Rome', pays: 'Italie', lat: 41.9028, lon: 12.4964, couleur: '#6A2C2C', frigos: 2 },
  { nom: 'Vinaio dell’Arno', ville: 'Florence', pays: 'Italie', lat: 43.7696, lon: 11.2558, couleur: '#5C3A21' },
  { nom: 'Cantina Langhe', ville: 'Alba', pays: 'Italie', lat: 44.7004, lon: 8.0351, couleur: '#4B2E39' },
  { nom: 'The Larder', ville: 'Londres', pays: 'Royaume-Uni', lat: 51.5072, lon: -0.1276, couleur: '#2A3439', frigos: 2 },
  { nom: 'Grachtenhuis', ville: 'Amsterdam', pays: 'Pays-Bas', lat: 52.3676, lon: 4.9041, couleur: '#22394A' },
  { nom: 'Weinstube Mitte', ville: 'Berlin', pays: 'Allemagne', lat: 52.52, lon: 13.405, couleur: '#3A3A3A' },
  { nom: 'Alpenrose', ville: 'Munich', pays: 'Allemagne', lat: 48.1351, lon: 11.582, couleur: '#2E4636' },
  { nom: 'Grüner Salon', ville: 'Vienne', pays: 'Autriche', lat: 48.2082, lon: 16.3738, couleur: '#34463A' },
  { nom: 'Lac & Lavaux', ville: 'Genève', pays: 'Suisse', lat: 46.2044, lon: 6.1432, couleur: '#22405C' },
  { nom: 'Casa do Tejo', ville: 'Lisbonne', pays: 'Portugal', lat: 38.7223, lon: -9.1393, couleur: '#1F4E5F' },
  { nom: 'Taberna Real', ville: 'Madrid', pays: 'Espagne', lat: 40.4168, lon: -3.7038, couleur: '#5E2A1E' },
  { nom: 'Skärgård', ville: 'Stockholm', pays: 'Suède', lat: 59.3293, lon: 18.0686, couleur: '#2C3E50' },
];

const identifiant = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const adresseDe = (r: (typeof RESTOS)[number]) => r.pays === 'Belgique' ? `Grand-Rue 1\n1000 ${r.ville}` : `Rue principale 1\n${r.ville}\n${r.pays}`;

/** Données des clients réels, effacées à la préparation (les tables liées suivent par cascade). */
const A_EFFACER = ['utilisateur_app', 'acces_app', 'app_appareil', 'alerte_envoyee', 'avis_restaurant', 'demande_contact',
  'inscription', 'inscription_fichier', 'inscription_tentative', 'centiloc_ecart', 'centiloc_mouvement', 'centiloc_plaque', 'centiloc_releve',
  'centiloc_tag', 'webhook_recu', 'consommation_claude', 'comparaison_modeles', 'question_pat', 'recherche_vin', 'commande_boutique',
  'lecture_suggestions', 'lecture_suggestions_fichier', 'relecture_prix', 'relecture_prix_fichier'];

const tablesPubliques = async () => (await requete<{ t: string }>(
  `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'schema_migration' order by 1`)).map((r) => r.t);

const q = (t: string) => `"${t.replace(/"/g, '""')}"`;

interface VinDemo { id: string; libelle: string; millesime: string | null; couleur: string | null; etiquette: string | null; prix: number | null; producteur: string | null;
  producteur_id: string | null; cuvee_id: string | null; prix_public: number | null }

/**
 * Prépare la base de démo (déjà remplie par une copie du site). Refuse de tourner hors MODE_DEMO=1 : elle efface des données.
 * `motDePasse` : celui des comptes de démo (un restaurant, deux vignerons).
 */
export async function preparerDemo(motDePasse: string): Promise<string[]> {
  if (!modeDemo()) throw new Error('Refusé : MODE_DEMO=1 n’est pas réglé. Cette préparation efface des données, elle ne tourne que sur la base de démo.');
  if (motDePasse.length < 10) throw new Error('Mot de passe des comptes de démo : 10 caractères au moins.');
  const journal: string[] = [];

  // 1. Les deux vignerons, et les vins des frigos : les leurs, plus une sélection de vins de LVQNEP (avec étiquette).
  const producteurs: { id: string; nom: string; email: string }[] = [];
  for (const v of VIGNERONS) {
    const [p] = await requete<{ id: string; nom: string }>(
      `select id, nom from producteur where statut <> 'retire' and (nom ilike $1 or nom ilike coalesce($2, $1))
        order by (select count(*) from distributeur_vin d where d.producteur_id = producteur.id) desc limit 1`, [v.motif, v.autre ?? null]);
    if (!p) throw new Error(`Producteur introuvable dans la base de Pat (${v.motif.replace(/%/g, '')}).`);
    producteurs.push({ ...p, email: v.email });
  }
  const selection = `select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, nullif(v.millesime, 'NM') as millesime,
                            coalesce(v.couleur, c.couleur::text) as couleur, coalesce(v.etiquette_url, c.etiquette_url) as etiquette,
                            v.prix_catalogue::float8 as prix, coalesce(p.nom, v.producteur_texte) as producteur, v.producteur_id, v.cuvee_id,
                            v.prix_public::float8 as prix_public
                       from distributeur_vin v join distributeur d on d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%'
                       left join cuvee c on c.id = v.cuvee_id left join producteur p on p.id = v.producteur_id
                      where v.archive_le is null`;
  const desVignerons = await requete<VinDemo>(`${selection} and v.producteur_id = any($1) order by v.cave_ordre nulls last`, [producteurs.map((p) => p.id)]);
  const autres = await requete<VinDemo>(`${selection} and not (coalesce(v.producteur_id, '') = any($1)) and coalesce(v.etiquette_url, c.etiquette_url) is not null
                                           order by v.cave_ordre nulls last limit 12`, [producteurs.map((p) => p.id)]);
  if (!desVignerons.length) throw new Error('Aucun vin de Vietti ni de Sassicaia dans le catalogue de LVQNEP : impossible de garnir les frigos.');
  journal.push(`Vignerons : ${producteurs.map((p) => p.nom).join(' et ')} (${desVignerons.length} vins), plus ${autres.length} vins de la sélection de Pat`);

  // 2. Clients réels effacés : tous les restaurants (frigos, cartes, commandes…), les comptes (sauf les super-admins).
  const existantes = new Set(await tablesPubliques());
  const effacer = A_EFFACER.filter((t) => existantes.has(t));
  await requete(`truncate ${effacer.map(q).join(', ')} cascade`);
  const admins = (process.env.PAT_ADMIN_EMAILS ?? '').split(/[,;\s]+/).map((e) => e.replace(/["'<>]/g, '').trim().toLowerCase()).filter(Boolean);
  await requete('delete from compte where not (lower(email) = any($1::text[]))', [admins]);
  await requete('delete from client_boutique');
  await requete('delete from acces_producteur');
  const r = await requete('delete from restaurant returning id');
  await requete(`delete from reglage_serveur`).catch(() => null); // jetons et réglages des services du site réel
  journal.push(`${r.length} restaurants réels effacés, ${effacer.length} tables de clients vidées`);

  // 3. Restaurants fictifs, chacun avec un ou deux frigos garnis : surtout les vins des deux vignerons, et quelques autres.
  let bouteilles = 0, frigos = 0, ventes = 0;
  const premiers: string[] = [];
  for (const [i, f] of RESTOS.entries()) {
    const id = `demo-${identifiant(f.nom)}`;
    if (premiers.length < 3) premiers.push(id);
    await requete(`insert into restaurant (id, nom, couleur, couleur_claire, statut, origine, cree_par, ville, commande_adresse, latitude, longitude, adresse_verifiee_le, commande_societe, gestion_cave)
                   values ($1, $2, $3, '#F4F1EC', 'en_service', 'super_admin', 'démo', $4, $5, $6, $7, now(), $2, true)`,
      [id, f.nom, f.couleur, f.ville, adresseDe(f), f.lat, f.lon]);
    for (let k = 0; k < (f.frigos ?? 1); k++) {
      const frigo = `${id}-frigo-${k + 1}`;
      const consigne = 10 + ((i * 7 + k * 3) % 30) / 10; // 10,0 à 12,9 °C
      await requete(`insert into frigo (id, restaurant_id, nom, capacite, statut, temperature, temperature_le, synchro_le, cycle, source)
                     values ($1, $2, $3, 48, 0, $4, now(), now(), 0, 'quidvinum')`, [frigo, id, k ? 'Frigo du bar' : 'Frigo de la salle', consigne]);
      frigos++;
      // Une semaine de températures, autour de sa consigne.
      await requete(`insert into frigo_temperature (frigo_id, mesure_le, temperature)
                     select $1, g, round(($2 + sin(extract(epoch from g) / 21600) * 0.6 + random() * 0.3)::numeric, 1)
                       from generate_series(now() - interval '7 days', now(), interval '30 minutes') g on conflict do nothing`, [frigo, consigne]);
      // Contenu : 4 à 8 références, deux à quatre bouteilles chacune (les vins des deux vignerons d'abord).
      const choix = [...desVignerons.filter((_, j) => (i + j + k) % 2 === 0), ...autres.filter((_, j) => (i + j + k) % 4 === 0)].slice(0, 4 + ((i + k) % 5));
      for (const [j, v] of choix.entries()) for (let n = 0; n < 2 + ((i + j) % 3); n++) {
        await requete(`insert into frigo_bouteille (id, frigo_id, restaurant_id, entree_le, millesime, nom, producteur, couleur, distributeur_vin_id, image_url, prix_achat)
                       values ($1, $2, $3, now() - make_interval(days => $4), $5, $6, $7, $8, $9, $10, $11)`,
          [`demo-${randomUUID()}`, frigo, id, 3 + ((i + j) % 20), Number(v.millesime) || null, v.libelle, v.producteur, v.couleur, v.id, v.etiquette, v.prix]);
        bouteilles++;
      }
      // Les vins du frigo sont dans la cave et sur la carte du restaurant (comme le fait la synchronisation des frigos).
      for (const v of choix)
        await requete(`insert into vin_carte (id, restaurant_id, couleur, libelle, millesime, format, stock, cuvee_id, producteur_id, producteur_texte, disponible,
                                              etiquette_url, etiquette_source, frigo, distributeur_vin_id, prix, ordre)
                       values ($1, $2, $3::couleur_vin, $4, $5, 'bouteille', 0, $6, $7, $8, true, $9, 'cuvee', true, $10, $11,
                               (select coalesce(max(ordre), 0) + 1 from vin_carte where restaurant_id = $2))
                       on conflict do nothing`,
          [`${id}-${identifiant(v.id)}`, id, v.couleur ?? 'rouge', v.libelle, v.millesime, v.cuvee_id, v.producteur_id, v.producteur, v.etiquette, v.id, v.prix_public]);
      // Six mois de ventes passées (bons d'achat et factures faits au passage suivant).
      const vendus = await requete(`insert into frigo_vente (bouteille_id, restaurant_id, frigo_nom, distributeur_vin_id, libelle, millesime, prix, sortie_le)
          select $1 || '-vendue-' || g, $2, $3, v.id, v.libelle, v.millesime, v.prix,
                 date_trunc('day', now() - make_interval(days => 1 + (g * 37 + $5) % 180)) + make_interval(hours => 12 + g % 10)
            from generate_series(1, $4) g
            join lateral (select * from json_to_recordset($6::json) as x(id text, libelle text, millesime text, prix numeric) offset (g % $7) limit 1) v on true
          returning 1`, [frigo, id, k ? 'Frigo du bar' : 'Frigo de la salle', 12 + (i * 5) % 25, i * 11,
        JSON.stringify(choix.map((v) => ({ id: v.id, libelle: v.libelle, millesime: v.millesime, prix: v.prix }))), Math.max(choix.length, 1)]);
      ventes += vendus.length;
    }
  }
  journal.push(`${RESTOS.length} restaurants fictifs, ${frigos} frigos, ${bouteilles} bouteilles, ${ventes} ventes passées`);

  // 4. Comptes de démo : un restaurant (accès aux trois premiers), et un compte par vigneron pour le portail.
  const empreinte = await hacherMotDePasse(motDePasse);
  const compte = async (email: string) => (await requete<{ id: string }>(
    `insert into compte (email, mot_de_passe) values ($1, $2) on conflict (lower(email)) do update set mot_de_passe = excluded.mot_de_passe returning id`,
    [email, empreinte]))[0];
  const resto = await compte(EMAIL_RESTO_DEMO);
  for (const id of premiers)
    await requete(`insert into acces_restaurant (user_id, email, restaurant_id) values ($1, $2, $3) on conflict do nothing`, [resto.id, EMAIL_RESTO_DEMO, id]);
  for (const p of producteurs) {
    const c = await compte(p.email);
    await requete(`insert into acces_producteur (compte_id, producteur_id, cree_par) values ($1, $2, 'démo') on conflict do nothing`, [c.id, p.id]);
  }
  journal.push(`Comptes : ${EMAIL_RESTO_DEMO} (${premiers.length} restaurants), ${producteurs.map((p) => `${p.email} (${p.nom})`).join(', ')}`);

  // 5. Photo de cet état : la remise à zéro de chaque nuit y revient.
  await photographier();
  journal.push('Photo de la démo enregistrée : la base y revient chaque nuit');
  return journal;
}

/** Copie de toutes les tables dans le schéma demo_ref (remplace la photo précédente). */
export async function photographier() {
  await requete(`drop schema if exists ${SCHEMA} cascade`);
  await requete(`create schema ${SCHEMA}`);
  for (const t of await tablesPubliques()) await requete(`create table ${SCHEMA}.${q(t)} as table public.${q(t)}`);
}

/** Ordre de remplissage : une table après celles qu'elle référence (clés étrangères). */
async function ordreTables(tables: string[]): Promise<string[]> {
  const liens = await requete<{ t: string; ref: string }>(
    `select c.conrelid::regclass::text as t, c.confrelid::regclass::text as ref from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.conrelid <> c.confrelid`);
  const nu = (s: string) => s.replace(/^public\./, '').replace(/^"|"$/g, '');
  const dep = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const l of liens) if (dep.has(nu(l.t)) && dep.has(nu(l.ref))) dep.get(nu(l.t))!.add(nu(l.ref));
  const ordre: string[] = [], vu = new Set<string>();
  const visiter = (t: string, pile: Set<string>) => {
    if (vu.has(t) || pile.has(t)) return;
    pile.add(t);
    for (const d of dep.get(t) ?? []) visiter(d, pile);
    pile.delete(t); vu.add(t); ordre.push(t);
  };
  for (const t of tables) visiter(t, new Set());
  return ordre;
}

/** Remise à zéro : chaque table reprend le contenu de la photo. Les tables apparues depuis (nouvelle migration) sont vidées. */
export async function remettreDemo(): Promise<boolean> {
  if (!modeDemo()) return false;
  const [photo] = await requete<{ ok: boolean }>(`select exists (select 1 from pg_namespace where nspname = $1) as ok`, [SCHEMA]);
  if (!photo?.ok) { console.error('[démo] pas de photo : lancez « npm run preparer-demo » une fois'); return false; }
  const tables = await tablesPubliques();
  const dansPhoto = new Set((await requete<{ t: string }>(`select table_name as t from information_schema.tables where table_schema = $1`, [SCHEMA])).map((r) => r.t));
  await requete(`truncate ${tables.map(q).join(', ')} cascade`);
  for (const t of await ordreTables(tables)) {
    if (!dansPhoto.has(t)) continue;
    // Colonnes communes seulement : une colonne ajoutée depuis la photo garde sa valeur par défaut. Une ligne déjà écrite par un
    // déclencheur (température notée à l'insertion d'un frigo) n'empêche pas la reprise.
    const cols = (await requete<{ c: string }>(
      `select a.column_name as c from information_schema.columns a join information_schema.columns b
          on b.table_schema = $2 and b.table_name = a.table_name and b.column_name = a.column_name
        where a.table_schema = 'public' and a.table_name = $1 and a.is_generated = 'NEVER' order by a.ordinal_position`, [t, SCHEMA])).map((r) => q(r.c));
    if (cols.length) await requete(`insert into public.${q(t)} (${cols.join(', ')}) overriding system value select ${cols.join(', ')} from ${SCHEMA}.${q(t)} on conflict do nothing`);
  }
  // Compteurs (numéros de commande…) remis après les lignes reprises.
  const seqs = await requete<{ t: string; c: string; s: string }>(
    `select d.refobjid::regclass::text as t, a.attname as c, s.oid::regclass::text as s from pg_class s
       join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i') join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
      where s.relkind = 'S' and s.relnamespace = 'public'::regnamespace`);
  for (const x of seqs) await requete(`select setval('${x.s}', coalesce((select max(${q(x.c)}) from ${x.t}), 0) + 1, false)`).catch(() => null);
  console.log('[démo] base remise à zéro');
  return true;
}

/**
 * Frigos simulés (toutes les 10 minutes) : une température relevée pour chacun ; de 11 h à 23 h, des bouteilles sortent
 * (vendues 30 minutes plus tard) ; un frigo à moitié vide est regarni (bon de consignation au passage suivant).
 */
export async function simulerFrigo() {
  if (!modeDemo()) return;
  const frigos = await requete<{ id: string; restaurant_id: string; t: number | null }>(
    `select id, restaurant_id, (select avg(temperature)::float8 from ${SCHEMA}.frigo_temperature x where x.frigo_id = f.id) as t
       from frigo f where f.id like 'demo-%'`).catch(() => []);
  const heure = Number(new Intl.DateTimeFormat('fr-BE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Brussels' }).format(new Date()));
  for (const f of frigos) {
    const t = ((f.t ?? 11.5) + Math.sin(Date.now() / 21_600_000) * 0.6 + Math.random() * 0.3).toFixed(1);
    await requete(`update frigo set temperature = $2, temperature_le = now(), synchro_le = now() where id = $1`, [f.id, t]);
    await requete(`insert into frigo_temperature (frigo_id, mesure_le, temperature) values ($1, now(), $2) on conflict do nothing`, [f.id, t]);
    if (heure >= 11 && heure < 23 && Math.random() < 0.2)
      await requete(`update frigo_bouteille set absente_depuis = now() where id = (select id from frigo_bouteille where frigo_id = $1
                       and absente_depuis is null and livraison_id is not null order by random() limit 1)`, [f.id]);
    const [{ n, initial }] = await requete<{ n: number; initial: number }>(
      `select (select count(*)::int from frigo_bouteille where frigo_id = $1 and absente_depuis is null) as n,
              (select count(*)::int from ${SCHEMA}.frigo_bouteille where frigo_id = $1) as initial`, [f.id]);
    if (n * 2 < initial) await requete(`insert into frigo_bouteille (id, frigo_id, restaurant_id, entree_le, millesime, nom, producteur, couleur, distributeur_vin_id, image_url, prix_achat)
                                          select 'demo-' || gen_random_uuid(), frigo_id, restaurant_id, now(), millesime, nom, producteur, couleur, distributeur_vin_id, image_url, prix_achat
                                            from ${SCHEMA}.frigo_bouteille where frigo_id = $1`, [f.id]);
  }
  for (const r of new Set(frigos.map((f) => f.restaurant_id))) await enregistrerVentes(r);
}
