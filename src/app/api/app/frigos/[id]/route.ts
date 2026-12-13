// App iPhone : changer l'état d'un frigo (0 en service, 1 au dépôt, 2 en maintenance), comme dans « Gestion des frigos ».
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { changerCycleFrigo } from '@/lib/frigos/winems';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const { id } = await params;
  const corps = await req.json().catch(() => null) as { cycle?: unknown } | null;
  const cycle = Number(corps?.cycle);
  if (![0, 1, 2].includes(cycle)) return Response.json({ erreur: 'État inconnu (0, 1 ou 2).' }, { status: 400 });
  const [f] = await requete<{ id: string }>('select id from frigo where id = $1', [id]);
  if (!f) return Response.json({ erreur: 'Frigo introuvable.' }, { status: 404 });
  // Renvoie un message d'erreur (WineMS injoignable…) ou null.
  const erreur = await changerCycleFrigo(id, cycle).catch((e: Error) => e.message);
  if (erreur) return Response.json({ erreur }, { status: 502 });
  return Response.json({ ok: true, cycle });
}
