// Boutique LVQNEP — le bon de commande né du panier : le client le relit, l'approuve, et il part chez LVQNEP.
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { approuverCommandeBoutique, modifierPanierBoutique } from '../../actions';
import { Message } from '@/components/admin/Ui';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';
import { referenceCommande } from '@/lib/bon-commande';
import { clientConnecte, demande, libelleStatut } from '@/lib/boutique/donnees';

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

export default async function CommandeBoutique({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  const { compte, client } = await clientConnecte();
  if (!compte || client?.statut !== 'valide') redirect('/boutique');
  const k = await demande(id, compte!.id);
  if (!k) notFound();
  const ref = referenceCommande({ numero: k.numero, date: new Date(k.cree_le) });
  const bouteilles = k.lignes.reduce((n, l) => n + l.quantite, 0);
  return (
    <div className="bo"><EnteteBoutique email={compte!.email} compact />
      <main className="pile lv-page" style={{ gap: 16, maxWidth: 800 }}>
        <header className="pile" style={{ gap: 6, alignItems: 'center' }}><TitreSection>Bon de commande {ref}</TitreSection>
          <span className="discret">{k.statut === 'brouillon' ? 'À relire et à approuver avant l’envoi à LVQNEP' : libelleStatut(k.statut)}</span></header>
        <Message erreur={(await searchParams).erreur} />
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <div className="tableau"><table>
            <thead><tr><th>Vin</th><th className="droite">Bouteilles</th><th className="droite">Prix TVAC</th><th className="droite">Total TVAC</th></tr></thead>
            <tbody>{k.lignes.map((l, i) => <tr key={i}><td>{l.libelle}</td><td className="droite">{l.quantite}</td><td className="droite">{euros(l.prix)}</td><td className="droite"><b>{euros(l.prix * l.quantite)}</b></td></tr>)}</tbody>
          </table></div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
            <a href={`/boutique/commande/${k.id}/pdf`} target="_blank" className="btn sec">Voir le bon de commande (PDF)</a>
            <span><span className="discret">{bouteilles} bouteille{bouteilles > 1 ? 's' : ''} · </span><b style={{ fontSize: 20 }}>{euros(k.total)}</b> <span className="discret">TVAC</span></span>
          </div>
        </section>
        {k.statut === 'brouillon' ? (
          <>
            <form action={approuverCommandeBoutique.bind(null, k.id)} className="carte-bo pile" style={{ gap: 12 }}>
              <div className="champ" style={{ margin: 0 }}><label htmlFor="adresse">Votre adresse (facultatif)</label>
                <textarea id="adresse" name="adresse" rows={2} maxLength={300} defaultValue={client!.adresse ?? ''} placeholder="Pour une livraison, ou pour la facture" /></div>
              <div className="champ" style={{ margin: 0 }}><label htmlFor="message">Un mot pour nous (facultatif)</label>
                <textarea id="message" name="message" rows={2} maxLength={1000} placeholder="Retrait, livraison, question…" /></div>
              <span className="petit discret">En approuvant, vous envoyez ce bon de commande à LVQNEP, qui le valide. Rien n’est payé en ligne : nous vous écrivons ensuite pour la disponibilité, la remise des bouteilles et le paiement.</span>
              <span><button className="btn">Approuver et envoyer à LVQNEP</button></span>
            </form>
            <form action={modifierPanierBoutique.bind(null, k.id)}><button className="btn fantome" style={{ paddingLeft: 0 }}>← Modifier mon panier</button></form>
          </>
        ) : <Link href="/boutique" className="btn fantome" style={{ paddingLeft: 0, alignSelf: 'flex-start' }}>← Retour au catalogue</Link>}
      </main>
    </div>
  );
}
