// App iPhone : appairage des beacons Bluetooth (MOKO M1) aux bouteilles, en scannant leur QR code.
// GET : les frigos Bluetooth (reliés à un boîtier), puis les entrepôts équipés d'un boîtier (id « entrepot:<distributeur> »,
// nom « Entrepôt » : l'app les montre comme les frigos, sans mise à jour). POST { vin: <ligne du catalogue>, millesime: <année> | null, frigo, qr } :
// le beacon du QR code devient une bouteille de ce vin dans ce frigo. Réponse { statut: 'associe' | 'invalide' | 'occupe', mac?, message }.
import { requete } from '@/lib/db';
import { accesDe } from '@/lib/app-iphone/acces';
import { appairerBeacon, destinationAppairage, macDuQr, macLisible } from '@/lib/frigos/ble';

export const dynamic = 'force-dynamic';

const refus = () => Response.json({ erreur: 'Code d’accès refusé.' }, { status: 401 });

export async function GET(req: Request) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return refus();
  const frigos = await requete<{ id: string; nom: string; restaurant: string }>(
    `select f.id, f.nom, r.nom as restaurant from frigo f join restaurant r on r.id = f.restaurant_id
      where exists (select 1 from boitier_ble b where b.frigo_id = f.id) order by r.nom, f.nom`);
  const entrepots = await requete<{ id: string; nom: string; restaurant: string }>(
    `select 'entrepot:' || d.id as id, 'Entrepôt' as nom, d.nom as restaurant from distributeur d
      where exists (select 1 from boitier_ble b where b.distributeur_id = d.id) order by d.nom`);
  return Response.json({ frigos: [...entrepots, ...frigos] });
}

export async function POST(req: Request) {
  if (!(await accesDe(requete, req.headers.get('authorization')))) return refus();
  const c = await req.json().catch(() => null) as { vin?: unknown; millesime?: unknown; frigo?: unknown; qr?: unknown } | null;
  if (typeof c?.vin !== 'string' || typeof c?.frigo !== 'string' || typeof c?.qr !== 'string') return Response.json({ erreur: 'Il faut un vin, un frigo et un QR code.' }, { status: 400 });
  const millesime = c.millesime == null ? null : Number(c.millesime);
  if (millesime != null && !(Number.isInteger(millesime) && millesime > 1900 && millesime < 2100)) return Response.json({ erreur: 'Millésime illisible.' }, { status: 400 });
  const [vin] = await requete<{ id: string }>('select id from distributeur_vin where id = $1 and frigo', [c.vin]);
  if (!vin) return Response.json({ erreur: 'Ce vin n’est plus dans les vins du frigo.' }, { status: 404 });
  const dest = destinationAppairage(c.frigo);
  if (dest.frigoId) {
    const [frigo] = await requete<{ id: string }>('select f.id from frigo f where f.id = $1 and exists (select 1 from boitier_ble b where b.frigo_id = f.id)', [dest.frigoId]);
    if (!frigo) return Response.json({ erreur: 'Ce frigo n’a pas de boîtier Bluetooth.' }, { status: 404 });
  } else {
    const [entrepot] = await requete<{ id: string }>('select d.id from distributeur d where d.id = $1 and exists (select 1 from boitier_ble b where b.distributeur_id = d.id)', [dest.entrepotId]);
    if (!entrepot) return Response.json({ erreur: 'Cet entrepôt n’a pas de boîtier Bluetooth.' }, { status: 404 });
  }
  const mac = macDuQr(c.qr);
  if (!mac) return Response.json({ statut: 'invalide', message: 'Ce QR code ne contient pas l’adresse d’un beacon.' });
  const r = await appairerBeacon(requete, { qr: c.qr, distributeurVinId: c.vin, millesime, ...dest });
  return Response.json(r.erreur ? { statut: 'occupe', mac: macLisible(mac), message: r.erreur } : { statut: 'associe', mac: macLisible(mac), message: r.ok });
}
