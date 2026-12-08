// App iPhone : associe des tags scannés (UID) à un vin du frigo et à un millésime.
// Corps : { vin: <ligne du catalogue>, millesime: <année> | null, uids: [...], remplacer?: true }.
// Réponse : pour chaque tag, « associe », « deja », « autre-vin » (déjà un autre vin, pas changé sans « remplacer ») ou « invalide ».
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { associerTag } from '@/lib/centiloc/appairage';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const acces = await accesDe(requete, req.headers.get('authorization'));
  if (!acces) return Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });
  const corps = await req.json().catch(() => null) as { vin?: unknown; millesime?: unknown; uids?: unknown; remplacer?: unknown } | null;
  const uids = Array.isArray(corps?.uids) ? corps.uids.filter((u): u is string => typeof u === 'string').slice(0, 500) : [];
  const millesime = corps?.millesime == null ? null : Number(corps.millesime);
  if (typeof corps?.vin !== 'string' || !uids.length) return Response.json({ erreur: 'Il faut un vin et au moins un tag.' }, { status: 400 });
  if (millesime != null && !(Number.isInteger(millesime) && millesime > 1900 && millesime < 2100)) return Response.json({ erreur: 'Millésime illisible.' }, { status: 400 });
  const resultats: { uid: string; statut: string; vin?: string; ancien?: string }[] = [];
  for (const brut of uids) {
    const r = await associerTag(requete, brut, corps.vin, millesime, `app:${acces.nom}`, corps.remplacer === true);
    if (r.statut === 'vin-inconnu') return Response.json({ erreur: 'Ce vin n’est plus dans les vins du frigo.' }, { status: 404 });
    resultats.push(r.statut === 'invalide' ? { uid: brut, statut: 'invalide' } : { uid: r.uid, statut: r.statut, vin: r.vin, ...(r.statut === 'autre-vin' ? { ancien: r.ancien } : {}) });
  }
  return Response.json({ resultats });
}
