import 'server-only';
// Boutique LVQNEP pour les particuliers : accès (demandé, validé par Pat), catalogue, demandes de commande.
import { requete } from '@/lib/db';
import { compteConnecte } from '@/lib/comptes/comptes';
import { genererBonCommande } from '@/lib/bon-commande';
import type { VinBoutique } from './panier';

export interface ClientBoutique { compte_id: string; email: string; nom: string; telephone: string | null; adresse: string | null; statut: 'attente' | 'valide' | 'refuse'; cree_le: string; numero_membre: number | null; numero_demande?: number | null }

/** Le compte connecté et sa fiche de client de la boutique (null s'il n'a pas encore demandé l'accès). */
export async function clientConnecte(): Promise<{ compte: { id: string; email: string } | null; client: ClientBoutique | null }> {
  const compte = await compteConnecte();
  if (!compte) return { compte: null, client: null };
  const [client] = await requete<ClientBoutique>(
    `select b.compte_id, c.email, b.nom, b.telephone, b.adresse, b.statut, b.cree_le::text, b.numero_membre, b.numero_demande from client_boutique b join compte c on c.id = b.compte_id where b.compte_id = $1`, [compte.id]);
  return { compte, client: client ?? null };
}

/**
 * Le catalogue : les vins de LVQNEP cochés « Particuliers », avec un prix public, non archivés. Le stock dit ce qui peut être
 * demandé (0 : affiché « épuisé »). Classés comme la cave.
 */
export const catalogueBoutique = () => requete<VinBoutique & { couleur: string | null; contenance: string | null; etiquette_url: string | null; categorie: string | null; appellation: string | null;
  /** Texte du vin (repris d'un texte existant, écrit par Pat, ou corrigé à la main) ; `texte_auto` : pas encore corrigé à la main. */
  texte: string | null; texte_auto: boolean; cuvee_id: string | null }>(
  `select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, nullif(v.millesime, 'NM') as millesime, coalesce(p.nom, v.producteur_texte) as producteur, v.prix_public::float8 as prix, greatest(v.stock, 0) as stock,
          coalesce(v.couleur, c.couleur::text) as couleur, v.contenance, coalesce(v.etiquette_url, c.etiquette_url) as etiquette_url, v.cave_categorie as categorie,
          t.nom as appellation, v.presentation_boutique as texte, v.presentation_boutique_auto as texte_auto, v.cuvee_id
     from distributeur_vin v join distributeur d on d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%'
     left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id left join terroir t on t.id = c.appellation_id
    where v.vente_particuliers and v.prix_public is not null and v.archive_le is null
    order by v.cave_ordre nulls last, v.couleur nulls last, coalesce(p.nom, v.producteur_texte) nulls last, 2, v.millesime`);

export interface Demande { id: string; numero: number; compte_id: string | null; statut: 'brouillon' | 'nouvelle' | 'confirmee' | 'livree' | 'annulee'; adresse: string | null; message: string | null; total: number; cree_le: string;
  client: string; email: string; telephone: string | null; lignes: { libelle: string; quantite: number; prix: number }[] }

/** Commandes : celles d'un compte (avec son bon à approuver), ou toutes celles envoyées à LVQNEP (super-admin). */
export const demandes = (compteId?: string) => requete<Demande>(
  `select k.id, k.numero, k.compte_id, k.statut, k.message, k.total::float8 as total, k.cree_le::text, coalesce(b.nom, k.client_nom) as client, coalesce(c.email, k.client_email) as email, b.telephone, b.adresse,
          coalesce((select json_agg(json_build_object('libelle', l.libelle, 'quantite', l.quantite, 'prix', l.prix::float8) order by l.libelle)
                      from commande_boutique_ligne l where l.commande_id = k.id), '[]') as lignes
     from commande_boutique k left join compte c on c.id = k.compte_id left join client_boutique b on b.compte_id = k.compte_id
    where case when $1::uuid is null then k.statut <> 'brouillon' else k.compte_id = $1 end order by k.cree_le desc limit 200`, [compteId ?? null]);

/** Adresse qui reçoit les demandes : l'e-mail de LVQNEP (Données société), sinon celui du contact du site. */
export async function emailBoutique(): Promise<string> {
  const [d] = await requete<{ email: string | null }>(`select email from distributeur where lower(nom) like '%lvqnep%' order by cree_le limit 1`);
  return d?.email?.trim() || 'pat@lvqnep.com';
}

/** Statuts d'une commande envoyée (ceux que LVQNEP choisit). « brouillon » : bon pas encore approuvé par le client. */
export const STATUTS_DEMANDE: Record<Exclude<Demande['statut'], 'brouillon'>, string> = { nouvelle: 'À valider', confirmee: 'Validée', livree: 'Livrée', annulee: 'Annulée' };
export const libelleStatut = (s: Demande['statut']) => (s === 'brouillon' ? 'À approuver' : s === 'nouvelle' ? 'Envoyée, en attente de validation' : STATUTS_DEMANDE[s]);

/** Une commande, si elle est à ce compte (ou pour le super-admin : compteId absent). */
export async function demande(id: string, compteId?: string): Promise<Demande | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [k] = await requete<Demande>(
    `select k.id, k.numero, k.compte_id, k.statut, k.message, k.total::float8 as total, k.cree_le::text, coalesce(b.nom, k.client_nom) as client, coalesce(c.email, k.client_email) as email, b.telephone, b.adresse,
            coalesce((select json_agg(json_build_object('libelle', l.libelle, 'quantite', l.quantite, 'prix', l.prix::float8) order by l.libelle)
                        from commande_boutique_ligne l where l.commande_id = k.id), '[]') as lignes
       from commande_boutique k left join compte c on c.id = k.compte_id left join client_boutique b on b.compte_id = k.compte_id
      where k.id = $1 and ($2::uuid is null or k.compte_id = $2)`, [id, compteId ?? null]);
  return k ?? null;
}

/** Le panier du compte : vin → nombre de bouteilles. */
export async function panierBoutique(compteId: string): Promise<Record<string, number>> {
  const r = await requete<{ id: string; quantite: number }>('select distributeur_vin_id as id, quantite from panier_boutique where compte_id = $1', [compteId]);
  return Object.fromEntries(r.map((x) => [x.id, x.quantite]));
}

/** Le bon de commande (PDF) d'une commande de particulier : le client, LVQNEP, les vins aux prix TVA comprise. */
export async function bonBoutique(k: Demande): Promise<Uint8Array> {
  const [d] = await requete<{ nom: string; adresse: string | null; tva: string | null; telephone: string | null; email: string | null }>(
    `select nom, adresse, tva, telephone, email from distributeur where lower(nom) like '%lvqnep%' order by cree_le limit 1`);
  return genererBonCommande({
    numero: k.numero, date: new Date(k.cree_le), particulier: true,
    restaurant: { nom: k.client ?? k.email, adresse: k.adresse, telephone: k.telephone, email: k.email },
    fournisseur: { nom: d?.nom ?? 'LVQNEP', adresse: d?.adresse, tva: d?.tva, telephone: d?.telephone, email: d?.email ?? 'pat@lvqnep.com' },
    lignes: k.lignes.map((l) => ({ libelle: l.libelle, quantite: l.quantite, prix_achat: l.prix })),
  });
}
