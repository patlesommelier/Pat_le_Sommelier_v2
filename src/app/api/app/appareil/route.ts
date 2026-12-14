// App iPhone : inscrire l'iPhone aux alertes (jeton de notification) et choisir lesquelles il reçoit.
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try { return await traiter(req); } catch (e) {
    console.error('[alertes]', e);
    return Response.json({ erreur: `Erreur du serveur : ${(e as Error).message}` }, { status: 500 });
  }
}

async function traiter(req: Request) {
  const acces = await accesDe(requete, req.headers.get('authorization'));
  if (!acces) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const c = await req.json().catch(() => null) as { token?: unknown; retraits?: unknown; ventes?: unknown; anomalies?: unknown } | null;
  const token = typeof c?.token === 'string' ? c.token.trim().toLowerCase() : '';
  if (!/^[0-9a-f]{32,200}$/.test(token)) return Response.json({ erreur: 'Jeton de notification illisible.' }, { status: 400 });
  const oui = (v: unknown) => v !== false;
  const [a] = await requete<{ retraits: boolean; ventes: boolean; anomalies: boolean }>(
    `insert into app_appareil (token, acces_id, retraits, ventes, anomalies) values ($1, $2, $3, $4, $5)
     on conflict (token) do update set acces_id = excluded.acces_id, retraits = excluded.retraits, ventes = excluded.ventes, anomalies = excluded.anomalies, maj_le = now()
     returning retraits, ventes, anomalies`, [token, acces.id, oui(c?.retraits), oui(c?.ventes), oui(c?.anomalies)]);
  return Response.json({ ok: true, ...a });
}
