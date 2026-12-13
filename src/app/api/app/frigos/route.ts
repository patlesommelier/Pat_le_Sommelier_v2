// App iPhone : tous les frigos (restaurant, état, connexion de la plaque, suivi WineMS ou Quid Vinum) et leurs vins présents.
// Accès : code de l'app (Authorization: Bearer qv_…), créé dans « Tags et bouteilles ».
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { getFrigos } from '@/lib/frigos/winems';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const restos = await requete<{ id: string; nom: string }>(
    `select distinct r.id, r.nom from frigo f join restaurant r on r.id = f.restaurant_id order by r.nom`);
  const sources = new Map((await requete<{ id: string; source: string }>('select id, source from frigo')).map((f) => [f.id, f.source]));
  const [releve] = await requete<{ reussi_le: string | null }>('select reussi_le::text from centiloc_releve order by id limit 1').catch(() => []);
  const frigos = (await Promise.all(restos.map(async (r) => (await getFrigos(r.id)).map((f) => ({
    id: f.id, nom: f.nom, restaurant: r.nom, restaurant_id: r.id, emplacement: f.emplacement,
    // cycle : 0 en service, 1 au dépôt, 2 en maintenance ; statut : 0 connecté, 1 déconnecté, 2 en erreur.
    cycle: f.cycle ?? 0, statut: f.statut, statut_depuis: f.statut_depuis, source: sources.get(f.id) ?? 'winems',
    temperature: f.temperature, temperature_le: f.temperature_le,
    bouteilles: f.vins.reduce((n, v) => n + v.bouteilles, 0),
    vins: f.vins.map((v) => ({ nom: v.nom, producteur: v.producteur, millesime: v.millesime, bouteilles: v.bouteilles, image_url: v.image_url })),
  }))))).flat();
  return Response.json({ frigos, releve_le: releve?.reussi_le ?? null });
}
