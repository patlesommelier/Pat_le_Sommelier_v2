// LVQNEP, le distributeur de Pat : ses vins avec leur stock et leurs prix (achat, restaurants, particuliers).
import { requete } from '@/lib/db';

export interface VinLvqnep {
  id: string; libelle: string; producteur: string | null; millesime: string | null; contenance: string | null; couleur: string | null;
  etiquette_url: string | null; stock: number; prix_achat: number | null; prix_restaurant: number | null; prix_public: number | null;
  /** Bouteilles en consignation dans les frigos des restaurants (elles sont à LVQNEP, mais plus dans son stock). */
  en_frigo: number;
  /** Proposé à la vente aux restaurants (dans la liste de prix du distributeur) ; aux particuliers (futur catalogue). */
  vente_restaurant: boolean; vente_particuliers: boolean;
  /** Peut aller dans un frigo connecté : proposé dans « Tags et bouteilles » (la même case que dans la fiche du distributeur). */
  frigo: boolean;
  /** Classement choisi (comme la cave d'un restaurant) : catégorie, sous-catégorie. Vide : la catégorie de sa couleur. */
  cave_categorie: string | null; cave_rubrique: string | null;
  archive_le: string | null;
  /** Lien avec la base de Pat : producteur relié (sinon « à relier »), vin de la base choisi. */
  producteur_id: string | null; cuvee_id: string | null;
}

export const lvqnep = async () =>
  (await requete<{ id: string; nom: string; inventaire_le: string | null }>(
    `select id, nom, inventaire_le::text from distributeur where lower(nom) like '%lvqnep%' order by cree_le limit 1`))[0] ?? null;

/** Vins de LVQNEP : ceux proposés aux restaurants et ceux retirés de cette vente mais gardés en stock. Le prix restaurant est le prix du tarif (avant la remise propre à un restaurant). */
export const vinsLvqnep = (distributeur: string, archives = false) => requete<VinLvqnep>(
  `-- Nom du vin : celui de la base de Pat quand la ligne y est reliée (un renommage dans la base s'y voit), sinon celui de la ligne.
  select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as libelle, coalesce(p.nom, v.producteur_texte) as producteur, nullif(v.millesime, 'NM') as millesime, v.contenance,
          -- Couleur de la ligne, sinon celle de son vin de la base (une ligne lue d'un tarif ou venue de WineMS n'en a pas toujours).
          coalesce(v.couleur, c.couleur::text) as couleur, v.cave_categorie, v.cave_rubrique, v.archive_le::text, v.producteur_id, v.cuvee_id,
          -- Photo : l'étiquette validée de la base de Pat d'abord (celle de la fiche du vin), sinon celle de la ligne.
          case when c.etiquette_url is not null and c.etiquette_source is distinct from 'restaurant' then c.etiquette_url
               else coalesce(v.etiquette_url, c.etiquette_url) end as etiquette_url, v.stock, v.prix_achat::float8 as prix_achat,
          v.prix_catalogue::float8 as prix_restaurant, v.prix_public::float8 as prix_public, v.actif as vente_restaurant, v.vente_particuliers, v.frigo,
          (select count(*)::int from frigo_bouteille fb where fb.distributeur_vin_id = v.id and fb.absente_depuis is null) as en_frigo
     from distributeur_vin v left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id
    where v.distributeur_id = $1 and (v.actif or v.hors_vente_restaurant) and (v.archive_le is not null) = $2
    order by v.cave_ordre nulls last, v.couleur nulls last, coalesce(p.nom, v.producteur_texte) nulls last, 2, v.millesime`, [distributeur, archives]);
