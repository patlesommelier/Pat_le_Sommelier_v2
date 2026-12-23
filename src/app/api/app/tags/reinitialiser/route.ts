// App iPhone : réinitialiser les tags NFC récupérés sur des bouteilles bues. Corps { uids: [...] }.
// Réponse, pour chaque tag : « reinitialise », « deja-libre », « dans-frigo » (bouteille encore dans un frigo),
// « pas-encore-vendue » (sortie depuis moins de 30 minutes) ou « invalide ».
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { reinitialiserTag } from '@/lib/frigos/retour';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const c = await req.json().catch(() => null) as { uids?: unknown } | null;
  const uids = Array.isArray(c?.uids) ? c.uids.filter((u): u is string => typeof u === 'string').slice(0, 500) : [];
  if (!uids.length) return Response.json({ erreur: 'Il faut au moins un tag.' }, { status: 400 });
  const resultats = [];
  for (const u of uids) resultats.push(await reinitialiserTag(requete, u));
  return Response.json({ resultats });
}
