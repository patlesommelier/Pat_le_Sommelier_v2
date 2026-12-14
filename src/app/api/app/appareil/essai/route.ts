// App iPhone : envoyer une alerte d'essai à cet iPhone, pour vérifier que les notifications arrivent.
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { reglagesApns } from '@/lib/alertes/apns';
import { notifier } from '@/lib/alertes/frigos';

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
  const r = reglagesApns();
  if (!r) return Response.json({ erreur: 'Les notifications ne sont pas encore réglées sur le serveur (clé Apple à ajouter dans Coolify).' }, { status: 503 });
  const c = await req.json().catch(() => null) as { token?: unknown } | null;
  const token = typeof c?.token === 'string' ? c.token.trim().toLowerCase() : '';
  const [a] = await requete<{ token: string; environnement: 'production' | 'sandbox'; retraits: boolean; ventes: boolean; anomalies: boolean }>(
    'select token, environnement, retraits, ventes, anomalies from app_appareil where token = $1', [token]);
  if (!a) return Response.json({ erreur: 'Cet iPhone n’est pas inscrit aux alertes.' }, { status: 404 });
  const res = await notifier(requete, r, a, { titre: 'Quid Vinum', texte: 'Alerte d’essai : les notifications fonctionnent.' });
  return res.ok ? Response.json({ ok: true }) : Response.json({ erreur: `Apple a refusé l’envoi (${res.detail ?? 'raison inconnue'}).` }, { status: 502 });
}
