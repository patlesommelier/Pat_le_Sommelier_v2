// Bon de commande de vin (PDF) : le restaurant, son fournisseur, les vins et les bouteilles commandées.
// Fonction pure (sans base de données) : utilisée pour le téléchargement et pour la pièce jointe de l'e-mail.
import { couper, DocumentPdf } from './pdf-simple';

export interface Coordonnees { nom: string; adresse?: string | null; facturation?: string | null; tva?: string | null; contact?: string | null; telephone?: string | null; email?: string | null }
export interface LigneBon { libelle: string; detail?: string | null; quantite: number; prix_achat?: number | null }
export interface BonCommande { numero: number; date: Date; restaurant: Coordonnees; fournisseur: Coordonnees; lignes: LigneBon[]; referenceInterne?: string | null;
  /** Bon d'un particulier (boutique LVQNEP) : prix TVA comprise, marque et pied de page de LVQNEP, sans paiement en ligne. */
  particulier?: boolean }

// Charte Quid Vinum : bordeaux, rouge du logo pour la marque, gris neutres.
const BORDEAUX = '#610420', ROUGE_QV = '#F7371C', DISCRET = '#595959', LIGNE = '#E5E5E5';

/** Montant en euros, à la belge : 1 234,50 €. */
export const euros = (n: number) => `${n.toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

export const referenceCommande = (b: { numero: number; date: Date }) => `${b.date.getFullYear()}-${String(b.numero).padStart(3, '0')}`;

export function genererBonCommande(b: BonCommande): Uint8Array {
  const d = new DocumentPdf();
  const marge = 50, droite = d.largeurPage - marge, largeurUtile = droite - marge;
  let y = 64;

  // En-tête : restaurant à gauche, référence et date à droite.
  d.texte(marge, y, b.restaurant.nom, { corps: 18, gras: true, couleur: BORDEAUX });
  d.texte(droite, y - 22, b.particulier ? 'LVQNEP' : 'QUID VINUM', { corps: 9, gras: true, couleur: ROUGE_QV, aligne: 'droite' });
  d.texte(droite, y - 4, 'BON DE COMMANDE', { corps: 9, gras: true, couleur: DISCRET, aligne: 'droite' });
  d.texte(droite, y + 12, `N° ${referenceCommande(b)}`, { corps: 12, gras: true, aligne: 'droite' });
  d.texte(droite, y + 27, b.date.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }), { corps: 10, couleur: DISCRET, aligne: 'droite' });
  // Numéro de commande interne du restaurant (saisi dans le panier).
  if (b.referenceInterne) { d.texte(droite, y + 41, `Réf. interne : ${b.referenceInterne}`, { corps: 10, gras: true, aligne: 'droite' }); y += 14; }
  y += 46;
  d.trait(marge, y, droite, y, BORDEAUX, 1.2);
  y += 26;

  // Deux blocs : commandé par / fournisseur.
  const bloc = (x: number, titre: string, c: Coordonnees) => {
    let yy = y;
    d.texte(x, yy, titre, { corps: 8, gras: true, couleur: DISCRET }); yy += 15;
    d.texte(x, yy, c.nom, { corps: 11, gras: true }); yy += 14;
    const morceauxAdresse = (a: string) => a.split(/\n|,\s*(?=\d{4})/).map((l) => l.trim()).filter(Boolean);
    // Adresse de facturation différente : les deux adresses, nommées.
    const lignes = [
      ...(c.adresse ? morceauxAdresse(c.adresse).map((l, i) => (c.facturation && i === 0 ? `Livraison : ${l}` : l)) : []),
      ...(c.facturation ? morceauxAdresse(c.facturation).map((l, i) => (i === 0 ? `Facturation : ${l}` : l)) : []),
      c.tva ? `TVA : ${c.tva}` : '', c.contact ? `Contact : ${c.contact}` : '', c.telephone ? `Tél. : ${c.telephone}` : '', c.email ?? '',
    ].filter(Boolean);
    for (const l of lignes) for (const morceau of couper(l, largeurUtile / 2 - 20, 9.5)) { d.texte(x, yy, morceau, { corps: 9.5 }); yy += 13; }
    return yy;
  };
  y = Math.max(bloc(marge, 'COMMANDÉ PAR', b.restaurant), bloc(marge + largeurUtile / 2 + 10, b.particulier ? 'VENDEUR' : 'FOURNISSEUR', b.fournisseur)) + 22;

  // Tableau des vins ; avec les prix d'achat HTVA quand il y en a (prix unitaire et total de la ligne).
  const avecPrix = b.lignes.some((l) => l.prix_achat != null);
  const colTotal = droite - 8, colPrix = droite - 95, colQuantite = avecPrix ? droite - 185 : droite - 8;
  const largeurNom = colQuantite - 70 - marge;
  const entete = () => {
    d.rectangle(marge, y - 12, largeurUtile, 20, '#EFEAE9');
    d.texte(marge + 8, y + 1, 'VIN', { corps: 8, gras: true, couleur: DISCRET });
    d.texte(colQuantite, y + 1, 'BOUTEILLES', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    if (avecPrix) {
      d.texte(colPrix, y + 1, b.particulier ? 'PRIX TVAC' : 'PRIX HTVA', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
      d.texte(colTotal, y + 1, b.particulier ? 'TOTAL TVAC' : 'TOTAL HTVA', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    }
    y += 22;
  };
  entete();
  let total = 0, montant = 0;
  for (const l of b.lignes) {
    const titre = couper(l.libelle, largeurNom, 10.5, true);
    const detail = l.detail ? couper(l.detail, largeurNom, 9) : [];
    const hauteur = titre.length * 13 + detail.length * 12 + 10;
    if (y + hauteur > d.hauteurPage - 90) { d.nouvellePage(); y = 64; entete(); }
    titre.forEach((t, i) => d.texte(marge + 8, y + i * 13, t, { corps: 10.5, gras: true }));
    detail.forEach((t, i) => d.texte(marge + 8, y + titre.length * 13 + i * 12, t, { corps: 9, couleur: DISCRET }));
    d.texte(colQuantite, y, String(l.quantite), { corps: 11, gras: true, aligne: 'droite' });
    if (avecPrix && l.prix_achat != null) {
      d.texte(colPrix, y, euros(l.prix_achat), { corps: 10, aligne: 'droite' });
      d.texte(colTotal, y, euros(l.prix_achat * l.quantite), { corps: 10, gras: true, aligne: 'droite' });
      montant += l.prix_achat * l.quantite;
    }
    y += hauteur;
    d.trait(marge, y - 6, droite, y - 6, LIGNE);
    total += l.quantite;
    y += 6;
  }
  d.texte(avecPrix ? colQuantite : colTotal, y + 6, `${total} bouteille${total > 1 ? 's' : ''}`, { corps: 11, gras: true, couleur: BORDEAUX, aligne: 'droite' });
  if (avecPrix) d.texte(colTotal, y + 6, `${b.particulier ? 'Total TVAC' : 'Total HTVA'} : ${euros(montant)}`, { corps: 11, gras: true, couleur: BORDEAUX, aligne: 'droite' });
  y += 40;

  // Pied : demande de confirmation.
  if (y > d.hauteurPage - 110) { d.nouvellePage(); y = 64; }
  const confirmation = b.particulier
    ? 'Cette commande n’est pas encore payée. LVQNEP la valide, puis vous écrit pour confirmer la disponibilité, la remise des bouteilles et le paiement.'
    : `Merci de confirmer la commande et la date de livraison${b.restaurant.email ? ` à ${b.restaurant.email}` : ''}${b.restaurant.telephone ? ` ou au ${b.restaurant.telephone}` : ''}.`;
  for (const l of couper(confirmation, largeurUtile, 10)) { d.texte(marge, y, l, { corps: 10 }); y += 14; }
  d.texte(marge, d.hauteurPage - 40, b.particulier ? 'Bon de commande — LVQNEP, Les Vins Qui N’Existent Pas' : 'Bon de commande — Quid Vinum', { corps: 8, couleur: DISCRET });
  return d.octets();
}

/** Bon de réception (PDF) : les bouteilles reçues lors d'une livraison d'une commande (réception partielle ou complète). */
export interface BonReception {
  numero: number; complete: boolean; date: Date; reste: number;
  lignes: { libelle: string; detail?: string | null; quantite: number; commandee: number }[];
}

export function genererBonReception(b: BonCommande, r: BonReception): Uint8Array {
  const d = new DocumentPdf();
  const marge = 50, droite = d.largeurPage - marge, largeurUtile = droite - marge;
  let y = 64;
  d.texte(marge, y, b.restaurant.nom, { corps: 18, gras: true, couleur: BORDEAUX });
  d.texte(droite, y - 22, 'QUID VINUM', { corps: 9, gras: true, couleur: ROUGE_QV, aligne: 'droite' });
  d.texte(droite, y - 4, r.complete ? 'BON DE RÉCEPTION — COMPLÈTE' : 'BON DE RÉCEPTION — PARTIELLE', { corps: 9, gras: true, couleur: DISCRET, aligne: 'droite' });
  d.texte(droite, y + 12, `N° ${referenceCommande(b)}-R${r.numero}`, { corps: 12, gras: true, aligne: 'droite' });
  d.texte(droite, y + 27, r.date.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }), { corps: 10, couleur: DISCRET, aligne: 'droite' });
  y += 46;
  d.trait(marge, y, droite, y, BORDEAUX, 1.2);
  y += 26;
  d.texte(marge, y, 'REÇU PAR', { corps: 8, gras: true, couleur: DISCRET });
  d.texte(marge + largeurUtile / 2 + 10, y, 'FOURNISSEUR', { corps: 8, gras: true, couleur: DISCRET });
  y += 15;
  d.texte(marge, y, b.restaurant.nom, { corps: 11, gras: true });
  d.texte(marge + largeurUtile / 2 + 10, y, b.fournisseur.nom, { corps: 11, gras: true });
  y += 16;
  d.texte(marge, y, `Commande n° ${referenceCommande(b)} du ${b.date.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' })}`, { corps: 9.5, couleur: DISCRET });
  y += 30;

  const colRecues = droite - 8, colCommandees = droite - 110;
  const largeurNom = colCommandees - 80 - marge;
  const entete = () => {
    d.rectangle(marge, y - 12, largeurUtile, 20, '#EFEAE9');
    d.texte(marge + 8, y + 1, 'VIN', { corps: 8, gras: true, couleur: DISCRET });
    d.texte(colCommandees, y + 1, 'COMMANDÉES', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    d.texte(colRecues, y + 1, 'REÇUES', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    y += 22;
  };
  entete();
  let total = 0;
  for (const l of r.lignes) {
    const titre = couper(l.libelle, largeurNom, 10.5, true);
    const detail = l.detail ? couper(l.detail, largeurNom, 9) : [];
    const hauteur = titre.length * 13 + detail.length * 12 + 10;
    if (y + hauteur > d.hauteurPage - 90) { d.nouvellePage(); y = 64; entete(); }
    titre.forEach((t, i) => d.texte(marge + 8, y + i * 13, t, { corps: 10.5, gras: true }));
    detail.forEach((t, i) => d.texte(marge + 8, y + titre.length * 13 + i * 12, t, { corps: 9, couleur: DISCRET }));
    d.texte(colCommandees, y, String(l.commandee), { corps: 10, aligne: 'droite' });
    d.texte(colRecues, y, String(l.quantite), { corps: 11, gras: true, aligne: 'droite' });
    y += hauteur;
    d.trait(marge, y - 6, droite, y - 6, LIGNE);
    total += l.quantite;
    y += 6;
  }
  d.texte(colRecues, y + 6, `${total} bouteille${total > 1 ? 's' : ''} reçue${total > 1 ? 's' : ''}`, { corps: 11, gras: true, couleur: BORDEAUX, aligne: 'droite' });
  y += 40;
  if (y > d.hauteurPage - 110) { d.nouvellePage(); y = 64; }
  const etat = r.complete ? 'Réception complète : toutes les bouteilles de la commande sont arrivées.'
    : `Réception partielle : il reste ${r.reste} bouteille${r.reste > 1 ? 's' : ''} à recevoir.`;
  for (const l of couper(etat, largeurUtile, 10.5)) { d.texte(marge, y, l, { corps: 10.5, gras: true }); y += 15; }
  d.texte(marge, d.hauteurPage - 40, 'Bon de réception — Quid Vinum', { corps: 8, couleur: DISCRET });
  return d.octets();
}
