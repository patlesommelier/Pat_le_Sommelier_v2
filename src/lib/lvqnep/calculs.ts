// LVQNEP : calculs sur les prix (fonctions pures). Achat et prix restaurant sont HTVA ; le prix public est TVAC.
export const TVA_VIN = 21;

/** Marge en % du prix de vente HTVA : (vente − achat) ÷ vente. Null si l'un des deux manque ou si la vente est nulle. */
export function marge(achat: number | null, venteHtva: number | null): number | null {
  if (achat == null || venteHtva == null || venteHtva <= 0) return null;
  return Math.round(((venteHtva - achat) / venteHtva) * 1000) / 10;
}

/** Prix HTVA d'un prix public TVAC. */
export const htva = (tvac: number | null, taux = TVA_VIN) => (tvac == null ? null : Math.round((tvac / (1 + taux / 100)) * 100) / 100);

/** Valeur du stock au prix d'achat (les vins sans prix d'achat ne comptent pas). */
export const valeurStock = (vins: { stock: number; prix_achat: number | null }[]) =>
  Math.round(vins.reduce((s, v) => s + (v.prix_achat != null ? v.stock * v.prix_achat : 0), 0) * 100) / 100;
