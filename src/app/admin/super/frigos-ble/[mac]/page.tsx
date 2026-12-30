// Super-admin — historique d'une bouteille à beacon, du vigneron au frigo : lieux, températures (puce du beacon, et frigo
// par son beacon de référence), mouvements et alertes. Seuls les moments où un boîtier entendait le beacon sont connus.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Entete } from '@/components/admin/Ui';
import { GraphiqueBouteille } from '@/components/admin/GraphiqueBouteille';
import { GraphiquePile } from '@/components/admin/GraphiquePile';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { macLisible, normaliserMac } from '@/lib/frigos/ble';
import { courbePile, preparerGraphique, volts } from '@/lib/frigos/ble-historique';

export const dynamic = 'force-dynamic';

const quand = (iso: string) => new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const EVENEMENT: Record<string, string> = { arrivee: 'Arrivée dans le frigo', posee: 'Posée dans le frigo (immobile depuis 5 min)', sortie: 'Sortie du frigo', mouvement: 'Bougée', alerte: '⚠ Manipulée (alerte)' };

export default async function HistoriqueBouteille({ params }: { params: Promise<{ mac: string }> }) {
  await exigerAdmin();
  const mac = normaliserMac(decodeURIComponent((await params).mac));
  if (!mac) notFound();
  const [b] = await requete<{ vin: string | null; millesime: number | null; appaire_le: string | null; frigo: string | null; bouge_detail: string | null; alerte_detail: string | null }>(
    `select dv.libelle as vin, b.millesime, b.appaire_le::text, r.nom || ' · ' || f.nom as frigo, b.bouge_detail, b.alerte_detail
       from beacon_ble b left join distributeur_vin dv on dv.id = b.distributeur_vin_id left join frigo f on f.id = b.frigo_id
       left join restaurant r on r.id = f.restaurant_id where b.mac = $1`, [mac]);
  if (!b) notFound();
  // Depuis l'appairage (chez le vigneron) ; beacon libre : les 30 derniers jours.
  const depuis = b.appaire_le ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
  const points = await requete<{ le: string; lieu: string | null; frigo_id: string | null; temp_c: number | null; evenement: string | null }>(
    `select le::text, lieu, frigo_id, temp_c::float8 as temp_c, evenement from beacon_historique where mac = $1 and le >= $2::timestamptz order by le limit 60000`,
    [mac, depuis]);
  const frigos = [...new Set(points.map((p) => p.frigo_id).filter((f): f is string => Boolean(f)))];
  const references = frigos.length ? await requete<{ le: string; frigo_id: string; temp_c: number | null }>(
    `select h.le::text, b.reference_frigo_id as frigo_id, h.temp_c::float8 as temp_c from beacon_historique h join beacon_ble b on b.mac = h.mac
      where b.reference_frigo_id = any($1::text[]) and h.le >= $2::timestamptz and h.temp_c is not null order by h.le limit 60000`, [frigos, depuis]) : [];
  const g = preparerGraphique(points, references);
  // Pile : toute la vie du beacon (pas seulement depuis l'appairage), pour suivre son usure.
  const pile = courbePile(await requete<{ le: string; batterie_mv: number }>(
    `select le::text, batterie_mv from beacon_historique where mac = $1 and batterie_mv is not null order by le limit 100000`, [mac]));
  const evenements = points.filter((p) => p.evenement).reverse().slice(0, 300);

  return (
    <>
      <Entete titre={b.vin ? `${b.vin}${b.millesime ? ` ${b.millesime}` : ''}` : `Beacon ${macLisible(mac)}`}
        texte={`Historique de la bouteille ${b.appaire_le ? `depuis son appairage, le ${quand(b.appaire_le)}` : 'des 30 derniers jours (beacon libre)'} · beacon ${macLisible(mac)}${b.frigo ? ` · ${b.frigo}` : ''}`}>
        <Link className="btn fantome petit" href="/admin/super/frigos-ble">Frigos Bluetooth</Link>
      </Entete>

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Températures et mouvements</h2>
        <p className="petit discret" style={{ margin: 0 }}>Seuls les moments où un boîtier entendait le beacon sont connus (chez le vigneron, en transport ou dans un frigo, si un boîtier y est installé) : la courbe s’interrompt ailleurs. Température de la puce du beacon : à ±5 °C près d’un beacon à l’autre, fiable surtout pour ses variations.</p>
        {g ? <GraphiqueBouteille g={g} /> : <p className="discret" style={{ margin: 0 }}>Aucun relevé pour l’instant : le beacon n’a encore été entendu par aucun boîtier.</p>}
      </section>

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Pile du beacon</h2>
        <p className="petit discret" style={{ margin: 0 }}>Tension moyenne par heure, depuis que le site la garde. Une pile au lithium reste presque stable la plus grande partie de sa vie puis chute à la fin ; le froid du frigo la fait aussi baisser un peu, sans usure : regardez la tendance sur plusieurs semaines plutôt que d’un jour à l’autre.</p>
        {pile ? <>
          <p style={{ margin: 0 }}>Premier jour : <b>{volts(pile.premierJour)}</b> · dernier jour : <b>{volts(pile.dernierJour)}</b>
            {pile.fin - pile.debut >= 2 * 86_400_000 && <span className="discret"> · {pile.dernierJour <= pile.premierJour ? 'baisse' : 'hausse'} de {Math.abs(pile.premierJour - pile.dernierJour)} mV en {Math.round((pile.fin - pile.debut) / 86_400_000)} jours</span>}</p>
          <GraphiquePile c={pile} />
        </> : <p className="discret" style={{ margin: 0 }}>Pas encore de relevé : le site garde la tension de la pile depuis cette mise à jour, une valeur toutes les 15 minutes environ.</p>}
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
        {b.alerte_detail && <p className="petit discret" style={{ margin: 0 }}>Dernière alerte : {b.alerte_detail}</p>}
      </section>
    </>
  );
}
