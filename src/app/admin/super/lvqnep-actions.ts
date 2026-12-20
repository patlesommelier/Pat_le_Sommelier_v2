'use server';
// Super-admin — LVQNEP : prix (achat, restaurants, particuliers) et inventaire du stock, comme pour un restaurant.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { COULEURS_LVQNEP } from '@/lib/lvqnep/calculs';
import { randomUUID } from 'node:crypto';
import { ajouterCuveesManquantes, ajouterProducteurBase, completerDepuisLesCartes, relierProducteur } from '@/lib/distributeurs/rattachement';
import { cleVin, contenanceTarif } from '@/lib/distributeurs/tarif';
import { lvqnep } from '@/lib/lvqnep/donnees';

type Retour = { ok?: string; erreur?: string };
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
/** Prix (virgule ou point) ; vide : null ; illisible : undefined. */
const prix = (f: FormData, k: string): number | null | undefined => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Number(v.replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined;
};
const entier = (f: FormData, k: string) => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Math.round(Number(v.replace(',', '.')));
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
};

/**
 * Prix d'achat, prix restaurant (tarif) et prix public de chaque vin affiché, et ses deux cases : proposé aux restaurants (il est
 * alors dans la liste de prix du distributeur), proposé aux particuliers. Retiré des restaurants, le vin reste ici, en stock.
 * Le stock se change ici aussi, directement (l'inventaire reste pour un comptage complet, gardé dans l'historique).
 * Appelé à chaque champ changé : le tableau s'enregistre tout seul.
 */
export async function enregistrerPrixLvqnep(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const ids = [...f.keys()].filter((k) => k.startsWith('vu_')).map((k) => k.slice(3));
  const lignes = ids.map((id) => ({ id, achat: prix(f, `achat_${id}`), resto: prix(f, `resto_${id}`), pub: prix(f, `public_${id}`),
    restaurants: f.get(`vr_${id}`) === 'on', particuliers: f.get(`vp_${id}`) === 'on', frigo: f.get(`vf_${id}`) === 'on' }));
  const lisibles = lignes.filter((l) => l.achat !== undefined && l.resto !== undefined && l.pub !== undefined);
  if (lisibles.length) {
    await requete(
      // Un seul prix d'achat : le « Prix QV » de la fiche du distributeur est ce prix.
      `update distributeur_vin v set prix_achat = x.achat, prix_qv = x.achat, prix_catalogue = x.resto, prix_public = x.pub, maj_le = now(),
                actif = x.restaurants, hors_vente_restaurant = not x.restaurants, vente_particuliers = x.particuliers, frigo = x.frigo
         from unnest($2::text[], $3::numeric[], $4::numeric[], $5::numeric[], $6::bool[], $7::bool[], $8::bool[]) as x(id, achat, resto, pub, restaurants, particuliers, frigo)
        where v.distributeur_id = $1 and v.id = x.id
          and (v.prix_achat is distinct from x.achat or v.prix_qv is distinct from x.achat or v.prix_catalogue is distinct from x.resto or v.prix_public is distinct from x.pub
               or v.actif is distinct from x.restaurants or v.hors_vente_restaurant is distinct from not x.restaurants or v.vente_particuliers is distinct from x.particuliers or v.frigo is distinct from x.frigo)`,
      [d.id, lisibles.map((l) => l.id), lisibles.map((l) => l.achat), lisibles.map((l) => l.resto), lisibles.map((l) => l.pub),
        lisibles.map((l) => l.restaurants), lisibles.map((l) => l.particuliers), lisibles.map((l) => l.frigo)]);
  }
  // Stock changé directement dans le tableau (sans passer par l'inventaire) : seulement les vins dont le nombre a changé.
  const stocks = ids.map((id) => ({ id, stock: f.has(`stock_${id}`) ? entier(f, `stock_${id}`) : null })).filter((x) => x.stock != null);
  if (stocks.length) {
    await requete(`update distributeur_vin v set stock = x.stock, maj_le = now() from unnest($2::text[], $3::int[]) as x(id, stock)
                    where v.distributeur_id = $1 and v.id = x.id and v.stock is distinct from x.stock`, [d.id, stocks.map((x) => x.id), stocks.map((x) => x.stock)]);
  }
  // Vin de la base de Pat choisi (seulement une cuvée du producteur relié) : sa photo suit tout de suite.
  const liens = await requete<{ id: string; cuvee_id: string | null }>('select id, cuvee_id from distributeur_vin where distributeur_id = $1 and id = any($2)', [d.id, ids]);
  const cuvees = liens.filter((v) => f.has(`cuvee_${v.id}`) && (txt(f, `cuvee_${v.id}`) ?? '') !== (v.cuvee_id ?? ''));
  for (const v of cuvees) {
    await requete(`update distributeur_vin x set cuvee_id = $3, cuvee_manuel = true,
                        -- Photo reprise d'une carte pour l'ancien vin : elle repart avec lui.
                        etiquette_url = case when x.image_source = 'carte' then null else x.etiquette_url end
                    where x.distributeur_id = $1 and x.id = $2 and ($3::text is null or exists (select 1 from cuvee c where c.id = $3 and c.producteur_id = x.producteur_id))`,
      [d.id, v.id, txt(f, `cuvee_${v.id}`)]);
  }
  if (cuvees.length) await completerDepuisLesCartes(requete, d.id).catch((e) => console.error('[lvqnep] photos', e));
  // Millésime corrigé : la clé du vin (producteur, nom, millésime, contenance) suit, sauf si elle vient d'une référence ou de
  // WineMS. Refusé si un autre vin de la liste porte déjà ce millésime : ce serait le même vin deux fois.
  const refuses: string[] = [];
  const actuels = await requete<{ id: string; libelle: string; millesime: string | null; cle: string; producteur_texte: string | null; contenance: string | null }>(
    'select id, libelle, millesime, cle, producteur_texte, contenance from distributeur_vin where distributeur_id = $1 and id = any($2)', [d.id, ids]);
  for (const v of actuels) {
    if (!f.has(`mil_${v.id}`)) continue;
    const saisi = txt(f, `mil_${v.id}`);
    if (saisi === (v.millesime && v.millesime !== 'NM' ? v.millesime : null)) continue;
    if (saisi && !/^(19|20)\d{2}$/.test(saisi)) { refuses.push(`${v.libelle} (millésime « ${saisi} » illisible)`); continue; }
    const cle = /^(ref:|frigo\|)/.test(v.cle) ? v.cle : cleVin({ producteur: v.producteur_texte, libelle: v.libelle, millesime: saisi, contenance: v.contenance });
    // Même clé, ou même vin écrit pareil (une ligne venue d'un tarif ou de WineMS a une autre forme de clé).
    const [pris] = await requete<{ id: string }>(
      `select id from distributeur_vin where distributeur_id = $1 and id <> $3 and (actif or hors_vente_restaurant)
          and (cle = $2 or (lower(libelle) = lower($4) and lower(coalesce(producteur_texte, '')) = lower(coalesce($5, ''))
                            and coalesce(contenance, '') = coalesce($6, '') and coalesce(nullif(millesime, 'NM'), '') = coalesce($7, '')))`,
      [d.id, cle, v.id, v.libelle, v.producteur_texte, v.contenance, saisi]);
    if (pris) { refuses.push(`${v.libelle} (le millésime ${saisi ?? 'vide'} existe déjà dans la liste)`); continue; }
    await requete('update distributeur_vin set millesime = $3, cle = $4, maj_le = now() where distributeur_id = $1 and id = $2', [d.id, v.id, saisi, cle]);
  }
  revalidatePath('/admin/super/lvqnep');
  revalidatePath(`/admin/super/distributeurs/${d.id}`);
  revalidatePath('/admin/tags');
  if (refuses.length) return { erreur: `Enregistré, sauf le millésime de : ${refuses.join(' ; ')}.` };
  const illisibles = lignes.length - lisibles.length;
  return illisibles ? { erreur: `Enregistré, sauf ${illisibles} vin${illisibles > 1 ? 's' : ''} au prix illisible (écrivez par exemple 12,50).` } : { ok: 'Vins enregistrés.' };
}

/** Inventaire : seuls les vins dont le nombre a été changé changent de stock ; l'inventaire est gardé, avant et après par vin. */
export async function enregistrerInventaireLvqnep(f: FormData) {
  const u = await exigerAdmin();
  const d = await lvqnep();
  if (!d) redirect('/admin/super/lvqnep?erreur=Le%20distributeur%20LVQNEP%20est%20introuvable.');
  const ids = [...f.keys()].filter((k) => k.startsWith('stock_')).map((k) => k.slice(6));
  const avant = new Map((await requete<{ id: string; stock: number }>('select id, stock from distributeur_vin where distributeur_id = $1 and id = any($2)', [d.id, ids]))
    .map((v) => [v.id, v.stock]));
  // Un vin non touché garde son stock du moment : un mouvement arrivé pendant que la page était ouverte n'est pas effacé.
  const lignes = ids.filter((id) => avant.has(id)).map((id) => {
    const saisi = entier(f, `stock_${id}`), affiche = entier(f, `avant_${id}`);
    const compte = saisi != null && (affiche == null || saisi !== affiche);
    return { id, avant: avant.get(id)!, apres: compte ? saisi! : avant.get(id)! };
  });
  const changes = lignes.filter((l) => l.apres !== l.avant);
  if (changes.length) {
    await requete(`update distributeur_vin v set stock = x.stock from unnest($2::text[], $3::int[]) as x(id, stock) where v.distributeur_id = $1 and v.id = x.id`,
      [d.id, changes.map((l) => l.id), changes.map((l) => l.apres)]);
  }
  const [inv] = await requete<{ id: string }>('insert into distributeur_inventaire (distributeur_id, par, vins, changes) values ($1, $2, $3, $4) returning id',
    [d.id, u.email, lignes.length, changes.length]);
  if (lignes.length) {
    await requete(`insert into distributeur_inventaire_ligne (inventaire_id, distributeur_vin_id, avant, apres) select $1, x.id, x.avant, x.apres
                    from unnest($2::text[], $3::int[], $4::int[]) as x(id, avant, apres)`,
      [inv.id, lignes.map((l) => l.id), lignes.map((l) => l.avant), lignes.map((l) => l.apres)]);
  }
  await requete('update distributeur set inventaire_le = now() where id = $1', [d.id]);
  revalidatePath('/admin/super/lvqnep');
  const ok = `Inventaire enregistré : ${lignes.length} vin${lignes.length > 1 ? 's' : ''} compté${lignes.length > 1 ? 's' : ''}, ${changes.length} stock${changes.length > 1 ? 's' : ''} modifié${changes.length > 1 ? 's' : ''}.`;
  redirect(`/admin/super/lvqnep?${new URLSearchParams({ ok })}`);
}

/**
 * Nouveau vin de LVQNEP : nom, producteur, millésime, contenance, couleur, prix et stock de départ. Son producteur est relié à
 * celui de la base qui porte ce nom (sinon ajouté, à valider), et le vin entre dans les Vins de la base, comme depuis la fiche.
 */
export async function ajouterVinLvqnep(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const libelle = txt(f, 'libelle')?.slice(0, 200);
  if (!libelle) return { erreur: 'Indiquez le nom du vin (appellation, cuvée).' };
  const achat = prix(f, 'achat'), resto = prix(f, 'resto'), pub = prix(f, 'public');
  if (achat === undefined || resto === undefined || pub === undefined) return { erreur: 'Prix illisible : écrivez par exemple 12,50.' };
  const millesime = txt(f, 'millesime');
  if (millesime && !/^\d{4}$/.test(millesime)) return { erreur: 'Millésime illisible : écrivez l’année en quatre chiffres, ou laissez vide.' };
  const couleur = txt(f, 'couleur');
  const v = { producteur: txt(f, 'producteur')?.slice(0, 200) ?? null, libelle, millesime, contenance: contenanceTarif(txt(f, 'contenance')) };
  const [{ ordre }] = await requete<{ ordre: number }>('select coalesce(max(ordre), 0) + 1 as ordre from distributeur_vin where distributeur_id = $1', [d.id]);
  const r = await requete(
    `insert into distributeur_vin (id, distributeur_id, cle, producteur_texte, libelle, millesime, contenance, couleur, ordre, prix_achat, prix_qv, prix_catalogue, prix_public, stock,
                                   actif, hors_vente_restaurant, vente_particuliers, frigo)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $14, not $14, $15, $16)
     -- Même vin déjà présent mais invisible dans la cave (ancienne ligne de tarif retirée, ou vin archivé) : on le reprend avec ces valeurs.
     on conflict (distributeur_id, cle) do update set producteur_texte = excluded.producteur_texte, libelle = excluded.libelle, couleur = excluded.couleur,
          prix_achat = excluded.prix_achat, prix_qv = excluded.prix_qv, prix_catalogue = excluded.prix_catalogue, prix_public = excluded.prix_public,
          stock = excluded.stock, actif = excluded.actif, hors_vente_restaurant = excluded.hors_vente_restaurant,
          vente_particuliers = excluded.vente_particuliers, frigo = excluded.frigo, archive_le = null, maj_le = now()
        where (not distributeur_vin.actif and not distributeur_vin.hors_vente_restaurant) or distributeur_vin.archive_le is not null
     returning id`,
    [randomUUID(), d.id, cleVin(v), v.producteur, v.libelle, v.millesime, v.contenance, couleur, ordre, achat, resto, pub, entier(f, 'stock') ?? 0,
      f.get('vente_restaurant') === 'on', f.get('vente_particuliers') === 'on', f.get('frigo') === 'on']);
  if (!r.length) return { erreur: 'Ce vin est déjà dans la liste (même producteur, nom, millésime et contenance).' };
  // Vin existant de ce producteur choisi dans la base : la ligne y est reliée tout de suite (producteur et vin de la base).
  const cuvee = txt(f, 'cuvee');
  if (cuvee) {
    const [c] = await requete<{ id: string; producteur_id: string; producteur: string; appellation: string | null }>(
      `select c.id, c.producteur_id, p.nom as producteur, coalesce(c.appellation_texte, t.nom) as appellation
         from cuvee c join producteur p on p.id = c.producteur_id left join terroir t on t.id = c.appellation_id
        where c.id = $1 and c.statut <> 'retire'`, [cuvee]);
    if (c) {
      await requete(`update distributeur_vin set cuvee_id = $2, cuvee_manuel = true, producteur_id = $3, producteur_manuel = true,
                       producteur_texte = $4, appellation = coalesce(appellation, $5) where id = $1`, [r[0].id, c.id, c.producteur_id, c.producteur, c.appellation]);
      await completerDepuisLesCartes(requete, d.id).catch((e) => console.error('[lvqnep] photos', (e as Error).message));
    }
  }
  if (v.producteur && !cuvee) {
    try {
      const [p] = await requete<{ id: string }>(`select id from producteur where lower(nom) = lower($1) and statut <> 'retire' order by statut = 'valide' desc limit 1`, [v.producteur]);
      if (p) await relierProducteur(requete, d.id, v.producteur, p.id); else await ajouterProducteurBase(requete, d.id, v.producteur);
      await ajouterCuveesManquantes(requete, d.id);
    } catch (e) { console.error('[lvqnep] base', (e as Error).message); }
  }
  revalidatePath('/admin/super/lvqnep');
  revalidatePath(`/admin/super/distributeurs/${d.id}`);
  revalidatePath('/admin/super/vins');
  const [ou] = await requete<{ cat: string | null; couleur: string | null }>('select cave_categorie as cat, couleur from distributeur_vin where id = $1', [r[0].id]);
  const categorie = ou?.cat ?? COULEURS_LVQNEP.find(([k]) => k === ou?.couleur)?.[1] ?? 'Autres';
  return { ok: `Vin ajouté : ${libelle}${millesime ? ` ${millesime}` : ''}, en bas de « ${categorie} ».` };
}

/** Ajouter un vin : les vins de la base de ce producteur (choisi par son nom), pour reprendre un vin existant. */
export async function vinsDuProducteurLvqnep(nom: string): Promise<{ id: string; nom: string; couleur: string | null; appellation: string | null }[]> {
  await exigerAdmin();
  const n = String(nom ?? '').trim().slice(0, 200);
  if (!n) return [];
  return requete<{ id: string; nom: string; couleur: string | null; appellation: string | null }>(
    `select c.id, c.nom, c.couleur::text as couleur, coalesce(c.appellation_texte, t.nom) as appellation
       from cuvee c join producteur p on p.id = c.producteur_id left join terroir t on t.id = c.appellation_id
      where lower(p.nom) = lower($1) and p.statut <> 'retire' and c.statut <> 'retire'
      order by c.nom limit 300`, [n]);
}

/**
 * « + » au bout d'une ligne : le même vin dans un autre millésime, à côté de l'ancien (même catégorie, même vin de la base, mêmes
 * prix et cases), sans stock. Le lien WineMS reste sur l'ancienne ligne (un vin WineMS n'est relié qu'à une seule).
 */
export async function ajouterMillesimeLvqnep(id: string, millesime: string): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const m = String(millesime ?? '').trim();
  if (!/^\d{4}$/.test(m)) return { erreur: 'Écrivez l’année en quatre chiffres.' };
  const [v] = await requete<{ producteur_texte: string | null; libelle: string; contenance: string | null }>(
    'select producteur_texte, libelle, contenance from distributeur_vin where id = $1 and distributeur_id = $2', [id, d.id]);
  if (!v) return { erreur: 'Vin introuvable.' };
  const nouveau = randomUUID();
  const r = await requete(
    `insert into distributeur_vin
     select (jsonb_populate_record(null::distributeur_vin, to_jsonb(v) || jsonb_build_object(
       'id', $2::text, 'cle', $3::text, 'millesime', $4::text, 'stock', 0, 'archive_le', null, 'reference', null, 'maj_le', now(),
       'winems_vin_id', null, 'millesimes_frigo', '{}'::int[], 'winems_vins_lies', '{}'::text[], 'epuise', false,
       -- Texte de la boutique : pas copié (il parle de l'autre millésime) ; Pat en écrit un nouveau.
       'presentation_boutique', null, 'presentation_boutique_auto', true, 'presentation_boutique_pour', null))).*
       from distributeur_vin v where v.id = $1
     on conflict (distributeur_id, cle) do nothing returning id`,
    [id, nouveau, cleVin({ producteur: v.producteur_texte, libelle: v.libelle, millesime: m, contenance: v.contenance }), m]);
  if (!r.length) return { erreur: `Le millésime ${m} de ce vin est déjà dans la liste (ou dans les vins archivés).` };
  // Prix convenus avec chaque restaurant (frigo) : repris pour le nouveau millésime.
  await requete(`insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente)
                 select $2, restaurant_id, prix, prix_vente from distributeur_vin_prix_restaurant where distributeur_vin_id = $1
                 on conflict do nothing`, [id, nouveau]);
  revalidatePath('/admin/super/lvqnep');
  revalidatePath(`/admin/super/distributeurs/${d.id}`);
  return { ok: `Millésime ${m} ajouté.` };
}

/** Vin archivé remis dans la liste. Il revient sans être proposé : cochez ensuite ses cases (restaurants, particuliers, frigo). */
export async function desarchiverVinLvqnep(id: string): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  await requete('update distributeur_vin set archive_le = null, maj_le = now() where distributeur_id = $1 and id = $2', [d.id, id]);
  revalidatePath('/admin/super/lvqnep');
  return { ok: 'Vin remis dans la liste. Cochez ses cases pour le proposer de nouveau.' };
}

/** Classement des vins de LVQNEP (catégories, sous-catégories, ordre), enregistré à chaque déplacement, comme la cave d'un restaurant. */
export async function enregistrerOrdreLvqnep(plan: { rubrique: string; categorie?: string; vins: string[][] }[]): Promise<{ ok: boolean }> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d || !Array.isArray(plan)) return { ok: false };
  const lignes = await requete<{ id: string }>(
    'select id from distributeur_vin where distributeur_id = $1 and (actif or hors_vente_restaurant) and archive_le is null order by cave_ordre nulls last, ordre, id', [d.id]);
  const connus = new Set(lignes.map((l) => l.id));
  const propre = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 80) : '');
  const ids: string[] = [], rubriques: (string | null)[] = [], categories: (string | null)[] = [];
  for (const r of plan) {
    const rub = propre(r?.rubrique), cat = propre(r?.categorie);
    for (const vin of Array.isArray(r?.vins) ? r.vins : []) for (const id of Array.isArray(vin) ? vin : []) {
      if (typeof id !== 'string' || !connus.has(id) || ids.includes(id)) continue;
      ids.push(id); rubriques.push(rub || null); categories.push(cat || null);
    }
  }
  // Un vin absent du plan (liste filtrée) garde sa catégorie et passe après les autres.
  const reste = lignes.filter((l) => !ids.includes(l.id)).map((l) => l.id);
  await requete(
    `update distributeur_vin v set cave_ordre = n.ordre,
            cave_rubrique = case when n.garder then v.cave_rubrique else n.rubrique end,
            cave_categorie = case when n.garder then v.cave_categorie else n.categorie end
       from unnest($2::text[], $3::text[], $4::text[], $5::boolean[]) with ordinality as n(id, rubrique, categorie, garder, ordre)
      where v.id = n.id and v.distributeur_id = $1`,
    [d.id, [...ids, ...reste], [...rubriques, ...reste.map(() => null)], [...categories, ...reste.map(() => null)], [...ids.map(() => false), ...reste.map(() => true)]]);
  revalidatePath('/admin/super/lvqnep');
  revalidatePath('/admin/super/lvqnep/inventaire');
  return { ok: true };
}

/** « Archiver la sélection » : les vins cochés quittent la liste (plus proposés nulle part), gardés avec stock, prix et historique. */
export async function archiverVinsLvqnep(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const choisis = [...f.keys()].filter((k) => k.startsWith('sel_')).map((k) => k.slice(4));
  if (!choisis.length) return { erreur: 'Cochez d’abord les vins à archiver, dans la première colonne.' };
  const r = await requete(
    `update distributeur_vin set archive_le = now(), actif = false, hors_vente_restaurant = true, vente_particuliers = false, frigo = false, maj_le = now()
      where distributeur_id = $1 and id = any($2) and archive_le is null returning id`, [d.id, choisis]);
  revalidatePath('/admin/super/lvqnep');
  revalidatePath(`/admin/super/distributeurs/${d.id}`);
  revalidatePath('/admin/tags');
  return { ok: `${r.length} vin${r.length > 1 ? 's' : ''} archivé${r.length > 1 ? 's' : ''}.` };
}

/** Fiche d'un vin de la base : une ligne de la cave LVQNEP reliée au mauvais vin passe sur un autre vin du même producteur.
 *  Stock, prix et millésime restent ; le nom et la photo suivent le nouveau vin. On arrive ensuite sur la fiche de ce vin. */
export async function changerVinLvqnep(ligneId: string, retour: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const cuvee = txt(f, 'cuvee');
  if (!cuvee) return { erreur: 'Choisissez un vin dans la liste.' };
  const r = await requete(
    `update distributeur_vin x set cuvee_id = c.id, cuvee_manuel = true, producteur_id = c.producteur_id,
            etiquette_url = case when x.image_source = 'carte' then null else x.etiquette_url end, maj_le = now()
       from cuvee c, distributeur_vin avant
      where x.distributeur_id = $1 and x.id = $2 and avant.id = x.id and c.id = $3 and c.statut <> 'retire'
        and c.producteur_id = (select producteur_id from cuvee where id = avant.cuvee_id)
     returning x.id`, [d.id, ligneId, cuvee]);
  if (!r.length) return { erreur: 'Ce vin n’a pas pu être choisi : il doit être du même producteur.' };
  await completerDepuisLesCartes(requete, d.id).catch((e) => console.error('[lvqnep] photos', e));
  revalidatePath('/admin/super/lvqnep');
  revalidatePath('/admin/super/vins', 'layout');
  revalidatePath('/club');
  const suite = retour.startsWith('/admin/super/') ? retour : '/admin/super/lvqnep';
  redirect(`/admin/super/vins/${encodeURIComponent(cuvee)}?${new URLSearchParams({ retour: suite, ok: 'Vin changé : la ligne de la cave est maintenant reliée à ce vin.' })}`);
}
