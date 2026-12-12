// Boutique des particuliers : calculs sur une demande de commande (fonctions pures).
export interface VinBoutique { id: string; libelle: string; millesime: string | null; producteur: string | null; prix: number; stock: number }
export interface LigneDemande { id: string; libelle: string; quantite: number; prix: number }

/**
 * Lignes d'une demande à partir des quantités saisies : seulement des vins du catalogue, en nombre entier positif, sans
 * dépasser le stock. `refus` liste les vins demandés en plus grand nombre que le stock (la demande n'est alors pas envoyée).
 */
export function lignesDemande(catalogue: VinBoutique[], quantites: Record<string, number>): { lignes: LigneDemande[]; refus: string[]; total: number } {
  const lignes: LigneDemande[] = [], refus: string[] = [];
  for (const v of catalogue) {
    const q = Math.floor(Number(quantites[v.id] ?? 0));
    if (!Number.isFinite(q) || q <= 0) continue;
    if (q > v.stock) { refus.push(`${v.libelle}${v.millesime ? ` ${v.millesime}` : ''} (${v.stock} disponible${v.stock > 1 ? 's' : ''})`); continue; }
    lignes.push({ id: v.id, libelle: [v.libelle, v.millesime, v.producteur ? `— ${v.producteur}` : null].filter(Boolean).join(' '), quantite: q, prix: v.prix });
  }
  return { lignes, refus, total: Math.round(lignes.reduce((s, l) => s + l.quantite * l.prix, 0) * 100) / 100 };
}
