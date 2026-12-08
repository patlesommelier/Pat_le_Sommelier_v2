// Frigos connectés — Bons : les bons de livraison (bouteilles entrées dans le frigo, regroupées) et les bons d'achat
// (bouteilles vendues : sorties du frigo depuis plus de 30 minutes), chacun en PDF ; puis les commandes passées à LVQNEP.
import Link from 'next/link';
import { exigerCave } from '@/lib/admin/garde-cave';
import { Entete } from '@/components/admin/Ui';
import { commandesFrigo, etatCommandeFrigo } from '@/lib/frigos/documents';
import { bonsFrigo, referenceBon } from '@/lib/frigos/mouvements';
import { euros, referenceCommande } from '@/lib/bon-commande';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

export default async function BonsFrigo({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerCave(resto);
  const [bons, commandes] = await Promise.all([bonsFrigo(resto), commandesFrigo(resto)]);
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
      <Entete titre="Bons de consignation et d’achat" />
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
      {commandes.length > 0 && (
        <section className="pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Commandes à LVQNEP</h2>
          <div className="carte-bo" style={{ padding: 0 }}><div className="tableau"><table>
            <thead><tr><th>N°</th><th>Date</th><th>État</th><th className="droite">Bouteilles</th><th className="droite">Montant HTVA</th><th /></tr></thead>
            <tbody>
              {commandes.map((c) => (
                <tr key={c.id} style={c.statut === 'annulee' ? { opacity: 0.55 } : undefined}>
                  <td><b>{referenceCommande({ numero: c.numero, date: new Date(c.cree_le) })}</b></td>
                  <td>{date(c.cree_le)}</td>
                  <td>{etatCommandeFrigo(c)}</td>
                  <td className="droite">{c.bouteilles}</td>
                  <td className="droite">{c.montant != null ? euros(c.montant) : '—'}</td>
                  <td className="droite"><Link href={`/admin/${resto}/commandes/${c.id}`} className="btn sec petit">Bon de commande (PDF)</Link></td>
                </tr>
              ))}
            </tbody>
          </table></div></div>
        </section>
      )}
    </>
  );
}
