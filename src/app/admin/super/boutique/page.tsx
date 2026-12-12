// Super-admin — boutique des particuliers (LVQNEP) : accès à valider, clients, demandes de commande.
import Link from 'next/link';
import { changerStatutDemande, deciderAccesBoutique } from '../boutique-actions';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete, Etat } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { euros } from '@/lib/bon-commande';
import { requete } from '@/lib/db';
import { STATUTS_DEMANDE, catalogueBoutique, demandes, type ClientBoutique } from '@/lib/boutique/donnees';

export const dynamic = 'force-dynamic';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' });

export default async function BoutiqueSuper() {
  await exigerAdmin();
  const [clients, liste, catalogue] = await Promise.all([
    requete<ClientBoutique>(`select b.compte_id, c.email, b.nom, b.telephone, b.adresse, b.statut, b.cree_le::text from client_boutique b join compte c on c.id = b.compte_id
                              order by b.statut = 'attente' desc, b.cree_le desc`),
    demandes(), catalogueBoutique()]);
  const attente = clients.filter((c) => c.statut === 'attente'), autres = clients.filter((c) => c.statut !== 'attente');
  const enVente = catalogue.filter((v) => v.stock > 0).length;
  return (
    <>
      <Entete titre="Boutique des particuliers" texte="Les particuliers s’inscrivent, vous validez leur accès, puis ils voient le catalogue et envoient des demandes de commande.">
        <Link href="/boutique" className="btn sec" target="_blank">Voir la boutique</Link>
      </Entete>
      <p className="petit" style={{ margin: 0 }}>Catalogue : <b>{catalogue.length}</b> vin{catalogue.length > 1 ? 's' : ''} ({enVente} en stock). Un vin y figure s’il est coché « Particuliers » dans la <Link href="/admin/super/lvqnep">cave</Link> et qu’il a un prix public.</p>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Accès à valider {attente.length > 0 && <Etat type="attention">{attente.length}</Etat>}</h2>
        {!attente.length && <p className="discret" style={{ margin: 0 }}>Aucune demande d’accès en attente.</p>}
        {attente.map((c) => (
          <div key={c.compte_id} className="carte-bo ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span><b>{c.nom}</b> · {c.email}{c.telephone ? ` · ${c.telephone}` : ''}<span className="discret petit"> · demandé le {date(c.cree_le)}</span></span>
            <span className="ligne-actions">
              <FormulaireAdmin action={deciderAccesBoutique.bind(null, c.compte_id, 'valide')}><button className="btn petit">Valider</button></FormulaireAdmin>
              <FormulaireAdmin action={deciderAccesBoutique.bind(null, c.compte_id, 'refuse')}><button className="btn fantome petit">Refuser</button></FormulaireAdmin>
            </span>
          </div>))}
      </section>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Demandes de commande</h2>
        {!liste.length && <p className="discret" style={{ margin: 0 }}>Aucune demande pour l’instant.</p>}
        {liste.map((k) => (
          <div key={k.id} className="carte-bo pile" style={{ gap: 8 }}>
            <div className="ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <span><b>N° {k.numero}</b> · {date(k.cree_le)} · <b>{k.client ?? k.email}</b> <span className="discret petit">{k.email}{k.telephone ? ` · ${k.telephone}` : ''}</span></span>
              <FormulaireAdmin action={changerStatutDemande.bind(null, k.id)} className="ligne-actions" style={{ alignItems: 'center' }}>
                <b>{euros(k.total)}</b>
                <select name="statut" defaultValue={k.statut} aria-label={`Statut de la demande ${k.numero}`}>
                  {Object.entries(STATUTS_DEMANDE).map(([s, libelle]) => <option key={s} value={s}>{libelle}</option>)}
                </select>
                <button className="btn fantome petit">Enregistrer</button>
              </FormulaireAdmin>
            </div>
            <ul className="petit" style={{ margin: 0, paddingLeft: 18 }}>{k.lignes.map((l, i) => <li key={i}>{l.quantite} × {l.libelle} · {euros(l.prix)}</li>)}</ul>
            {k.message && <p className="petit" style={{ margin: 0 }}><span className="discret">Message :</span> {k.message}</p>}
          </div>))}
        {liste.length > 0 && <p className="petit discret" style={{ margin: 0 }}>« Livrée » sort les bouteilles du stock de la cave. Les autres statuts ne changent pas le stock.</p>}
      </section>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Clients</h2>
        {!autres.length && <p className="discret" style={{ margin: 0 }}>Aucun client validé pour l’instant.</p>}
        {autres.length > 0 && (
          <div className="tableau" style={{ maxWidth: 900 }}><table>
            <thead><tr><th>Client</th><th>E-mail</th><th>Téléphone</th><th>Accès</th><th></th></tr></thead>
            <tbody>{autres.map((c) => (
              <tr key={c.compte_id}>
                <td><b>{c.nom}</b></td><td>{c.email}</td><td>{c.telephone ?? '—'}</td>
                <td>{c.statut === 'valide' ? 'Validé' : 'Refusé'}</td>
                <td className="droite"><FormulaireAdmin action={deciderAccesBoutique.bind(null, c.compte_id, c.statut === 'valide' ? 'refuse' : 'valide')}>
                  <button className="btn fantome petit">{c.statut === 'valide' ? 'Retirer l’accès' : 'Valider'}</button></FormulaireAdmin></td>
              </tr>))}</tbody>
          </table></div>)}
      </section>
    </>
  );
}
