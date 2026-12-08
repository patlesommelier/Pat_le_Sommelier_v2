// App iPhone : la liste des vins qui peuvent aller dans le frigo (catalogue LVQNEP), sans millésime, avec les millésimes
// connus de chacun. Accès : code de l'app (Authorization: Bearer qv_…), créé dans « Tags et bouteilles ».
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { vinsDuFrigo } from '@/lib/centiloc/appairage';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const vins = await vinsDuFrigo(requete);
  return Response.json({ vins: vins.map((v) => ({ cle: v.cle, nom: v.libelle, producteur: v.producteur, millesimes: v.millesimes, lignes: v.lignes })) });
}
