// LVQNEP : calculs sur les prix (fonctions pures). Achat et prix restaurant sont HTVA ; le prix public est TVAC.
export const TVA_VIN = 21;

/** Marge en % du prix de vente HTVA : (vente − achat) ÷ vente. Null si l'un des deux manque ou si la vente est nulle. */
export function marge(achat: number | null, venteHtva: number | null): number | null {
  if (achat == null || venteHtva == null || venteHtva <= 0) return null;
  return Math.round(((venteHtva - achat) / venteHtva) * 1000) / 10;
}

/** Prix HTVA d'un prix public TVAC. */
export const htva = (tvac: number | null, taux = TVA_VIN) => (tvac == null ? null : Math.round((tvac / (1 + taux / 100)) * 100) / 100);

/** Valeur du stock à un prix donné (achat, restaurant, public) : les vins sans ce prix ne comptent pas ; `sans` dit combien de vins en stock n'en ont pas. */
export function valeurAu<V extends { stock: number }>(vins: V[], prix: (v: V) => number | null): { total: number; sans: number } {
  let total = 0, sans = 0;
  for (const v of vins) { const p = prix(v); if (p != null) total += v.stock * p; else if (v.stock > 0) sans++; }
  return { total: Math.round(total * 100) / 100, sans };
}
/** Valeur du stock au prix d'achat (les vins sans prix d'achat ne comptent pas). */
export const valeurStock = (vins: { stock: number; prix_achat: number | null }[]) => valeurAu(vins, (v) => v.prix_achat).total;

export const COULEURS_LVQNEP: [string, string][] = [['bulles', 'Bulles'], ['blanc', 'Blancs'], ['rose', 'Rosés'], ['orange', 'Orange'], ['rouge', 'Rouges'], ['doux', 'Doux'], ['sans_alcool', 'Sans alcool']];

/**
 * Classement des vins, comme la cave d'un restaurant : des catégories (au départ, les couleurs ; renommables, déplaçables),
 * chacune avec ses vins sans sous-catégorie puis ses sous-catégories. Les vins arrivent dans l'ordre choisi (cave_ordre).
 * Un vin jamais classé va dans la catégorie de sa couleur, après les vins classés (« Autres » si sa couleur n'est pas connue).
 */
export function classer<V extends { couleur: string | null; cave_categorie: string | null; cave_rubrique: string | null }>(vins: V[]) {
  const idx = (v: V) => { const k = COULEURS_LVQNEP.findIndex(([c]) => c === v.couleur); return k < 0 ? COULEURS_LVQNEP.length : k; };
  const tries = vins.map((v, k) => ({ v, k })).sort((a, b) => (Number(a.v.cave_categorie == null) - Number(b.v.cave_categorie == null))
    || (a.v.cave_categorie == null ? idx(a.v) - idx(b.v) : 0) || a.k - b.k).map((x) => x.v);
  const categories: { nom: string; rubriques: { nom: string; vins: V[] }[] }[] = [];
  for (const v of tries) {
    const nomCat = v.cave_categorie ?? COULEURS_LVQNEP.find(([k]) => k === v.couleur)?.[1] ?? 'Autres';
    const nomRub = v.cave_rubrique ?? '';
    let c = categories.find((x) => x.nom === nomCat); if (!c) categories.push(c = { nom: nomCat, rubriques: [{ nom: '', vins: [] }] });
    let r = c.rubriques.find((x) => x.nom === nomRub); if (!r) c.rubriques.push(r = { nom: nomRub, vins: [] });
    r.vins.push(v);
  }
  return categories;
}
