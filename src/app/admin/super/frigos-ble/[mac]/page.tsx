// Super-admin — historique d'une bouteille à beacon, du vigneron au frigo : lieux, températures (puce du beacon, et frigo
// par son beacon de référence), mouvements et alertes. Seuls les moments où un boîtier entendait le beacon sont connus.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Entete } from '@/components/admin/Ui';
import { GraphiquePile } from '@/components/admin/GraphiquePile';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { macLisible, normaliserMac } from '@/lib/frigos/ble';
import { courbePile, volts } from '@/lib/frigos/ble-historique';
import { HistoriqueBeacon, quand } from '../historique';

export const dynamic = 'force-dynamic';


export default async function HistoriqueBouteille({ params }: { params: Promise<{ mac: string }> }) {
  await exigerAdmin();
  const mac = normaliserMac(decodeURIComponent((await params).mac));
  if (!mac) notFound();
  const [b] = await requete<{ vin: string | null; millesime: number | null; appaire_le: string | null; frigo: string | null; entrepot: string | null; alerte_detail: string | null }>(
    `select coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle) as vin, b.millesime, b.appaire_le::text, r.nom || ' · ' || f.nom as frigo, d.nom as entrepot, b.alerte_detail
       from beacon_ble b left join distributeur_vin dv on dv.id = b.distributeur_vin_id left join cuvee cv on cv.id = dv.cuvee_id left join frigo f on f.id = b.frigo_id
       left join restaurant r on r.id = f.restaurant_id left join distributeur d on d.id = b.entrepot_id where b.mac = $1`, [mac]);
  if (!b) notFound();
  // Bouteille en cours : depuis son appairage ; beacon libre : les 30 derniers jours.
  const depuis = b.appaire_le ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
  // Pile : toute la vie du beacon (pas seulement depuis l'appairage), pour suivre son usure.
  const pile = courbePile(await requete<{ le: string; batterie_mv: number }>(
    `select le::text, batterie_mv from beacon_historique where mac = $1 and batterie_mv is not null order by le limit 100000`, [mac]));
  // Bouteilles précédentes portées par ce beacon (vendues ou libérées) : leur fiche garde leur historique.
  const precedentes = await requete<{ id: string; libelle: string | null; millesime: number | null; appaire_le: string; fin_le: string; fin_motif: string | null }>(
    `select bb.id, coalesce(coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle), bb.libelle) as libelle, bb.millesime, bb.appaire_le::text, bb.fin_le::text, bb.fin_motif
         from beacon_bouteille bb left join distributeur_vin dv on dv.id = bb.distributeur_vin_id left join cuvee cv on cv.id = dv.cuvee_id
        where bb.mac = $1 and bb.fin_le is not null order by bb.fin_le desc limit 100`, [mac]);
  const lieu = b.frigo ?? (b.entrepot ? `entrepôt de ${b.entrepot}` : null);

  return (
    <>
      <Entete titre={b.vin ? `${b.vin}${b.millesime ? ` ${b.millesime}` : ''}` : `Beacon ${macLisible(mac)}`}
        texte={`Historique de la bouteille ${b.appaire_le ? `depuis son appairage, le ${quand(b.appaire_le)}` : 'des 30 derniers jours (beacon libre)'} · beacon ${macLisible(mac)}${lieu ? ` · ${lieu}` : ''}`}>
        <Link className="btn fantome petit" href="/admin/super/frigos-ble">Frigos Bluetooth</Link>
      </Entete>

      <HistoriqueBeacon mac={mac} depuis={depuis} jusqua={null} alerteDetail={b.alerte_detail} />

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Pile du beacon</h2>
        <p className="petit discret" style={{ margin: 0 }}>Tension moyenne par heure, depuis que le site la garde. Une pile au lithium reste presque stable la plus grande partie de sa vie puis chute à la fin ; le froid du frigo la fait aussi baisser un peu, sans usure : regardez la tendance sur plusieurs semaines plutôt que d’un jour à l’autre.</p>
        {pile ? <>
          <p style={{ margin: 0 }}>Premier jour : <b>{volts(pile.premierJour)}</b> · dernier jour : <b>{volts(pile.dernierJour)}</b>
            {pile.fin - pile.debut >= 2 * 86_400_000 && <span className="discret"> · {pile.dernierJour <= pile.premierJour ? 'baisse' : 'hausse'} de {Math.abs(pile.premierJour - pile.dernierJour)} mV en {Math.round((pile.fin - pile.debut) / 86_400_000)} jours</span>}</p>
          <GraphiquePile c={pile} />
        </> : <p className="discret" style={{ margin: 0 }}>Pas encore de relevé : le site garde la tension de la pile depuis cette mise à jour, une valeur toutes les 15 minutes environ.</p>}
      </section>

      {precedentes.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Bouteilles précédentes de ce beacon</h2>
          <div className="tableau"><table>
            <thead><tr><th>Bouteille</th><th>Appairée</th><th>Sortie</th><th></th></tr></thead>
            <tbody>{precedentes.map((p) => (
              <tr key={p.id}>
                <td>{p.libelle ?? 'Vin inconnu'}{p.millesime ? ` ${p.millesime}` : ''}</td>
                <td className="petit">{quand(p.appaire_le)}</td>
                <td className="petit">{quand(p.fin_le)}{p.fin_motif ? ` · ${p.fin_motif}` : ''}</td>
                <td><Link className="btn fantome petit" href={`/admin/super/frigos-ble/bouteille/${encodeURIComponent(p.id)}`}>Historique</Link></td>
              </tr>))}</tbody>
          </table></div>
        </section>)}
    </>
  );
}
