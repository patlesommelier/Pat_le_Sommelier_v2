// Super-admin — fiche d'une bouteille à beacon : son historique de son appairage à sa sortie (vente, libération), gardé même
// quand le beacon porte une autre bouteille.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Entete } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { macLisible } from '@/lib/frigos/ble';
import { HistoriqueBeacon, quand } from '../../historique';

export const dynamic = 'force-dynamic';

export default async function FicheBouteille({ params }: { params: Promise<{ id: string }> }) {
  await exigerAdmin();
  const id = decodeURIComponent((await params).id);
  const [f] = await requete<{ mac: string; libelle: string | null; millesime: number | null; appaire_le: string; fin_le: string | null; fin_motif: string | null }>(
    `select bb.mac, coalesce(coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle), bb.libelle) as libelle, bb.millesime, bb.appaire_le::text, bb.fin_le::text, bb.fin_motif
       from beacon_bouteille bb left join distributeur_vin dv on dv.id = bb.distributeur_vin_id left join cuvee cv on cv.id = dv.cuvee_id where bb.id = $1`, [id]);
  if (!f) notFound();
  return (
    <>
      <Entete titre={`${f.libelle ?? 'Vin inconnu'}${f.millesime ? ` ${f.millesime}` : ''}`}
        texte={`Bouteille appairée le ${quand(f.appaire_le)}${f.fin_le ? `, sortie le ${quand(f.fin_le)}${f.fin_motif ? ` (${f.fin_motif})` : ''}` : ' · toujours suivie'} · beacon ${macLisible(f.mac)}`}>
        <Link className="btn fantome petit" href={`/admin/super/frigos-ble/${f.mac}`}>Beacon</Link>
        <Link className="btn fantome petit" href="/admin/super/frigos-ble">Frigos Bluetooth</Link>
      </Entete>
      <HistoriqueBeacon mac={f.mac} depuis={f.appaire_le} jusqua={f.fin_le} />
    </>
  );
}
