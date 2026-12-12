// Boutique LVQNEP pour les particuliers. Selon la personne : connexion ; demande d'accès ; attente de validation ; catalogue
// (vins de LVQNEP proposés aux particuliers) avec ses demandes de commande.
import Link from 'next/link';
import { demanderAccesBoutique, motDePasseOublieBoutique, reglerPanierBoutique, seConnecterBoutique, seDeconnecterBoutique, validerPanierBoutique } from './actions';
import { Catalogue } from '@/components/boutique/Catalogue';
import { Message } from '@/components/admin/Ui';
import { catalogueBoutique, clientConnecte, demandes, libelleStatut, panierBoutique } from '@/lib/boutique/donnees';
import { referenceCommande } from '@/lib/bon-commande';
import { lancerTextesBoutique } from '@/lib/boutique/textes';
import { classer } from '@/lib/lvqnep/calculs';

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const jour = (d: string) => new Date(d).toLocaleDateString('fr-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' });
const Marque = () => <div><h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>Les Vins Qui N’Existent Pas</h1><span className="discret">La cave en ligne de LVQNEP, pour les particuliers</span></div>;

export default async function Boutique({ searchParams }: { searchParams: Promise<{ erreur?: string; info?: string; oubli?: string; email?: string }> }) {
  const sp = await searchParams;
  const { compte, client } = await clientConnecte();

  if (!compte) return (
    <div className="bo bo-connexion">
      <div className="carte-bo sticker">
        <Marque />
        <Message erreur={sp.erreur} ok={sp.info} />
        {sp.oubli ? (
          <form action={motDePasseOublieBoutique} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <button type="submit" className="btn">Recevoir un lien</button>
            <Link href="/boutique" className="discret">Revenir à la connexion</Link>
          </form>
        ) : (
          <form action={seConnecterBoutique} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required autoComplete="current-password" /></div>
            <button type="submit" className="btn">Se connecter</button>
            <Link href="/boutique?oubli=1" className="discret">Mot de passe oublié ?</Link>
          </form>
        )}
        <p className="discret" style={{ margin: 0, fontSize: 14 }}>Pas encore de compte ? <Link href="/boutique/inscription">Créer mon compte</Link></p>
      </div>
    </div>
  );

  const pied = <form action={seDeconnecterBoutique}><span className="petit discret">{compte.email} · </span><button className="btn fantome petit" style={{ paddingLeft: 0 }}>Se déconnecter</button></form>;

  // Compte connu (restaurant, App) qui n'a pas encore demandé l'accès à la boutique.
  if (!client) return (
    <div className="bo bo-connexion">
      <form action={demanderAccesBoutique} className="carte-bo sticker" style={{ maxWidth: 480 }}>
        <Marque />
        <Message erreur={sp.erreur} ok={sp.info} />
        <p style={{ margin: 0 }}>Vous êtes connecté avec <b>{compte.email}</b>. Pour voir le catalogue, demandez votre accès.</p>
        <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required autoComplete="name" /></div>
        <div className="champ"><label htmlFor="telephone">Téléphone (facultatif)</label><input id="telephone" name="telephone" type="tel" autoComplete="tel" /></div>
        <label className="petit" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" name="majeur" required style={{ marginTop: 3 }} /> <span>Je confirme avoir 18 ans ou plus.</span></label>
        <button type="submit" className="btn">Demander mon accès</button>
      </form>
    </div>
  );

  if (client.statut !== 'valide') return (
    <div className="bo bo-connexion">
      <div className="carte-bo sticker" style={{ maxWidth: 480 }}>
        <Marque />
        <Message erreur={sp.erreur} ok={sp.info} />
        {client.statut === 'attente'
          ? <p style={{ margin: 0 }}>Merci {client.nom}. Votre demande d’accès est bien reçue. Le catalogue s’ouvrira dès qu’elle sera validée ; vous recevrez un e-mail.</p>
          : <p style={{ margin: 0 }}>Votre demande d’accès n’a pas été acceptée. Écrivez-nous si vous pensez qu’il s’agit d’une erreur.</p>}
        {pied}
      </div>
    </div>
  );

  const [vins, mesDemandes, panier] = await Promise.all([catalogueBoutique(), demandes(compte.id), panierBoutique(compte.id)]);
  // Un vin du catalogue sans texte : il est repris ou écrit en arrière-plan, et apparaît à une prochaine visite.
  if (vins.some((v) => !v.texte)) lancerTextesBoutique();
  // Même classement que la cave de LVQNEP : ses catégories, puis ses sous-catégories.
  const groupes = classer(vins.map((v) => ({ ...v, cave_categorie: v.categorie, cave_rubrique: null as string | null })))
    .map((c) => ({ titre: c.nom, vins: c.rubriques.flatMap((r) => r.vins) })).filter((g) => g.vins.length);
  return (
    <div className="bo" style={{ minHeight: '100vh' }}>
      <main className="pile" style={{ gap: 18, maxWidth: 860, margin: '0 auto', padding: '28px 16px 40px' }}>
        <header style={{ display: 'flex', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Marque />{pied}
        </header>
        <Message erreur={sp.erreur} ok={sp.info} />
        {groupes.length ? <Catalogue groupes={groupes} panier={panier} regler={reglerPanierBoutique} valider={validerPanierBoutique} />
          : <p className="discret">Le catalogue est vide pour l’instant. Revenez bientôt.</p>}
        {mesDemandes.length > 0 && (
          <section className="pile" style={{ gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Mes commandes</h2>
            {mesDemandes.map((k) => (
              <div key={k.id} className="carte-bo pile" style={{ gap: 6, padding: '12px 16px' }}>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <b>Commande {referenceCommande({ numero: k.numero, date: new Date(k.cree_le) })} · {jour(k.cree_le)}</b><span>{libelleStatut(k.statut)} · <b>{euros(k.total)}</b></span></div>
                <ul className="petit" style={{ margin: 0, paddingLeft: 18 }}>{k.lignes.map((l, i) => <li key={i}>{l.quantite} × {l.libelle} · {euros(l.prix)}</li>)}</ul>
                <span className="ligne-actions">
                  {k.statut === 'brouillon' && <Link href={`/boutique/commande/${k.id}`} className="btn petit">Relire et approuver</Link>}
                  <a href={`/boutique/commande/${k.id}/pdf`} target="_blank" className="btn fantome petit">Bon de commande (PDF)</a>
                </span>
              </div>))}
          </section>
        )}
      </main>
    </div>
  );
}
