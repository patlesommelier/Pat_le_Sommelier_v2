// Cartes de membre NFC du club LVQNEP. Au scan, le service des cartes ouvre le club en ajoutant à l'adresse le numéro de
// série de la carte, qui est le numéro du membre (« /club?product_id=…&product_serial_number=8 »). Ce numéro se devine :
// il ne donne jamais accès au club à lui seul ; une carte libre propose de demander l'accès, que Pat valide.
import { requete } from '@/lib/db';

export type ParamsScan = { carte?: string; product_serial_number?: string; [autre: string]: string | string[] | undefined };

const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

/** Arrivée par un scan de carte (« ?carte=1 », ou les paramètres ajoutés par le service des cartes). */
export const parScan = (sp: ParamsScan) => Boolean(sp.carte || sp.product_serial_number || sp.product_id);

/** Numéro de la carte scannée (« product_serial_number=8 » : 8), ou null. */
export function numeroScanne(sp: ParamsScan): number | null {
  if (!parScan(sp)) return null;
  const v = [un(sp.product_serial_number), ...Object.entries(sp).filter(([k]) => !['carte', 'product_id', 'product_serial_number'].includes(k)).map(([, x]) => un(x))]
    .find((x) => x && /^\d{1,3}$/.test(x) && Number(x) >= 1);
  return v ? Number(v) : null;
}

/** La carte n° n est-elle libre (aucun membre ne l'a) ? */
export async function carteLibre(n: number): Promise<boolean> {
  return !(await requete('select 1 from client_boutique where numero_membre = $1', [n])).length;
}
