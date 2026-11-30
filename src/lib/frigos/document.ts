// Données d'un document PDF des frigos (bon de livraison, bon d'achat, facture) : le restaurant, Quid Vinum (pour LVQNEP)
// et les vins, une ligne par vin avec son nombre de bouteilles.
import { requete } from '../db';
import { getCoordonnees } from '../admin/stocks';
import { getCoordonneesQv } from '../distributeurs/donnees';
import { lignesDocument, libelleMois, referenceBon, TAUX_TVA } from './mouvements';
import type { DocumentFrigo } from './pdf';

export async function documentFrigo(resto: string, type: 'bon' | 'facture', id: string): Promise<DocumentFrigo | null> {
  const [r, qv] = await Promise.all([getCoordonnees(resto), getCoordonneesQv()]);
  if (!r) return null;
  const client = { nom: r.commande_societe || r.nom, adresse: r.commande_adresse_facturation || r.commande_adresse, tva: r.commande_tva, contact: r.commande_contact, telephone: r.commande_telephone, email: r.commande_email };
  const emetteur = { nom: qv.nom, adresse: qv.adresse, tva: qv.tva, contact: 'Frigo connecté, en consignation pour LVQNEP', telephone: qv.telephone, email: qv.email };
  if (type === 'bon') {
    const [b] = await requete<{ type: 'livraison' | 'achat'; numero: number; cree_le: string }>(
      'select type, numero, cree_le::text from frigo_bon where id = $1 and restaurant_id = $2', [id, resto]);
    if (!b) return null;
    const lignes = await lignesDocument(resto, b.type, id);
    return { type: b.type, numero: referenceBon(b), date: new Date(b.cree_le), emetteur, client,
      lignes: lignes.map((l) => ({ libelle: `${l.libelle}${l.millesime && !l.libelle.includes(l.millesime) ? ` ${l.millesime}` : ''}`, detail: l.frigos, quantite: l.quantite, prix: l.prix })) };
  }
  const [f] = await requete<{ numero: string; mois: string; taux_tva: number; cree_le: string }>(
    'select numero, mois::text, taux_tva::float8 as taux_tva, cree_le::text from frigo_facture where id = $1 and restaurant_id = $2', [id, resto]);
  if (!f) return null;
  const lignes = await lignesDocument(resto, 'facture', id);
  return { type: 'facture', numero: f.numero, date: new Date(f.cree_le), emetteur, client, tauxTva: f.taux_tva ?? TAUX_TVA, periode: libelleMois(f.mois),
    lignes: lignes.map((l) => ({ libelle: `${l.libelle}${l.millesime && !l.libelle.includes(l.millesime) ? ` ${l.millesime}` : ''}`, quantite: l.quantite, prix: l.prix })) };
}
