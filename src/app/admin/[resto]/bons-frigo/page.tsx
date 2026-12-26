// Frigos connectés — Bons : les bons de livraison (bouteilles entrées dans le frigo, regroupées) et les bons d'achat
// (bouteilles vendues : sorties du frigo depuis plus de 30 minutes), chacun en PDF ; puis les factures mensuelles du frigo.
// Les commandes passées à LVQNEP (et leurs factures) restent dans « Commandes », avec les autres distributeurs.
import { exigerFrigos } from '@/lib/admin/garde-cave';
import { Entete } from '@/components/admin/Ui';
import { bonsFrigo, facturesFrigo, libelleMois, referenceBon } from '@/lib/frigos/mouvements';
import { euros } from '@/lib/bon-commande';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

export default async function BonsFrigo({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerFrigos(resto);
  const [bons, factures] = await Promise.all([bonsFrigo(resto), facturesFrigo(resto)]);
  const tableau = (type: 'livraison' | 'achat') => {
    const liste = bons.filter((b) => b.type === type);
    if (!liste.length) return <p className="discret" style={{ margin: 0 }}>{type === 'livraison' ? 'Aucun bon de consignation pour l’instant.' : 'Aucune bouteille vendue pour l’instant.'}</p>;
    return (
      <div className="carte-bo" style={{ padding: 0 }}><div className="tableau"><table>
        <thead><tr><th>N°</th><th>Date</th><th className="droite">Bouteilles</th><th className="droite">{type === 'livraison' ? 'Valeur HTVA' : 'Montant HTVA'}</th><th /></tr></thead>
        <tbody>
          {liste.map((b) => (
            <tr key={b.id}>
              <td><b>{referenceBon(b)}</b></td>
              <td>{date(b.cree_le)}</td>
              <td className="droite">{b.bouteilles}</td>
              <td className="droite">{b.montant != null ? euros(b.montant) : '—'}</td>
              <td className="droite"><a href={`/admin/${resto}/frigos/bon/${b.id}`} target="_blank" rel="noopener" className="btn sec petit">{type === 'livraison' ? 'Bon de consignation' : 'Bon d’achat'} (PDF)</a></td>
            </tr>
          ))}
        </tbody>
      </table></div></div>
    );
  };
  return (
    <>
      <Entete titre="Bons et factures" />
      <section className="pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Bons de consignation</h2>
        <p className="petit discret" style={{ margin: 0 }}>Les bouteilles posées dans le frigo, regroupées sur un bon une fois l’arrivée finie (10 minutes sans nouvelle bouteille).</p>
        {tableau('livraison')}
      </section>
      <section className="pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Bons d’achat</h2>
        <p className="petit discret" style={{ margin: 0 }}>Les bouteilles vendues : sorties du frigo depuis plus de 30 minutes, au prix d’achat convenu. Elles sont facturées à la fin du mois.</p>
        {tableau('achat')}
      </section>
      <section className="pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Factures</h2>
        <p className="petit discret" style={{ margin: 0 }}>Chaque mois, les bouteilles vendues (sorties du frigo) sont facturées automatiquement, le 1er du mois suivant.</p>
        {!factures.length ? <p className="discret" style={{ margin: 0 }}>Aucune facture pour l’instant.</p> : (
          <div className="carte-bo" style={{ padding: 0 }}><div className="tableau"><table>
            <thead><tr><th>N°</th><th>Période</th><th className="droite">Bouteilles</th><th className="droite">HTVA</th><th className="droite">TVAC</th><th /></tr></thead>
            <tbody>
              {factures.map((f) => (
                <tr key={f.id}>
                  <td><b>{f.numero}</b></td>
                  <td>{libelleMois(f.mois)}</td>
                  <td className="droite">{f.bouteilles}</td>
                  <td className="droite">{euros(f.montant_ht)}</td>
                  <td className="droite">{euros(f.montant_ht + Math.round(f.montant_ht * f.taux_tva) / 100)}</td>
                  <td className="droite"><a href={`/admin/${resto}/frigos/facture/${f.id}`} target="_blank" rel="noopener" className="btn sec petit">Facture (PDF)</a></td>
                </tr>
              ))}
            </tbody>
          </table></div></div>
        )}
      </section>
    </>
  );
}
