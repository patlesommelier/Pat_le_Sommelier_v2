'use server';
// Ma cave : la photo et le producteur propres à une ligne (référence de la carte), qui remplacent ceux du vin de la base.
import { revalidatePath } from 'next/cache';
import { requete } from '@/lib/db';
import { exigerAcces } from '@/lib/admin/auth';
import { deposerImage } from '@/lib/admin/fichiers';

type Retour = { ok?: string; erreur?: string };

/** Lignes de ce restaurant (toutes les contenances d'un même vin), jamais celles d'un autre. */
async function lignes(resto: string, ids: string[]): Promise<string[]> {
  if (!Array.isArray(ids) || !ids.length) return [];
  return (await requete<{ id: string }>('select id from vin_carte where restaurant_id = $1 and id = any($2)', [resto, ids.slice(0, 50).map(String)])).map((x) => x.id);
}

const rafraichir = (resto: string) => { revalidatePath(`/admin/${resto}`, 'layout'); revalidatePath(`/${resto}`, 'layout'); };

/**
 * Retire la photo propre des lignes : elles reprennent l'étiquette du vin de la base. Sans étiquette dans la base, la ligne
 * reste sans photo (« retiree » : le frigo connecté ne la remet pas).
 */
export async function retirerPhotoLigne(resto: string, ids: string[]): Promise<Retour> {
  await exigerAcces(resto);
  const ok = await lignes(resto, ids);
  if (!ok.length) return { erreur: 'Vin introuvable.' };
  await requete(
    `update vin_carte v set etiquette_url = c.etiquette_url,
            etiquette_source = case when c.etiquette_url is not null then 'cuvee' end,
            etiquette_statut = case when c.etiquette_url is not null then 'trouvee' else 'retiree' end,
            etiquette_erreur = null, modifie_bo = now()
       from vin_carte w left join cuvee c on c.id = w.cuvee_id
      where w.id = v.id and v.restaurant_id = $1 and v.id = any($2)`, [resto, ok]);
  rafraichir(resto);
  return { ok: 'Photo retirée.' };
}

/** Remplace la photo des lignes par celle déposée (photo du restaurant). */
export async function remplacerPhotoLigne(resto: string, ids: string[], f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  const ok = await lignes(resto, ids);
  if (!ok.length) return { erreur: 'Vin introuvable.' };
  const image = f.get('photo');
  if (!(image instanceof File) || !image.size) return { erreur: 'Choisissez une photo.' };
  let url: string;
  try { url = await deposerImage(image, `${resto}/etiquettes`); } catch (e) { return { erreur: (e as Error).message }; }
  await requete(`update vin_carte set etiquette_url = $3, etiquette_source = 'restaurant', etiquette_statut = 'trouvee', etiquette_erreur = null, modifie_bo = now()
                  where restaurant_id = $1 and id = any($2)`, [resto, ok, url]);
  // Photo propre à cette ligne seulement : l'étiquette du vin de la base n'est pas touchée (pas de partage des étiquettes).
  rafraichir(resto);
  return { ok: 'Photo remplacée.' };
}

/** Le producteur des lignes redevient celui du vin de la base (nom et fiche du producteur). */
export async function reprendreProducteurBase(resto: string, ids: string[]): Promise<Retour> {
  await exigerAcces(resto);
  const ok = await lignes(resto, ids);
  if (!ok.length) return { erreur: 'Vin introuvable.' };
  const maj = await requete<{ id: string }>(
    `update vin_carte v set producteur_id = p.id, producteur_texte = p.nom, ranking_producteur = coalesce(p.ranking_pat, v.ranking_producteur), modifie_bo = now()
       from vin_carte w join cuvee c on c.id = w.cuvee_id join producteur p on p.id = c.producteur_id
      where w.id = v.id and v.restaurant_id = $1 and v.id = any($2) returning v.id`, [resto, ok]);
  if (!maj.length) return { erreur: 'Ce vin n’a pas de producteur dans la base.' };
  rafraichir(resto);
  return { ok: 'Producteur de la base repris.' };
}
