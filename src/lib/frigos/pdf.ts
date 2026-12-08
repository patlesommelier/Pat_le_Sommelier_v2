// Documents PDF des frigos connectés : bon de livraison (bouteilles entrées), bon d'achat (bouteilles vendues) et
// facture mensuelle. Émis par Quid Vinum (pour LVQNEP) au restaurant. Fonction pure, sans base de données.
import { couper, DocumentPdf } from '../pdf-simple';
import { euros, type Coordonnees } from '../bon-commande';

export interface LigneDocument { libelle: string; detail?: string | null; quantite: number; prix?: number | null }
export interface DocumentFrigo {
  type: 'livraison' | 'achat' | 'facture';
  numero: string; date: Date;
  emetteur: Coordonnees; client: Coordonnees;
  lignes: LigneDocument[];
  /** Facture : taux de TVA (%) ; la facture montre HTVA, TVA et TVAC. */
  tauxTva?: number;
  /** Facture : période facturée (« novembre 2026 »). */
  periode?: string;
}

const BORDEAUX = '#610420', ROUGE_QV = '#F7371C', DISCRET = '#595959', LIGNE = '#E5E5E5';
const TITRES = { livraison: 'BON DE CONSIGNATION', achat: 'BON D’ACHAT', facture: 'FACTURE' } as const;
const PIEDS = {
  livraison: 'Bouteilles entrées dans votre frigo connecté, en consignation : elles ne sont facturées qu’une fois vendues.',
  achat: 'Bouteilles sorties de votre frigo connecté (vendues) : elles figureront sur la facture du mois.',
  facture: 'Bouteilles vendues pendant la période, d’après les sorties de votre frigo connecté.',
} as const;

/**
 * Conditions rappelées au bas de chaque bon de consignation : la responsabilité du restaurateur et les clauses du contrat de
 * fourniture de vin en consignation (LVQNEP) qui portent sur la mise à disposition — articles 2, 3, 4, 5 et 6.
 */
export const CONDITIONS_CONSIGNATION: [string, string][] = [
  ['Propriété', 'Le frigo à vin et les bouteilles non vendues qu’il contient restent la propriété exclusive de LVQNEP.'],
  ['Bouteille vendue', 'Une bouteille sortie du frigo pendant plus de 30 minutes est considérée comme vendue et facturée au restaurateur, sauf bouteille bouchonnée ou défectueuse. Aucun loyer ni charge mensuelle n’est dû pour le frigo.'],
  ['Facturation', 'Les bouteilles vendues sont facturées en fin de mois, sur la base d’un décompte. Les factures sont payables dans les quinze (15) jours suivant leur réception.'],
  ['Responsabilité du restaurateur', 'Si le frigo disparaît ou ne fonctionne plus pour des raisons indépendantes de LVQNEP, le restaurateur paie à LVQNEP une indemnité forfaitaire de 1.500 €. Toute bouteille perdue est également payée.'],
  ['Bouteille bouchonnée ou défectueuse', 'Elle n’est pas facturée. La bouteille et son bouchon sont restitués à LVQNEP, qui remplace la bouteille le cas échéant.'],
  ['Défaut de paiement', 'En cas de facture impayée dans le délai, LVQNEP peut retirer le frigo et les bouteilles, sans préavis ni indemnité.'],
];

export function genererDocumentFrigo(doc: DocumentFrigo): Uint8Array {
  const d = new DocumentPdf();
  const marge = 50, droite = d.largeurPage - marge, largeurUtile = droite - marge;
  let y = 64;
  d.texte(marge, y, doc.emetteur.nom, { corps: 18, gras: true, couleur: BORDEAUX });
  d.texte(droite, y - 22, 'QUID VINUM', { corps: 9, gras: true, couleur: ROUGE_QV, aligne: 'droite' });
  d.texte(droite, y - 4, TITRES[doc.type], { corps: 9, gras: true, couleur: DISCRET, aligne: 'droite' });
  d.texte(droite, y + 12, `N° ${doc.numero}`, { corps: 12, gras: true, aligne: 'droite' });
  d.texte(droite, y + 27, doc.date.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }), { corps: 10, couleur: DISCRET, aligne: 'droite' });
  if (doc.periode) { d.texte(droite, y + 41, `Période : ${doc.periode}`, { corps: 10, gras: true, aligne: 'droite' }); y += 14; }
  y += 46;
  d.trait(marge, y, droite, y, BORDEAUX, 1.2);
  y += 26;

  const bloc = (x: number, titre: string, c: Coordonnees) => {
    let yy = y;
    d.texte(x, yy, titre, { corps: 8, gras: true, couleur: DISCRET }); yy += 15;
    d.texte(x, yy, c.nom, { corps: 11, gras: true }); yy += 14;
    const lignes = [...(c.adresse ? c.adresse.split(/\n|,\s*(?=\d{4})/).map((l) => l.trim()).filter(Boolean) : []),
      c.tva ? `TVA : ${c.tva}` : '', c.contact ?? '', c.telephone ? `Tél. : ${c.telephone}` : '', c.email ?? ''].filter(Boolean);
    for (const l of lignes) for (const m of couper(l, largeurUtile / 2 - 20, 9.5)) { d.texte(x, yy, m, { corps: 9.5 }); yy += 13; }
    return yy;
  };
  y = Math.max(bloc(marge, 'DE', doc.emetteur), bloc(marge + largeurUtile / 2 + 10, doc.type === 'facture' ? 'FACTURÉ À' : 'POUR', doc.client)) + 22;

  const avecPrix = doc.lignes.some((l) => l.prix != null);
  // Bon de consignation : les bouteilles ne sont pas vendues, on indique leur valeur et non un prix.
  const consigne = doc.type === 'livraison';
  const colTotal = droite - 8, colPrix = droite - 95, colQuantite = avecPrix ? droite - 185 : droite - 8;
  const largeurNom = colQuantite - 70 - marge;
  const entete = () => {
    d.rectangle(marge, y - 12, largeurUtile, 20, '#EFEAE9');
    d.texte(marge + 8, y + 1, 'VIN', { corps: 8, gras: true, couleur: DISCRET });
    d.texte(colQuantite, y + 1, 'BOUTEILLES', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    if (avecPrix) {
      d.texte(colPrix, y + 1, consigne ? 'VALEUR HTVA' : 'PRIX HTVA', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
      d.texte(colTotal, y + 1, consigne ? 'VALEUR TOTALE' : 'TOTAL HTVA', { corps: 8, gras: true, couleur: DISCRET, aligne: 'droite' });
    }
    y += 22;
  };
  entete();
  let bouteilles = 0, ht = 0;
  for (const l of doc.lignes) {
    const titre = couper(l.libelle, largeurNom, 10.5, true);
    const detail = l.detail ? couper(l.detail, largeurNom, 9) : [];
    const hauteur = titre.length * 13 + detail.length * 12 + 10;
    if (y + hauteur > d.hauteurPage - 120) { d.nouvellePage(); y = 64; entete(); }
    titre.forEach((t, i) => d.texte(marge + 8, y + i * 13, t, { corps: 10.5, gras: true }));
    detail.forEach((t, i) => d.texte(marge + 8, y + titre.length * 13 + i * 12, t, { corps: 9, couleur: DISCRET }));
    d.texte(colQuantite, y, String(l.quantite), { corps: 11, gras: true, aligne: 'droite' });
    if (avecPrix && l.prix != null) {
      d.texte(colPrix, y, euros(l.prix), { corps: 10, aligne: 'droite' });
      d.texte(colTotal, y, euros(l.prix * l.quantite), { corps: 10, gras: true, aligne: 'droite' });
      ht += l.prix * l.quantite;
    }
    y += hauteur;
    d.trait(marge, y - 6, droite, y - 6, LIGNE);
    bouteilles += l.quantite;
    y += 6;
  }
  d.texte(avecPrix ? colQuantite : colTotal, y + 6, `${bouteilles} bouteille${bouteilles > 1 ? 's' : ''}`, { corps: 11, gras: true, couleur: BORDEAUX, aligne: 'droite' });
  if (avecPrix) d.texte(colTotal, y + 6, `${consigne ? 'Valeur totale HTVA' : 'Total HTVA'} : ${euros(ht)}`, { corps: 11, gras: true, couleur: BORDEAUX, aligne: 'droite' });
  y += 24;
  if (doc.type === 'facture' && doc.tauxTva != null) {
    const tva = Math.round(ht * doc.tauxTva) / 100;
    d.texte(colTotal, y + 6, `TVA ${String(doc.tauxTva).replace('.', ',')} % : ${euros(tva)}`, { corps: 11, aligne: 'droite' }); y += 18;
    d.texte(colTotal, y + 6, `Total TVAC : ${euros(ht + tva)}`, { corps: 13, gras: true, couleur: BORDEAUX, aligne: 'droite' }); y += 18;
  }
  y += 24;
  if (y > d.hauteurPage - 110) { d.nouvellePage(); y = 64; }
  for (const l of couper(PIEDS[doc.type], largeurUtile, 10)) { d.texte(marge, y, l, { corps: 10 }); y += 14; }
  if (consigne) {
    // Conditions générales de la consignation, en petit, au bas du bon (sur une nouvelle page si la place manque).
    const blocs = CONDITIONS_CONSIGNATION.map(([titre, texte], i) => couper(`${i + 1}. ${titre}. ${texte}`, largeurUtile, 8));
    const fin = couper('Extrait du contrat de fourniture de vin en consignation conclu avec LVQNEP, qui seul fait foi.', largeurUtile, 8);
    const hauteur = 30 + blocs.reduce((n, b) => n + b.length * 10.5 + 4, 0) + fin.length * 10.5;
    y += 14;
    if (y + hauteur > d.hauteurPage - 56) { d.nouvellePage(); y = 64; }
    d.trait(marge, y, droite, y, LIGNE); y += 16;
    d.texte(marge, y, 'CONDITIONS GÉNÉRALES DE LA CONSIGNATION', { corps: 8, gras: true, couleur: DISCRET }); y += 14;
    for (const b of blocs) { for (const l of b) { d.texte(marge, y, l, { corps: 8, couleur: DISCRET }); y += 10.5; } y += 4; }
    for (const l of fin) { d.texte(marge, y, l, { corps: 8, gras: true, couleur: DISCRET }); y += 10.5; }
  }
  d.texte(marge, d.hauteurPage - 40, `${TITRES[doc.type].charAt(0)}${TITRES[doc.type].slice(1).toLowerCase()} — Quid Vinum, frigo connecté`, { corps: 8, couleur: DISCRET });
  return d.octets();
}
