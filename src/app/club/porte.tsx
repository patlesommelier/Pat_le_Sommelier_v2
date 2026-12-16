// Porte du club LVQNEP : selon la personne, connexion, demande d'accès ou attente de validation. Une page du club
// l'appelle d'abord ; seul un membre validé passe.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { demanderAccesBoutique, motDePasseOublieBoutique, seConnecterBoutique } from './actions';
import { CarteMembre } from '@/components/boutique/CarteMembre';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { IntroCarte } from '@/components/boutique/IntroCarte';
import { Message } from '@/components/admin/Ui';
import { clientConnecte } from '@/lib/boutique/donnees';

export type ParamsClub = { erreur?: string; info?: string; oubli?: string; email?: string; carte?: string };
type Compte = NonNullable<Awaited<ReturnType<typeof clientConnecte>>['compte']>;
type Client = NonNullable<Awaited<ReturnType<typeof clientConnecte>>['client']>;

const Intro = ({ titre }: { titre: string }) => <div className="lv-intro"><h1 className="lv-bellota">{titre}</h1></div>;

/** Le membre validé, ou l'écran à montrer à la place de la page demandée. */
export async function porteClub(sp: ParamsClub): Promise<{ ok: false; ecran: ReactNode } | { ok: true; compte: Compte; client: Client }> {
  const { compte, client } = await clientConnecte();
  if (!compte) return { ok: false, ecran: (
    <div className="bo"><EnteteBoutique />
    {sp.carte && <IntroCarte><CarteMembre nom="Bienvenue" /></IntroCarte>}
    <div className="bo-connexion">
      <div className="carte-bo sticker">
        <Intro titre="Espace membres" />
        <Message erreur={sp.erreur} ok={sp.info} />
        {sp.oubli ? (
          <form action={motDePasseOublieBoutique} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <button type="submit" className="btn">Recevoir un lien</button>
            <Link href="/club" className="discret">Revenir à la connexion</Link>
          </form>
        ) : (
          <form action={seConnecterBoutique} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required autoComplete="current-password" /></div>
            <button type="submit" className="btn">Se connecter</button>
            <Link href="/club?oubli=1" className="discret">Mot de passe oublié ?</Link>
          </form>
        )}
        <p className="discret" style={{ margin: 0, fontSize: 14 }}>Pas encore membre ? <Link href="/club/inscription">Demander l’accès</Link></p>
      </div>
    </div></div>
  ) };


  // Compte connu (restaurant, App) qui n'a pas encore demandé l'accès à la boutique.
  if (!client) return { ok: false, ecran: (
    <div className="bo"><EnteteBoutique email={compte.email} />
    <div className="bo-connexion">
      <form action={demanderAccesBoutique} className="carte-bo sticker" style={{ maxWidth: 480 }}>
        <Intro titre="Demander l’accès" />
        <Message erreur={sp.erreur} ok={sp.info} />
        <p style={{ margin: 0 }}>Vous êtes connecté avec <b>{compte.email}</b>. Pour entrer dans le club, demandez votre accès.</p>
        <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required autoComplete="name" /></div>
        <div className="champ"><label htmlFor="telephone">Téléphone (facultatif)</label><input id="telephone" name="telephone" type="tel" autoComplete="tel" /></div>
        <label className="petit" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" name="majeur" required style={{ marginTop: 3 }} /> <span>Je confirme avoir 18 ans ou plus.</span></label>
        <button type="submit" className="btn">Demander mon accès</button>
      </form>
    </div></div>
  ) };

  if (client.statut !== 'valide') return { ok: false, ecran: (
    <div className="bo"><EnteteBoutique email={compte.email} />
    <div className="bo-connexion">
      <div className="carte-bo sticker" style={{ maxWidth: 480 }}>
        <Intro titre={client.statut === 'attente' ? 'Demande reçue' : 'Accès refusé'} />
        <Message erreur={sp.erreur} ok={sp.info} />
        {client.statut === 'attente'
          ? <p style={{ margin: 0 }}>Merci {client.nom}. Votre demande d’accès est bien reçue. Le club s’ouvrira dès qu’elle sera validée ; vous recevrez un e-mail.</p>
          : <p style={{ margin: 0 }}>Votre demande d’accès n’a pas été acceptée. Écrivez-nous si vous pensez qu’il s’agit d’une erreur.</p>}
      </div>
    </div></div>
  ) };

  return { ok: true, compte, client };
}
