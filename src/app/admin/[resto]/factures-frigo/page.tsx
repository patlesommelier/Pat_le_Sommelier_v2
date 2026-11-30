// Frigos connectés — Factures : la facture de chaque mois (bouteilles vendues pendant le mois, faite automatiquement le 1er
// du mois suivant), puis les factures jointes par Quid Vinum aux commandes passées à LVQNEP.
import { exigerCave } from '@/lib/admin/garde-cave';
import { Entete } from '@/components/admin/Ui';
import { commandesFrigo } from '@/lib/frigos/documents';
import { facturesFrigo, libelleMois } from '@/lib/frigos/mouvements';
import { euros, referenceCommande } from '@/lib/bon-commande';

const date = (d: string) => new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' });

export default async function FacturesFrigo({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerCave(resto);
  const [mensuelles, commandes] = await Promise.all([facturesFrigo(resto), commandesFrigo(resto)]);
  const jointes = commandes.filter((c) => c.facture_le);
  return (
    <>
      <Entete titre="Factures" />
      <p className="petit discret" style={{ margin: 0 }}>Chaque mois, les bouteilles vendues (sorties du frigo) sont facturées automatiquement, le 1er du mois suivant.</p>
      {!mensuelles.length && !jointes.length ? <p className="discret">Aucune facture pour l’instant.</p> : (
        <div className="carte-bo" style={{ padding: 0 }}><div className="tableau"><table>
          <thead><tr><th>N°</th><th>Période</th><th className="droite">Bouteilles</th><th className="droite">HTVA</th><th className="droite">TVAC</th><th /></tr></thead>
          <tbody>
            {mensuelles.map((f) => (
              <tr key={f.id}>
                <td><b>{f.numero}</b></td>
                <td>{libelleMois(f.mois)}</td>
                <td className="droite">{f.bouteilles}</td>
                <td className="droite">{euros(f.montant_ht)}</td>
                <td className="droite">{euros(f.montant_ht + Math.round(f.montant_ht * f.taux_tva) / 100)}</td>
                <td className="droite"><a href={`/admin/${resto}/frigos/facture/${f.id}`} target="_blank" rel="noopener" className="btn sec petit">Facture (PDF)</a></td>
              </tr>
            ))}
            {jointes.map((c) => (
              <tr key={c.id}>
                <td><b>{referenceCommande({ numero: c.numero, date: new Date(c.cree_le) })}</b></td>
                <td>Commande du {date(c.cree_le)}</td>
                <td className="droite">{c.bouteilles}</td>
                <td className="droite">{c.montant != null ? euros(c.montant) : '—'}</td>
                <td className="droite">—</td>
                <td className="droite"><a href={`/admin/${resto}/commandes/${c.id}/facture`} target="_blank" rel="noopener" className="btn sec petit">Facture (PDF)</a></td>
              </tr>
            ))}
          </tbody>
        </table></div></div>
      )}
    </>
  );
}
