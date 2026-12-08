// Frigos dont Quid Vinum est la source (bascule faite) : leurs bouteilles ne viennent plus de WineMS mais du relevé
// Centiloc (tag présent sur la plaque du frigo) et de l'association tag–vin faite dans Quid Vinum. Le reste est inchangé :
// une bouteille absente depuis 15 minutes est vendue, les bons et la facture suivent (mouvements.ts).
// Sans « server-only » : la base est passée en paramètre, testé seul.
import type { Base } from '../centiloc/releve';

/** Un relevé plus vieux que cela ne décide de rien : sans lecture fraîche de Centiloc, aucune bouteille n'est retirée. */
export const RELEVE_FRAIS_MIN = 5;
const STATUT: Record<string, number> = { CONNECTED: 0, DISCONNECTED: 1, ON_ERROR: 2 };

/**
 * Met à jour les bouteilles des frigos passés à Quid Vinum, d'après le dernier relevé. Renvoie les restaurants touchés
 * (pour enchaîner sur la cave et les ventes). Une bouteille n'est notée absente que si la plaque est connectée et le frigo
 * en service ; un tag présent sans vin associé n'est pas une bouteille (il apparaît dans le journal des écarts).
 */
export async function majFrigosQuidVinum(q: Base): Promise<string[]> {
  const [frais] = await q<{ ok: boolean }>(`select reussi_le > now() - make_interval(mins => $1) as ok from centiloc_releve where id = 1`, [RELEVE_FRAIS_MIN]);
  if (!frais?.ok) return [];
  const frigos = await q<{ id: string; restaurant_id: string; cycle: number | null; statut: number | null; sn: string; etat: string | null }>(
    `select f.id, f.restaurant_id, f.cycle, f.statut, p.sn, p.etat from frigo f join centiloc_plaque p on p.frigo_id = f.id where f.source = 'quidvinum'`);
  const restaurants = new Set<string>();
  for (const f of frigos) {
    const statut = f.etat ? STATUT[f.etat] ?? null : null;
    await q(`update frigo set statut = $2, statut_depuis = case when statut is distinct from $2 then now() else statut_depuis end, synchro_le = now() where id = $1`, [f.id, statut]);
    const presents = await q<{ uid: string }>(
      `select uid from centiloc_tag where plaque_sn = $1 and etat = 'IN' and distributeur_vin_id is not null`, [f.sn]);
    if (statut === 0 && f.cycle === 0) {
      await q('update frigo_bouteille set absente_depuis = coalesce(absente_depuis, now()) where frigo_id = $1 and not (id = any($2))', [f.id, presents.map((t) => t.uid)]);
    }
    await q(
      `insert into frigo_bouteille (id, frigo_id, restaurant_id, entree_le, millesime, winems_vin_id, nom, producteur, appellation, couleur, prix_achat, prix_conseille, image_url, distributeur_vin_id)
       -- Le millésime est celui donné à la bouteille au scan (vide : sans millésime), jamais celui de la ligne du catalogue.
       select t.uid, $1, $2, coalesce(t.dernier_mouvement, now()), t.millesime,
              dv.winems_vin_id, dv.libelle, coalesce(p.nom, dv.producteur_texte), dv.appellation, dv.couleur, px.prix, px.prix_vente, dv.etiquette_url, dv.id
         from centiloc_tag t join distributeur_vin dv on dv.id = t.distributeur_vin_id left join producteur p on p.id = dv.producteur_id
         left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = dv.id and px.restaurant_id = $2
        where t.plaque_sn = $3 and t.etat = 'IN'
       on conflict (id) do update set frigo_id = excluded.frigo_id, restaurant_id = excluded.restaurant_id, millesime = excluded.millesime,
         winems_vin_id = excluded.winems_vin_id, nom = excluded.nom, producteur = excluded.producteur, appellation = excluded.appellation, couleur = excluded.couleur,
         prix_achat = coalesce(excluded.prix_achat, frigo_bouteille.prix_achat), prix_conseille = coalesce(excluded.prix_conseille, frigo_bouteille.prix_conseille),
         image_url = coalesce(excluded.image_url, frigo_bouteille.image_url), distributeur_vin_id = excluded.distributeur_vin_id, absente_depuis = null`,
      [f.id, f.restaurant_id, f.sn]);
    restaurants.add(f.restaurant_id);
  }
  return [...restaurants];
}

/**
 * Ce qui empêcherait de passer ce frigo à Quid Vinum sans risque : chaque bouteille présente aujourd'hui (selon WineMS) doit
 * être vue présente par Centiloc sur la plaque du frigo, avec un vin associé. Sinon elle serait notée sortie, puis vendue.
 */
export async function obstaclesBascule(q: Base, frigoId: string): Promise<string[]> {
  const obstacles: string[] = [];
  const [plaque] = await q<{ sn: string; etat: string | null }>(`select sn, etat from centiloc_plaque where frigo_id = $1`, [frigoId]);
  if (!plaque) return ['Aucune plaque Centiloc n’est reliée à ce frigo.'];
  const [frais] = await q<{ ok: boolean }>(`select reussi_le > now() - make_interval(mins => $1) as ok from centiloc_releve where id = 1`, [RELEVE_FRAIS_MIN]);
  if (!frais?.ok) obstacles.push('Le dernier relevé Centiloc a plus de 5 minutes.');
  const [n] = await q<{ sans: number; total: number }>(
    `select count(*) filter (where t.uid is null or t.etat <> 'IN' or t.plaque_sn is distinct from $2 or t.distributeur_vin_id is null)::int as sans, count(*)::int as total
       from frigo_bouteille fb left join centiloc_tag t on t.uid = fb.id where fb.frigo_id = $1 and fb.absente_depuis is null`, [frigoId, plaque.sn]);
  if (n.sans) obstacles.push(`${n.sans} bouteille(s) sur ${n.total} ne sont pas vues présentes par Centiloc avec un vin associé : elles seraient comptées comme vendues.`);
  return obstacles;
}
