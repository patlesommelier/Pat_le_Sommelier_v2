// Super-admin — historique d'une bouteille à beacon sur une période (de son appairage à sa sortie) : lieux, températures
// (puce du beacon, et frigo par son beacon de référence), mouvements et alertes. Partagé par la page d'un beacon (sa bouteille
// en cours) et la fiche d'une bouteille (même vendue, quand le beacon porte une autre bouteille).
import { GraphiqueBouteille } from '@/components/admin/GraphiqueBouteille';
import { requete } from '@/lib/db';
import { preparerGraphique } from '@/lib/frigos/ble-historique';

export const quand = (iso: string) => new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const EVENEMENT: Record<string, string> = { reception: 'Reçue à l’entrepôt (envoi du producteur)', arrivee: 'Arrivée dans le frigo', posee: 'Posée dans le frigo (immobile depuis 5 min)', sortie: 'Sortie du frigo', mouvement: 'Bougée', alerte: '⚠ Manipulée (alerte)' };

export async function HistoriqueBeacon({ mac, depuis, jusqua, alerteDetail }: { mac: string; depuis: string; jusqua: string | null; alerteDetail?: string | null }) {
  const fin = jusqua ?? new Date().toISOString();
  const points = await requete<{ le: string; lieu: string | null; frigo_id: string | null; temp_c: number | null; evenement: string | null }>(
    `select le::text, lieu, frigo_id, temp_c::float8 as temp_c, evenement from beacon_historique
      where mac = $1 and le >= $2::timestamptz and le <= $3::timestamptz order by le limit 60000`, [mac, depuis, fin]);
  const frigos = [...new Set(points.map((p) => p.frigo_id).filter((f): f is string => Boolean(f)))];
  const references = frigos.length ? await requete<{ le: string; frigo_id: string; temp_c: number | null }>(
    `select h.le::text, b.reference_frigo_id as frigo_id, h.temp_c::float8 as temp_c from beacon_historique h join beacon_ble b on b.mac = h.mac
      where b.reference_frigo_id = any($1::text[]) and h.le >= $2::timestamptz and h.le <= $3::timestamptz and h.temp_c is not null order by h.le limit 60000`,
    [frigos, depuis, fin]) : [];
  const g = preparerGraphique(points, references, jusqua ? new Date(jusqua) : new Date());
  const evenements = points.filter((p) => p.evenement).reverse().slice(0, 300);
  return (
    <>
      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Températures et mouvements</h2>
        <p className="petit discret" style={{ margin: 0 }}>Seuls les moments où un boîtier entendait le beacon sont connus (chez le vigneron, en transport ou dans un frigo, si un boîtier y est installé) : la courbe s’interrompt ailleurs. Température de la puce du beacon : à ±5 °C près d’un beacon à l’autre, fiable surtout pour ses variations.</p>
        {g ? <GraphiqueBouteille g={g} /> : <p className="discret" style={{ margin: 0 }}>Aucun relevé pour l’instant : le beacon n’a encore été entendu par aucun boîtier.</p>}
      </section>

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Événements</h2>
        {!evenements.length ? <p className="discret" style={{ margin: 0 }}>Aucun événement pour l’instant.</p> : (
          <div className="tableau"><table>
            <thead><tr><th>Quand</th><th>Événement</th><th>Lieu</th><th>Température</th></tr></thead>
            <tbody>{evenements.map((e, i) => (
              <tr key={i}>
                <td className="petit">{quand(e.le)}</td>
                <td>{e.evenement === 'alerte' ? <b style={{ color: '#B3261E' }}>{EVENEMENT.alerte}</b> : EVENEMENT[e.evenement!] ?? e.evenement}</td>
                <td className="petit">{e.lieu ?? '—'}</td>
                <td>{e.temp_c != null ? `${e.temp_c.toFixed(1).replace('.', ',')} °C` : '—'}</td>
              </tr>))}</tbody>
          </table></div>)}
        {alerteDetail && <p className="petit discret" style={{ margin: 0 }}>Dernière alerte : {alerteDetail}</p>}
      </section>
    </>
  );
}
