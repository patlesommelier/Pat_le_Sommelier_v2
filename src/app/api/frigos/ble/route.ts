// Relevés des frigos Bluetooth : https://<site>/api/frigos/ble
// Le Raspberry Pi d'un frigo y envoie toutes les 30 secondes les beacons qu'il entend :
//   POST, en-tête « Authorization: Bearer <jeton du boîtier> », corps { "version": "1.0", "beacons": [{ "mac": "78:50:05:05:AC:6D", "rssi": -55, "batterie_mv": 3073, "acc": { "x": 16, "y": 12, "z": 992 } }] }
//   (« acc » : accélération du beacon en millièmes de g, facultative, pour la position de la bouteille dans le frigo)
// Réponse { ok: true, frigo, seuil, delai } ; 401 : jeton inconnu ; 400 : relevé illisible.
import { requete } from '@/lib/db';
import { boitierDuJeton, lireReleve, traiterReleve } from '@/lib/frigos/ble';
import { enregistrerVentes } from '@/lib/frigos/mouvements';
import { vinsDuFrigoDansLaCave } from '@/lib/frigos/winems';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const jeton = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim() || null;
  const boitier = await boitierDuJeton(requete, jeton);
  if (!boitier) return Response.json({ erreur: 'boîtier inconnu' }, { status: 401 });
  const releve = lireReleve(await req.json().catch(() => null));
  if (!releve) return Response.json({ erreur: 'relevé illisible' }, { status: 400 });
  try {
    const resto = await traiterReleve(requete, boitier, releve);
    // Comme pour les autres frigos : les vins du frigo dans la cave et sur la carte du restaurant (avec leur prix), puis les
    // bouteilles sorties depuis plus de 30 minutes vendues (bons et factures suivent au passage des frigos).
    if (resto) {
      await vinsDuFrigoDansLaCave(resto).catch((e) => console.error('[ble] cave', (e as Error).message));
      await enregistrerVentes(resto).catch((e) => console.error('[ble] ventes', (e as Error).message));
      await vinsDuFrigoDansLaCave(resto).catch((e) => console.error('[ble] cave', (e as Error).message));
    }
    const [f] = boitier.frigo_id ? await requete<{ nom: string; seuil: number; delai: number }>(
      'select nom, ble_seuil_rssi as seuil, ble_delai_sortie_s as delai from frigo where id = $1', [boitier.frigo_id]) : [];
    return Response.json({ ok: true, frigo: f?.nom ?? null, seuil: f?.seuil ?? null, delai: f?.delai ?? null });
  } catch (e) {
    console.error('[ble] relevé', (e as Error).message);
    return Response.json({ erreur: 'erreur du serveur' }, { status: 500 });
  }
}
