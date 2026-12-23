// App iPhone : rendre une bouteille à LVQNEP. Corps { tag: <UID NFC> } ou { qr: <QR code du beacon> }, et confirmer: true.
// Sans confirmer : la bouteille trouvée (vin, frigo, restaurant), pour la faire confirmer. Avec : elle quitte le frigo sans vente
// (le restaurant n'est pas facturé), revient dans le stock de LVQNEP, et son tag ou son beacon est libéré.
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { rendreALvqnep, trouverBouteille } from '@/lib/frigos/retour';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const acces = await accesDe(requete, req.headers.get('authorization'));
  if (!acces) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const c = await req.json().catch(() => null) as { tag?: unknown; qr?: unknown; confirmer?: unknown } | null;
  const tag = typeof c?.tag === 'string' ? c.tag : null, qr = typeof c?.qr === 'string' ? c.qr : null;
  if (!tag && !qr) return Response.json({ erreur: 'Il faut le tag ou le QR code de la bouteille.' }, { status: 400 });
  const b = await trouverBouteille(requete, { tag, qr });
  if (!b) return Response.json({ erreur: 'Aucune bouteille de ce tag dans un frigo.' }, { status: 404 });
  const bouteille = { vin: b.vin, millesime: b.millesime, frigo: b.frigo, restaurant: b.restaurant, sortie: Boolean(b.absente_depuis) };
  if (c?.confirmer !== true) return Response.json({ bouteille });
  await rendreALvqnep(requete, b, `app:${acces.nom}`);
  return Response.json({ ok: true, bouteille });
}
