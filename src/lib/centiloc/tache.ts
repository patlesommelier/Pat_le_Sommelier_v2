// Relevé Centiloc lancé toutes les minutes par le serveur (src/instrumentation-node.ts). Sans réglages CENTILOC_* : rien.
import 'server-only';
import { requete } from '@/lib/db';
import { lirePlaques, lireTags, reglagesCentiloc } from './client';
import { enregistrerReleve, noterEchec } from './releve';

let enCours = false;
/** Un relevé à la fois : si le précédent n'est pas fini, on passe son tour. */
export async function releverCentiloc(): Promise<void> {
  const r = reglagesCentiloc();
  if (!r || enCours) return;
  enCours = true;
  try {
    const [tags, plaques] = await Promise.all([lireTags(r), lirePlaques(r)]);
    const bilan = await enregistrerReleve(requete, tags, plaques);
    if (bilan.ecartsOuverts || bilan.ecartsFermes) console.log(`[centiloc] ${bilan.mouvements} mouvement(s), ${bilan.ecartsOuverts} écart(s) ouvert(s), ${bilan.ecartsFermes} refermé(s)`);
  } catch (e) {
    await noterEchec(requete, (e as Error).message).catch(() => undefined);
    throw e;
  } finally { enCours = false; }
}
