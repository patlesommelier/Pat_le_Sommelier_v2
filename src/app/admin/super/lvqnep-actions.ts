'use server';
// Super-admin — LVQNEP : prix (achat, restaurants, particuliers) et inventaire du stock, comme pour un restaurant.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';

type Retour = { ok?: string; erreur?: string };
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
/** Prix (virgule ou point) ; vide : null ; illisible : undefined. */
const prix = (f: FormData, k: string): number | null | undefined => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Number(v.replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined;
};
const entier = (f: FormData, k: string) => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Math.round(Number(v.replace(',', '.')));
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
};

/** Prix d'achat, prix restaurant (tarif) et prix public de chaque vin affiché. Le stock ne se change que par l'inventaire. */
export async function enregistrerPrixLvqnep(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return { erreur: 'Le distributeur LVQNEP est introuvable.' };
  const ids = [...f.keys()].filter((k) => k.startsWith('vu_')).map((k) => k.slice(3));
  const lignes = ids.map((id) => ({ id, achat: prix(f, `achat_${id}`), resto: prix(f, `resto_${id}`), pub: prix(f, `public_${id}`) }));
  const lisibles = lignes.filter((l) => l.achat !== undefined && l.resto !== undefined && l.pub !== undefined);
  if (lisibles.length) {
    await requete(
      `update distributeur_vin v set prix_achat = x.achat, prix_catalogue = x.resto, prix_public = x.pub, maj_le = now()
         from unnest($2::text[], $3::numeric[], $4::numeric[], $5::numeric[]) as x(id, achat, resto, pub)
        where v.distributeur_id = $1 and v.id = x.id
          and (v.prix_achat is distinct from x.achat or v.prix_catalogue is distinct from x.resto or v.prix_public is distinct from x.pub)`,
      [d.id, lisibles.map((l) => l.id), lisibles.map((l) => l.achat), lisibles.map((l) => l.resto), lisibles.map((l) => l.pub)]);
  }
  revalidatePath('/admin/super/lvqnep');
  revalidatePath(`/admin/super/distributeurs/${d.id}`);
  const illisibles = lignes.length - lisibles.length;
  return illisibles ? { erreur: `Enregistré, sauf ${illisibles} vin${illisibles > 1 ? 's' : ''} au prix illisible (écrivez par exemple 12,50).` } : { ok: 'Prix enregistrés.' };
}

/** Inventaire : seuls les vins dont le nombre a été changé changent de stock ; l'inventaire est gardé, avant et après par vin. */
export async function enregistrerInventaireLvqnep(f: FormData) {
  const u = await exigerAdmin();
  const d = await lvqnep();
  if (!d) redirect('/admin/super/lvqnep?erreur=Le%20distributeur%20LVQNEP%20est%20introuvable.');
  const ids = [...f.keys()].filter((k) => k.startsWith('stock_')).map((k) => k.slice(6));
  const avant = new Map((await requete<{ id: string; stock: number }>('select id, stock from distributeur_vin where distributeur_id = $1 and id = any($2)', [d.id, ids]))
    .map((v) => [v.id, v.stock]));
  // Un vin non touché garde son stock du moment : un mouvement arrivé pendant que la page était ouverte n'est pas effacé.
  const lignes = ids.filter((id) => avant.has(id)).map((id) => {
    const saisi = entier(f, `stock_${id}`), affiche = entier(f, `avant_${id}`);
    const compte = saisi != null && (affiche == null || saisi !== affiche);
    return { id, avant: avant.get(id)!, apres: compte ? saisi! : avant.get(id)! };
  });
  const changes = lignes.filter((l) => l.apres !== l.avant);
  if (changes.length) {
    await requete(`update distributeur_vin v set stock = x.stock from unnest($2::text[], $3::int[]) as x(id, stock) where v.distributeur_id = $1 and v.id = x.id`,
      [d.id, changes.map((l) => l.id), changes.map((l) => l.apres)]);
  }
  const [inv] = await requete<{ id: string }>('insert into distributeur_inventaire (distributeur_id, par, vins, changes) values ($1, $2, $3, $4) returning id',
    [d.id, u.email, lignes.length, changes.length]);
  if (lignes.length) {
    await requete(`insert into distributeur_inventaire_ligne (inventaire_id, distributeur_vin_id, avant, apres) select $1, x.id, x.avant, x.apres
                    from unnest($2::text[], $3::int[], $4::int[]) as x(id, avant, apres)`,
      [inv.id, lignes.map((l) => l.id), lignes.map((l) => l.avant), lignes.map((l) => l.apres)]);
  }
  await requete('update distributeur set inventaire_le = now() where id = $1', [d.id]);
  revalidatePath('/admin/super/lvqnep');
  const ok = `Inventaire enregistré : ${lignes.length} vin${lignes.length > 1 ? 's' : ''} compté${lignes.length > 1 ? 's' : ''}, ${changes.length} stock${changes.length > 1 ? 's' : ''} modifié${changes.length > 1 ? 's' : ''}.`;
  redirect(`/admin/super/lvqnep?${new URLSearchParams({ ok })}`);
}
