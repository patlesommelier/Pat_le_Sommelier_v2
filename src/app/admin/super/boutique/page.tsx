// Super-admin — boutique des particuliers (LVQNEP) : accès à valider, clients, demandes de commande.
import Link from 'next/link';
import { changerStatutDemande, deciderAccesBoutique, ecrireTextesMaintenant, numeroMembreBoutique, enregistrerTexteBoutique, reecrireTextesBoutique, supprimerClientBoutique } from '../boutique-actions';
import { BoutonSupprimer } from '@/components/admin/BoutonSupprimer';
import { lancerTextesBoutique } from '@/lib/boutique/textes';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete, Etat, Message } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { euros, referenceCommande } from '@/lib/bon-commande';
import { requete } from '@/lib/db';
import { googleClientId } from '@/lib/comptes/google';
import { STATUTS_DEMANDE, catalogueBoutique, demandes, type ClientBoutique } from '@/lib/boutique/donnees';

export const dynamic = 'force-dynamic';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' });

export default async function BoutiqueSuper({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  await exigerAdmin();
  const sp = await searchParams;
  const [clients, liste, catalogue] = await Promise.all([
    requete<ClientBoutique>(`select b.compte_id, c.email, b.nom, b.telephone, b.adresse, b.statut, b.cree_le::text, b.numero_membre, b.numero_demande from client_boutique b join compte c on c.id = b.compte_id
                              order by b.statut = 'attente' desc, b.cree_le desc`),
    demandes(), catalogueBoutique()]);
  const attente = clients.filter((c) => c.statut === 'attente'), autres = clients.filter((c) => c.statut !== 'attente');
  const enVente = catalogue.filter((v) => v.stock > 0).length;
  const sansTexte = catalogue.filter((v) => !v.texte).length;
  if (sansTexte) lancerTextesBoutique();
  return (
    <>
      <Entete titre="Boutique des particuliers" texte="Les particuliers s’inscrivent, vous validez leur accès, puis ils remplissent leur panier, approuvent leur bon de commande, et vous le validez. Le numéro de membre s’affiche sur la carte virtuelle du membre : noir et or du n° 1 au n° 10, mauve ensuite.">
        <Link href="/club" className="btn sec" target="_blank">Voir la boutique</Link>
      </Entete>
      <Message ok={sp.ok} erreur={sp.erreur} />
      {/* Connexion avec Google : la variable GOOGLE_CLIENT_ID est-elle lue par le serveur ? (fin de l'identifiant seulement) */}
      <p className="petit" style={{ margin: 0 }}>Connexion avec Google : {googleClientId()
        ? <><b>activée</b> <span className="discret">(identifiant …{googleClientId()!.replace('.apps.googleusercontent.com', '').slice(-6)}{googleClientId()!.endsWith('.apps.googleusercontent.com') ? '' : ' — attention : il devrait se terminer par .apps.googleusercontent.com'})</span></>
        : <b style={{ color: '#9b1c1c' }}>désactivée : la variable GOOGLE_CLIENT_ID n’est pas lue par le serveur</b>}</p>
      <p className="petit" style={{ margin: 0 }}>Catalogue : <b>{catalogue.length}</b> vin{catalogue.length > 1 ? 's' : ''} ({enVente} en stock). Un vin y figure s’il est coché « Particuliers » dans la <Link href="/admin/super/lvqnep">cave</Link> et qu’il a un prix public.</p>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Accès à valider {attente.length > 0 && <Etat type="attention">{attente.length}</Etat>}</h2>
        {!attente.length && <p className="discret" style={{ margin: 0 }}>Aucune demande d’accès en attente.</p>}
        {attente.map((c) => (
          <div key={c.compte_id} className="carte-bo ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span><b>{c.nom}</b> · {c.email}{c.telephone ? ` · ${c.telephone}` : ''}<span className="discret petit"> · demandé le {date(c.cree_le)}</span>{c.numero_demande && <b> · carte n° {c.numero_demande}</b>}</span>
            <span className="ligne-actions">
              <form action={deciderAccesBoutique.bind(null, c.compte_id, 'valide')}><button className="btn petit">Valider</button></form>
              <form action={deciderAccesBoutique.bind(null, c.compte_id, 'refuse')}><button className="btn fantome petit">Refuser</button></form>
              <BoutonSupprimer action={supprimerClientBoutique.bind(null, c.compte_id)} libelle="Supprimer" className="btn fantome petit"
                question={`Supprimer la demande et le compte de ${c.nom} (${c.email}) ? C’est définitif.`} />
            </span>
          </div>))}
      </section>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Commandes</h2>
        {!liste.length && <p className="discret" style={{ margin: 0 }}>Aucune commande pour l’instant. Une commande arrive ici quand le client a approuvé son bon de commande.</p>}
        {liste.map((k) => (
          <div key={k.id} className="carte-bo pile" style={{ gap: 8 }}>
            <div className="ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <span><b>{referenceCommande({ numero: k.numero, date: new Date(k.cree_le) })}</b> · {date(k.cree_le)} · <b>{k.client ?? k.email}</b> <span className="discret petit">{k.email}{k.telephone ? ` · ${k.telephone}` : ''}</span></span>
              <FormulaireAdmin action={changerStatutDemande.bind(null, k.id)} className="ligne-actions" style={{ alignItems: 'center' }}>
                <a href={`/club/commande/${k.id}/pdf`} target="_blank" className="btn fantome petit">Bon (PDF)</a>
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
        {liste.length > 0 && <p className="petit discret" style={{ margin: 0 }}>« Validée » : vous acceptez la commande. « Livrée » sort les bouteilles du stock de la cave. Les autres statuts ne changent pas le stock.</p>}
      </section>

      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Clients</h2>
        {!autres.length && <p className="discret" style={{ margin: 0 }}>Aucun client validé pour l’instant.</p>}
        {autres.length > 0 && (
          <div className="tableau" style={{ maxWidth: 900 }}><table>
            <thead><tr><th>Client</th><th>E-mail</th><th>Téléphone</th><th>N° de membre</th><th>Accès</th><th></th><th></th></tr></thead>
            <tbody>{autres.map((c) => (
              <tr key={c.compte_id}>
                <td><b>{c.nom}</b></td><td>{c.email}</td><td>{c.telephone ?? '—'}</td>
                <td><FormulaireAdmin action={numeroMembreBoutique.bind(null, c.compte_id)} className="ligne-actions" style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
                  <input name="numero" type="number" min={1} max={999} defaultValue={c.numero_membre ?? ''} style={{ width: 70 }} aria-label={`Numéro de membre de ${c.nom}`} />
                  <button className="btn fantome petit">OK</button></FormulaireAdmin>
                  {!c.numero_membre && c.numero_demande && <span className="petit discret">A scanné la carte n° {c.numero_demande}</span>}</td>
                <td>{c.statut === 'valide' ? 'Validé' : 'Refusé'}</td>
                <td className="droite"><form action={deciderAccesBoutique.bind(null, c.compte_id, c.statut === 'valide' ? 'refuse' : 'valide')}>
                  <button className="btn fantome petit">{c.statut === 'valide' ? 'Retirer l’accès' : 'Valider'}</button></form></td>
                <td className="droite"><BoutonSupprimer action={supprimerClientBoutique.bind(null, c.compte_id)} libelle="Supprimer le compte" className="btn fantome petit"
                  question={`Supprimer le compte de ${c.nom} (${c.email}) ? C’est définitif. Ses commandes déjà envoyées restent dans la liste.`} /></td>
              </tr>))}</tbody>
          </table></div>)}
      </section>
      <section className="pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Textes du catalogue</h2>
        <p className="petit discret" style={{ margin: 0 }}>Chaque vin du catalogue a un texte : repris d’un texte déjà écrit pour ce vin (frigo d’un restaurant), sinon écrit par Pat (modèle Fable), avec un mot sur le millésime.
          Pour lire ou corriger un texte, ouvrez le vin (son nom) : le texte est sur sa fiche, sous « Texte dans la boutique LVQNEP ». Un texte corrigé n’est plus jamais remplacé.
          {sansTexte > 0 && <b> {sansTexte} vin{sansTexte > 1 ? 's' : ''} sans texte : l’écriture se fait en arrière-plan, rechargez la page dans quelques minutes.</b>}</p>
        {sansTexte > 0 && <FormulaireAdmin action={ecrireTextesMaintenant}><button className="btn sec petit">Écrire les textes maintenant</button>
          <span className="petit discret"> Quatre vins d’abord (une à deux minutes) : le résultat, ou la raison d’un échec, s’affiche ; les autres suivent en arrière-plan.</span></FormulaireAdmin>}
        {catalogue.some((v) => v.texte && v.texte_auto) && <span><BoutonSupprimer action={reecrireTextesBoutique} libelle="Réécrire tous les textes automatiques" enCoursLibelle="Réécriture…" className="btn fantome petit"
          question="Effacer tous les textes écrits automatiquement et les faire réécrire ? Les textes corrigés à la main restent." /></span>}
        {!catalogue.length && <p className="discret" style={{ margin: 0 }}>Aucun vin au catalogue pour l’instant.</p>}
        {catalogue.length > 0 && (
          <div className="tableau" style={{ maxWidth: 900 }}><table>
            <thead><tr><th>Vin</th><th>Texte</th></tr></thead>
            <tbody>{catalogue.map((v) => (
              <tr key={v.id}>
                <td>{v.cuvee_id
                  ? <Link href={`/admin/super/vins/${encodeURIComponent(v.cuvee_id)}?${new URLSearchParams({ retour: '/admin/super/lvqnep' })}`}><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}</Link>
                  : <><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}</>}
                  <span className="discret petit"> · {v.producteur}</span></td>
                <td className="petit">{!v.texte ? 'pas encore de texte' : v.texte_auto ? 'automatique' : 'corrigé à la main'}
                  {!v.cuvee_id && <details><summary className="discret" style={{ cursor: 'pointer' }}>Corriger (vin pas encore relié à la base)</summary>
                    <FormulaireAdmin action={enregistrerTexteBoutique.bind(null, v.id)} className="pile" style={{ gap: 6, marginTop: 6 }}>
                      <textarea name="texte" rows={5} maxLength={1500} defaultValue={v.texte ?? ''} aria-label={`Texte : ${v.libelle}`} />
                      <span><button className="btn sec petit">Enregistrer ce texte</button></span>
                    </FormulaireAdmin></details>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
