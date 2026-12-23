import 'server-only';
// Frigos connectés WineMS : bouteilles en consignation (LVQNEP), détectées par leur tag NFC. Quid Vinum relit régulièrement
// l'accès réservé de WineMS (WINEMS_API_URL + WINEMS_API_KEY) et garde, pour chaque restaurant relié à son client WineMS,
// l'état de ses frigos et les bouteilles présentes. Sans configuration, rien ne se passe.
import { requete } from '../db';
import { RETOUR_PROTEGE_H } from './retour';
import { randomUUID } from 'node:crypto';
import { presenterVinsDuFrigo } from './presentations';
import { ligneDuVinWineMS, lireFrigosWineMS, nomCommun, type ClientWineMS } from './winems-donnees';
import { ajouterVinCommande } from '../admin/distributeur-vin';
import { adressePour } from '../domaines';
import { enregistrerVentes } from './mouvements';

export const winemsConfigure = () => Boolean(process.env.WINEMS_API_URL?.trim() && process.env.WINEMS_API_KEY?.trim());

/**
 * QR code du frigo : WineMS renvoie les clients d'un restaurant relié vers son app Quid Vinum. L'adresse est posée par
 * Quid Vinum dans la fiche du client WineMS (null : lien retiré). Retenue ici une fois posée, pour ne pas la renvoyer à chaque lecture.
 */
const redirectionsPosees = new Map<string, string | null>();
export async function poserRedirectionQr(client: string, url: string | null): Promise<boolean> {
  if (!winemsConfigure() || redirectionsPosees.get(client) === url) return false;
  try {
    const r = await fetch(`${process.env.WINEMS_API_URL!.trim().replace(/\/$/, '')}/quidvinum/redirection`, {
      method: 'POST', headers: { 'x-api-key': process.env.WINEMS_API_KEY!.trim(), 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ client, url }), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return false; // WineMS pas encore à jour (404) : on réessaiera à la prochaine lecture
    redirectionsPosees.set(client, url);
    return true;
  } catch { return false; }
}
/** Adresse où le QR code du frigo d'un client WineMS renvoie (l'app du restaurant, côté clients). */
export const adresseQr = (client: string) => { const base = adressePour('/winems'); return base ? `${base}/winems/${encodeURIComponent(client)}` : null; };

/** Cycles de vie d'un frigo que Quid Vinum peut poser dans WineMS (le retrait définitif du parc reste dans WineMS). */
export const CYCLES_FRIGO: [number, string][] = [[0, 'En service'], [1, 'Au dépôt'], [2, 'En maintenance']];

/**
 * Change le cycle de vie d'un frigo dans WineMS, puis ici. Renvoie null si tout s'est bien passé, sinon la raison.
 * Un frigo remis « en service » redevient surveillé : ses bouteilles sorties sont retirées au relevé suivant, puis vendues.
 */
export async function changerCycleFrigo(frigoId: string, cycle: number): Promise<string | null> {
  if (!CYCLES_FRIGO.some(([c]) => c === cycle)) return 'État inconnu.';
  // Frigo passé à Quid Vinum : son état se règle ici, WineMS n'est plus consulté.
  const [f] = await requete<{ source: string }>('select source from frigo where id = $1', [frigoId]);
  if (f?.source === 'quidvinum') { await requete('update frigo set cycle = $2 where id = $1', [frigoId, cycle]); return null; }
  if (!winemsConfigure()) return 'L’accès à WineMS n’est pas réglé (WINEMS_API_URL, WINEMS_API_KEY).';
  let r: Response;
  try {
    r = await fetch(`${process.env.WINEMS_API_URL!.trim().replace(/\/$/, '')}/quidvinum/frigos/${encodeURIComponent(frigoId)}/cycle`, {
      method: 'POST', headers: { 'x-api-key': process.env.WINEMS_API_KEY!.trim(), 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ cycle }), signal: AbortSignal.timeout(15_000) });
  } catch { return 'WineMS n’a pas répondu.'; }
  if (r.status === 404) return 'WineMS ne connaît pas encore ce changement d’état (version de WineMS à mettre à jour), ou ce frigo a été retiré du parc.';
  if (!r.ok) return `WineMS a refusé le changement (réponse ${r.status}).`;
  await requete('update frigo set cycle = $2 where id = $1', [frigoId, cycle]);
  return null;
}

/** Relit WineMS et met à jour les frigos et leurs bouteilles ; renvoie le nombre de frigos mis à jour. */
export async function synchroniserFrigos(): Promise<number> {
  if (!winemsConfigure()) return 0;
  // Historique des températures (portail des producteurs) : un an et un mois gardés.
  await requete(`delete from frigo_temperature where mesure_le < now() - interval '400 days'`).catch(() => undefined);
  const clients: ClientWineMS[] = await lireFrigosWineMS(process.env.WINEMS_API_URL!.trim(), process.env.WINEMS_API_KEY!.trim());
  const relies = await requete<{ id: string; winems_client_id: string }>('select id, winems_client_id from restaurant where winems_client_id is not null');
  let n = 0;
  for (const r of relies) {
    const client = clients.find((c) => String(c.id) === r.winems_client_id.trim());
    if (!client) continue;
    // Son QR code WineMS ouvre son app Quid Vinum.
    const qr = adresseQr(String(client.id));
    if (qr) await poserRedirectionQr(String(client.id), qr);
    const vus: string[] = [];
    // Frigos passés à Quid Vinum (bascule faite) : WineMS n'y écrit plus rien, le relevé Centiloc s'en charge.
    const aQuidVinum = new Set((await requete<{ id: string }>(`select id from frigo where restaurant_id = $1 and source = 'quidvinum'`, [r.id])).map((x) => x.id));
    for (const f of client.frigos) {
      const id = String(f.id);
      vus.push(id);
      if (aQuidVinum.has(id)) continue;
      await requete(
        `insert into frigo (id, restaurant_id, nom, emplacement, capacite, statut, statut_depuis, temperature, temperature_le, cycle, synchro_le)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
         on conflict (id) do update set restaurant_id = excluded.restaurant_id, nom = excluded.nom, emplacement = excluded.emplacement,
           capacite = excluded.capacite, statut = excluded.statut, statut_depuis = excluded.statut_depuis, temperature = excluded.temperature,
           temperature_le = excluded.temperature_le, cycle = excluded.cycle, synchro_le = now()`,
        [id, r.id, f.nom, f.emplacement, f.capacite, f.statut, f.statutDepuis, f.temperature, f.temperatureLe, f.cycle ?? null]);
      // Bouteilles absentes : notées absentes (depuis quand) ; vendues après 30 minutes (voir mouvements.ts), revenues avant
      // elles n'ont rien été. Seulement quand WineMS voit vraiment le frigo (connecté, en service) : un frigo déconnecté
      // ou en maintenance ne vend rien.
      const tags = f.bouteilles.map((b) => String(b.id));
      if (f.statut === 0 && (f.cycle == null || f.cycle === 0)) {
        await requete('update frigo_bouteille set absente_depuis = coalesce(absente_depuis, now()) where frigo_id = $1 and not (id = any($2))', [id, tags]);
      }
      for (const b of f.bouteilles) {
        await requete(
          `insert into frigo_bouteille (id, frigo_id, restaurant_id, emplacement, entree_le, millesime, winems_vin_id, nom, producteur, appellation,
             couleur, cepages, pays, prix_achat, prix_conseille, image_url)
           select $1, $2, $3, $4, $5::timestamptz, $6::int, $7, $8, $9, $10, $11, $12, $13, $14::numeric, $15::numeric, $16
           -- Bouteille rendue à LVQNEP (app iPhone) : pas remise dans le frigo tant que la plaque la voit encore.
            where not exists (select 1 from frigo_retour fr where fr.bouteille_id = $1 and fr.retour_le > now() - make_interval(hours => ${RETOUR_PROTEGE_H}))
           on conflict (id) do update set frigo_id = excluded.frigo_id, restaurant_id = excluded.restaurant_id, emplacement = excluded.emplacement,
             entree_le = excluded.entree_le, millesime = excluded.millesime, winems_vin_id = excluded.winems_vin_id, nom = excluded.nom,
             producteur = excluded.producteur, appellation = excluded.appellation, couleur = excluded.couleur, cepages = excluded.cepages,
             pays = excluded.pays, prix_achat = excluded.prix_achat, prix_conseille = excluded.prix_conseille, image_url = excluded.image_url,
             absente_depuis = null`,
          [String(b.id), id, r.id, b.emplacement, b.entreeLe, b.millesime, b.vin ? String(b.vin.id) : null, b.vin?.nom ?? 'Vin inconnu',
            b.vin?.producteur ?? null, b.vin?.appellation ?? null, b.vin?.couleur ?? null, b.vin?.cepages ?? null, b.vin?.pays ?? null,
            b.prixClient, b.prixFinal, b.vin?.image && /^https:\/\//i.test(b.vin.image) ? b.vin.image : null]);
      }
      n++;
    }
    // Frigos qui ne sont plus chez ce client (retirés, réaffectés) : effacés, avec leurs bouteilles.
    await requete(`delete from frigo where restaurant_id = $1 and source = 'winems' and not (id = any($2))`, [r.id, vus]);
    // Liens avec la base d'abord (prix du restaurant), puis les bouteilles sorties depuis plus de 30 minutes : vendues.
    await vinsDuFrigoDansLaCave(r.id).catch((e) => console.error('[frigos] cave', r.id, (e as Error).message));
    await enregistrerVentes(r.id).catch((e) => console.error('[frigos] ventes', r.id, (e as Error).message));
    await vinsDuFrigoDansLaCave(r.id).catch((e) => console.error('[frigos] cave', r.id, (e as Error).message));
  }
  return n;
}

/**
 * Les vins du frigo, vins comme les autres : chaque bouteille est rattachée à sa ligne du catalogue LVQNEP (par le vin WineMS
 * déjà lié, sinon par le nom, et le lien est alors gardé) ; chaque vin du frigo a sa ligne dans la cave du restaurant
 * (distributeur LVQNEP, prix convenus), marquée « frigo », dont le stock est le nombre de bouteilles présentes.
 */
/** Couleur d'un vin WineMS (red, white…) en couleur de Quid Vinum. */
const COULEURS_WINEMS: Record<string, string> = { red: 'rouge', rouge: 'rouge', white: 'blanc', blanc: 'blanc', rose: 'rose', rosé: 'rose', sparkling: 'bulles', bulles: 'bulles', sweet: 'doux', doux: 'doux', orange: 'orange' };

type LigneCatalogue = { id: string; libelle: string; winems_vin_id: string | null; winems_vins_lies: string[]; producteur_texte: string | null; actif: boolean };
const lireCatalogue = (distributeur: string) => requete<LigneCatalogue>(
  // Lignes proposées, et celles ajoutées depuis WineMS qui attendent d'être validées (pas encore proposées).
  'select id, libelle, winems_vin_id, winems_vins_lies, producteur_texte, actif from distributeur_vin where distributeur_id = $1 and (actif or winems_vin_id is not null)', [distributeur]);
const lvqnep = async () => (await requete<{ id: string; nom: string }>(`select id, nom from distributeur where lower(nom) like '%lvqnep%' order by cree_le limit 1`))[0];

/**
 * La ligne du catalogue LVQNEP d'un vin WineMS : celle déjà liée à ce vin, sinon une ligne proposée du même nom (sans accents ni
 * lettres doublées), pas encore liée, et le lien est alors gardé. Absente : ajoutée depuis WineMS (nom, producteur, appellation,
 * couleur, photo), reliée à son vin WineMS : proposée si le vin est arrivé dans un frigo (il est déjà chez le restaurant), sinon
 * à valider dans la fiche LVQNEP.
 */
async function ligneDuCatalogue(distributeur: string, catalogue: LigneCatalogue[], vin: { winems_vin_id: string | null; nom: string;
  producteur: string | null; appellation: string | null; couleur: string | null; millesime?: number | null; image: string | null }, actif: boolean): Promise<LigneCatalogue | undefined> {
  const w = vin.winems_vin_id;
  const trouve = ligneDuVinWineMS(catalogue, w, vin.nom);
  let ligne = trouve?.ligne;
  if (ligne && w && trouve?.lien === 'principal') {
    await requete(`update distributeur_vin set winems_vin_id = $2, producteur_texte = coalesce(nullif(producteur_texte, ''), $3)
                    where id = $1 and winems_vin_id is null`, [ligne.id, w, vin.producteur]);
    ligne.winems_vin_id = w;
  } else if (ligne && w && trouve?.lien === 'autre') {
    // Le même vin sous un autre numéro WineMS : gardé sur la ligne, pas de doublon.
    await requete('update distributeur_vin set winems_vins_lies = array_append(winems_vins_lies, $2) where id = $1 and not ($2 = any(winems_vins_lies))', [ligne.id, w]);
    ligne.winems_vins_lies = [...ligne.winems_vins_lies, w];
  }
  if (ligne || !w) return ligne;
  const couleur = COULEURS_WINEMS[(vin.couleur ?? '').toLowerCase()] ?? null;
  await requete(
    `insert into distributeur_vin (id, distributeur_id, cle, libelle, producteur_texte, appellation, millesime, couleur, actif, ordre, winems_vin_id, etiquette_url)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $11, (select coalesce(max(ordre), 0) + 1 from distributeur_vin where distributeur_id = $2), $9, $10)
     on conflict (distributeur_id, cle) do nothing`,
    [randomUUID(), distributeur, `frigo|winems|${w}`, vin.nom, vin.producteur, vin.appellation, vin.millesime != null ? String(vin.millesime) : null, couleur, w,
      vin.image && /^https:\/\//i.test(vin.image) ? vin.image : null, actif]);
  const [x] = await requete<{ id: string }>('select id from distributeur_vin where distributeur_id = $1 and cle = $2', [distributeur, `frigo|winems|${w}`]);
  if (!x) return undefined;
  ligne = { id: x.id, libelle: vin.nom, winems_vin_id: w, winems_vins_lies: [], producteur_texte: vin.producteur, actif };
  catalogue.push(ligne);
  return ligne;
}

/**
 * Tous les vins de WineMS dans le catalogue LVQNEP, même pas encore dans un frigo : un vin ajouté dans WineMS y arrive « à valider »,
 * avec les prix convenus pour chaque restaurant relié (un prix déjà réglé n'est jamais remplacé). Renvoie le nombre de vins ajoutés.
 */
export async function catalogueDepuisWineMS(): Promise<number> {
  if (!winemsConfigure()) return 0;
  const d = await lvqnep();
  if (!d) return 0;
  const r = await fetch(`${process.env.WINEMS_API_URL!.trim().replace(/\/$/, '')}/quidvinum/vins`, {
    headers: { 'x-api-key': process.env.WINEMS_API_KEY!.trim(), accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (r.status === 404) return 0; // WineMS pas encore à jour
  if (!r.ok) throw new Error(`WineMS a répondu ${r.status}.`);
  const { vins } = await r.json() as { vins?: { id: number | string; nom: string; producteur: string | null; appellation: string | null; couleur: string | null;
    image: string | null; millesimes?: (number | string)[]; prix?: { client: number | string; prixClient: number | null; prixFinal: number | null }[] }[] };
  if (!Array.isArray(vins)) throw new Error('Réponse de WineMS illisible.');
  const catalogue = await lireCatalogue(d.id);
  const avant = catalogue.length;
  const restos = await requete<{ id: string; winems_client_id: string }>('select id, winems_client_id from restaurant where winems_client_id is not null');
  for (const v of vins) {
    if (!v?.id || !v.nom) continue;
    const ligne = await ligneDuCatalogue(d.id, catalogue, { ...v, winems_vin_id: String(v.id) }, false);
    if (!ligne) continue;
    // Les millésimes que WineMS connaît pour ce vin : proposés au moment d'associer des tags (« Tags et bouteilles »).
    const annees = [...new Set((v.millesimes ?? []).map(Number).filter((m) => Number.isInteger(m) && m > 1900 && m < 2100))];
    if (annees.length) await requete(`update distributeur_vin set millesimes_frigo = array(select distinct m from unnest(millesimes_frigo || $2::int[]) as m order by m)
                                       where id = $1 and not (millesimes_frigo @> $2::int[])`, [ligne.id, annees]);
    for (const p of v.prix ?? []) {
      const resto = restos.find((x) => x.winems_client_id.trim() === String(p.client));
      if (!resto || (p.prixClient == null && p.prixFinal == null)) continue;
      await requete(`insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente) values ($1, $2, $3, $4)
                     on conflict (distributeur_vin_id, restaurant_id) do nothing`, [ligne.id, resto.id, p.prixClient, p.prixFinal]);
    }
  }
  return catalogue.length - avant;
}

export async function vinsDuFrigoDansLaCave(resto: string) {
  const d = await lvqnep();
  if (!d) return;
  const catalogue = await lireCatalogue(d.id);
  const bouteilles = await requete<{ id: string; winems_vin_id: string | null; nom: string; producteur: string | null; appellation: string | null;
    couleur: string | null; millesime: number | null; image_url: string | null }>(
    // Seulement les bouteilles reçues de WineMS : celles d'un frigo passé à Quid Vinum portent déjà le vin associé à leur tag.
    `select fb.id, fb.winems_vin_id, fb.nom, fb.producteur, fb.appellation, fb.couleur, fb.millesime, fb.image_url from frigo_bouteille fb
       left join frigo f on f.id = fb.frigo_id where fb.restaurant_id = $1 and coalesce(f.source, 'winems') = 'winems'`, [resto]);
  for (const b of bouteilles) {
    const ligne = await ligneDuCatalogue(d.id, catalogue, { ...b, image: b.image_url }, true);
    await requete('update frigo_bouteille set distributeur_vin_id = $2 where id = $1', [b.id, ligne?.id ?? null]);
  }
  // Un vin arrivé dans un frigo est chez le restaurant : sa ligne ajoutée depuis WineMS, encore à valider, devient proposée.
  await requete(`update distributeur_vin set actif = true where not actif and not hors_vente_restaurant and cle like 'frigo|winems|%'
                  and id in (select distributeur_vin_id from frigo_bouteille where restaurant_id = $1)`, [resto]);
  // Prix de ce restaurant pour chaque vin du frigo pas encore réglé : ceux de WineMS (achat, prix final conseillé), modifiables
  // ensuite dans la fiche LVQNEP. Un prix déjà réglé n'est jamais remplacé.
  await requete(
    `insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente)
     select fb.distributeur_vin_id, fb.restaurant_id, max(fb.prix_achat), max(fb.prix_conseille) from frigo_bouteille fb
      where fb.restaurant_id = $1 and fb.distributeur_vin_id is not null and (fb.prix_achat is not null or fb.prix_conseille is not null)
      group by 1, 2
     on conflict (distributeur_vin_id, restaurant_id) do nothing`, [resto]);
  // Le distributeur LVQNEP chez ce restaurant, puis une ligne de cave par vin du frigo.
  await requete(`insert into fournisseur (id, restaurant_id, nom, distributeur_id) select $1, $2, $3, $4
                  where not exists (select 1 from fournisseur where restaurant_id = $2 and distributeur_id = $4)`, [randomUUID(), resto, d.nom, d.id]);
  const [f] = await requete<{ id: string }>('select id from fournisseur where restaurant_id = $1 and distributeur_id = $2', [resto, d.id]);
  const presents = await requete<{ distributeur_vin_id: string; bouteilles: number }>(
    `select fb.distributeur_vin_id, count(*)::int as bouteilles from frigo_bouteille fb
      where fb.distributeur_vin_id is not null and fb.restaurant_id = $1 and fb.absente_depuis is null group by 1`, [resto]);
  // Vin du frigo de la carte qui a perdu son lien avec le catalogue (fiche retouchée) : relié de nouveau à sa ligne LVQNEP,
  // par le nom ; le double créé entre-temps par le frigo est retiré (son prix repris si la ligne n'en a pas).
  const orphelins = await requete<{ id: string; libelle: string; prix: number | null }>(
    `select id, libelle, prix::float8 as prix from vin_carte where restaurant_id = $1 and frigo and distributeur_vin_id is null`, [resto]);
  if (orphelins.length) {
    const lignes = await requete<{ id: string; libelle: string }>('select id, libelle from distributeur_vin where distributeur_id = $1 and winems_vin_id is not null', [d.id]);
    for (const o of orphelins) {
      const l = lignes.find((x) => nomCommun(x.libelle) === nomCommun(o.libelle));
      if (!l) continue;
      const doubles = await requete<{ id: string; prix: number | null }>(
        `select id, prix::float8 as prix from vin_carte where restaurant_id = $1 and distributeur_vin_id = $2 and frigo and id like '%-qv-%'
          and not exists (select 1 from commande_ligne c where c.vin_id = vin_carte.id)`, [resto, l.id]);
      await requete('update vin_carte set distributeur_vin_id = $2, prix = coalesce(prix, $3) where id = $1', [o.id, l.id, o.prix ?? doubles.find((x) => x.prix != null)?.prix ?? null]);
      for (const x of doubles) await requete('delete from vin_carte where id = $1', [x.id]).catch((e) => console.error('[frigos] double', x.id, (e as Error).message));
    }
  }
  for (const p of presents) {
    const [deja] = await requete<{ id: string }>('select id from vin_carte where restaurant_id = $1 and distributeur_vin_id = $2 limit 1', [resto, p.distributeur_vin_id]);
    if (deja) { await requete('update vin_carte set frigo = true where id = $1', [deja.id]); continue; }
    const [prix] = await requete<{ prix: number | null; prix_vente: number | null }>(
      'select prix::float8 as prix, prix_vente::float8 as prix_vente from distributeur_vin_prix_restaurant where distributeur_vin_id = $1 and restaurant_id = $2', [p.distributeur_vin_id, resto]);
    const id = await ajouterVinCommande(resto, p.distributeur_vin_id, f?.id ?? null, prix?.prix ?? null, 0);
    if (!id) continue;
    // Prix de vente de départ (celui convenu dans WineMS), appellation de la ligne LVQNEP si la fiche n'en a pas.
    // Le nom de la cuvée (« Castello di Brolio ») à côté de l'appellation (« Chianti Gran Selezione ») quand ils diffèrent.
    await requete(`update vin_carte v set frigo = true, prix = coalesce(v.prix, $2),
                     appellation_texte = coalesce(v.appellation_texte, dv.appellation),
                     nom_vin = coalesce(v.nom_vin, case when dv.appellation is not null and lower(dv.libelle) <> lower(dv.appellation) then dv.libelle end)
                    from distributeur_vin dv where v.id = $1 and dv.id = v.distributeur_vin_id`, [id, prix?.prix_vente ?? null]);
  }
  // Photo d'un vin du frigo sur la carte : d'abord celle du frigo (ligne LVQNEP, sinon WineMS), ensuite celle de la base des vins.
  // Une photo mise par le restaurant lui-même est gardée. Le vin de la base a une étiquette validée : c'est elle, jamais une
  // photo propre à la ligne. Une photo retirée dans Ma cave n'est pas remise.
  await requete(`update vin_carte v set etiquette_url = c.etiquette_url, etiquette_source = 'cuvee', etiquette_statut = 'trouvee'
                   from vin_carte w left join distributeur_vin dv on dv.id = w.distributeur_vin_id join cuvee c on c.id = coalesce(w.cuvee_id, dv.cuvee_id)
                  where w.id = v.id and v.restaurant_id = $1 and v.frigo and v.etiquette_statut is distinct from 'retiree'
                    -- sans photo, ou avec la photo posée par le frigo lui-même (source « fichier »)
                    and (v.etiquette_url is null or v.etiquette_source = 'fichier') and v.etiquette_url is distinct from c.etiquette_url
                    and c.etiquette_url is not null and c.etiquette_source is distinct from 'restaurant'`, [resto]);
  await requete(
    `update vin_carte v set etiquette_url = x.url, etiquette_source = 'fichier', etiquette_statut = 'trouvee'
       from (select fb.distributeur_vin_id, max(coalesce(dv.etiquette_url, fb.image_url, c.etiquette_url)) as url
               from frigo_bouteille fb join distributeur_vin dv on dv.id = fb.distributeur_vin_id left join cuvee c on c.id = dv.cuvee_id
              where fb.restaurant_id = $1 group by 1) x
      where v.restaurant_id = $1 and v.frigo and v.distributeur_vin_id = x.distributeur_vin_id
        and v.etiquette_url is distinct from x.url and v.etiquette_source is distinct from 'restaurant' and v.etiquette_source is distinct from 'cuvee'
        and v.etiquette_statut is distinct from 'retiree' and x.url ~* '^https://'
        and not exists (select 1 from distributeur_vin dv join cuvee c on c.id = coalesce(v.cuvee_id, dv.cuvee_id)
                         where dv.id = v.distributeur_vin_id and c.etiquette_url is not null and c.etiquette_source is distinct from 'restaurant')`, [resto]);
  // Vin du frigo de la carte sans rubrique (sa fiche de la base n'était pas encore reliée à son arrivée) : la région de son
  // appellation, comme les autres vins. Sans cela il reste seul en tête de sa couleur, à l'écart des vins de la même région.
  await requete(
    `update vin_carte v set section = coalesce(t.sous_region, t.region)
       from vin_carte w left join cuvee c on c.id = w.cuvee_id join terroir t on t.id = coalesce(w.appellation_id, c.appellation_id)
      where w.id = v.id and v.restaurant_id = $1 and v.frigo and coalesce(v.section, '') = '' and coalesce(t.sous_region, t.region) is not null`, [resto]);
  // Vins du frigo de la carte encore sans prix : ceux convenus dans la fiche LVQNEP (vente, achat), réglés depuis.
  await requete(`update vin_carte v set prix = coalesce(v.prix, px.prix_vente), prix_achat = coalesce(v.prix_achat, px.prix)
                   from distributeur_vin_prix_restaurant px
                  where v.restaurant_id = $1 and v.frigo and px.distributeur_vin_id = v.distributeur_vin_id and px.restaurant_id = v.restaurant_id
                    and ((v.prix is null and px.prix_vente is not null) or (v.prix_achat is null and px.prix is not null))`, [resto]);
  // Stock des vins du frigo : les bouteilles présentes ; proposés sur la carte tant qu'il en reste.
  await requete(`update vin_carte v set stock = coalesce(x.n, 0), disponible = coalesce(x.n, 0) > 0
                   from (select v2.id, (select count(*)::int from frigo_bouteille b where b.restaurant_id = v2.restaurant_id and b.distributeur_vin_id = v2.distributeur_vin_id and b.absente_depuis is null) as n
                           from vin_carte v2 where v2.restaurant_id = $1 and v2.frigo) x
                  where v.id = x.id and (v.stock is distinct from coalesce(x.n, 0) or v.disponible is distinct from (coalesce(x.n, 0) > 0))`, [resto]);
  // Vin du frigo affiché sans commentaire : Pat l'écrit, comme pour les autres vins (en arrière-plan, sans retarder la synchronisation).
  void presenterVinsDuFrigo(resto).catch((e) => console.error('[frigos] présentations', resto, (e as Error).message));
}

export interface FrigoRestaurant {
  id: string; nom: string; emplacement: string | null; capacite: number | null; statut: number | null; statut_depuis: string | null; cycle: number | null;
  temperature: number | null; temperature_le: string | null; synchro_le: string;
  vins: { nom: string; producteur: string | null; appellation: string | null; couleur: string | null; millesime: number | null;
    bouteilles: number; prix_achat: number | null; prix_conseille: number | null; image_url: string | null }[];
}

/** Frigos d'un restaurant et leurs vins présents (une ligne par vin et millésime, avec le nombre de bouteilles). */
export async function getFrigos(resto: string): Promise<FrigoRestaurant[]> {
  const frigos = await requete<Omit<FrigoRestaurant, 'vins'>>(
    `select id, nom, emplacement, capacite, statut, statut_depuis::text, cycle, temperature::float8 as temperature, temperature_le::text, synchro_le::text
       from frigo where restaurant_id = $1 order by nom`, [resto]);
  if (!frigos.length) return [];
  const vins = await requete<FrigoRestaurant['vins'][number] & { frigo_id: string }>(
    // Nom et prix viennent de la base QV (vin LVQNEP relié, prix propres au restaurant) ; à défaut, de WineMS. Photo : ligne LVQNEP, WineMS, puis base des vins.
    `select fb.frigo_id, coalesce(dv.libelle, fb.nom) as nom, coalesce(fb.producteur, dv.producteur_texte) as producteur,
            coalesce(dv.appellation, fb.appellation) as appellation, coalesce(dv.couleur, fb.couleur) as couleur,
            -- Millésime de la bouteille. Reçue de WineMS sans millésime : celui du catalogue. Associée dans Quid Vinum : le sien, même vide.
            case when f.source = 'quidvinum' then fb.millesime else coalesce(fb.millesime, case when dv.millesime ~ '^\d{4}$' then dv.millesime::int end) end as millesime, count(*)::int as bouteilles,
            max(coalesce(px.prix, fb.prix_achat))::float8 as prix_achat, max(coalesce(px.prix_vente, fb.prix_conseille))::float8 as prix_conseille,
            max(coalesce(dv.etiquette_url, fb.image_url, c.etiquette_url)) as image_url
       from frigo_bouteille fb
       left join frigo f on f.id = fb.frigo_id
       left join distributeur_vin dv on dv.id = fb.distributeur_vin_id
       left join cuvee c on c.id = dv.cuvee_id
       left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = dv.id and px.restaurant_id = fb.restaurant_id
      where fb.restaurant_id = $1 and fb.absente_depuis is null
      group by fb.frigo_id, 2, 3, 4, 5, 6 order by 2, 6`, [resto]);
  return frigos.map((f) => ({ ...f, vins: vins.filter((v) => v.frigo_id === f.id).map(({ frigo_id: _f, ...v }) => v) }));
}
