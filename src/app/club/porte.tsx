// Porte du club LVQNEP : selon la personne, connexion, demande d'accès ou attente de validation. Une page du club
// l'appelle d'abord ; seul un membre validé passe.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { connecterAvecGoogle, demanderAccesBoutique, motDePasseOublieBoutique, sInscrireBoutique, seConnecterBoutique } from './actions';
import { BoutonGoogle } from '@/components/boutique/BoutonGoogle';
import { googleClientId } from '@/lib/comptes/google';
import { CarteMembre } from '@/components/boutique/CarteMembre';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { IntroCarte } from '@/components/boutique/IntroCarte';
import { Message } from '@/components/admin/Ui';
import { clientConnecte } from '@/lib/boutique/donnees';
import { requete } from '@/lib/db';
import { carteLibre, numeroScanne, parScan, type ParamsScan } from '@/lib/boutique/cartes';
import { numeroCarte } from '@/components/boutique/CarteMembre';

export type ParamsClub = ParamsScan & { erreur?: string; info?: string; oubli?: string; email?: string; nom?: string };
type Compte = NonNullable<Awaited<ReturnType<typeof clientConnecte>>['compte']>;
type Client = NonNullable<Awaited<ReturnType<typeof clientConnecte>>['client']>;

/** « Se connecter avec Google » (si l'identifiant client Google est réglé), puis « ou » avant le formulaire e-mail. */
function Google({ carte, texte, oneTap }: { carte: number | null; texte?: 'signin_with' | 'continue_with'; oneTap?: boolean }) {
  const client = googleClientId();
  if (!client) return null;
  return <>
    <BoutonGoogle clientId={client} connecter={connecterAvecGoogle.bind(null, carte)} texte={texte} oneTap={oneTap} />
    <div className="petit discret" style={{ textAlign: 'center' }}>ou</div>
  </>;
}

const Intro = ({ titre }: { titre: string }) => <div className="lv-intro"><h1 className="lv-bellota">{titre}</h1></div>;

/** Le membre validé, ou l'écran à montrer à la place de la page demandée. */
export async function porteClub(sp: ParamsClub): Promise<{ ok: false; ecran: ReactNode } | { ok: true; compte: Compte; client: Client }> {
  const { compte, client } = await clientConnecte();
  // Carte scannée : son numéro, et s'il est encore libre (aucun membre ne l'a). Le numéro se devine : il ne donne jamais accès,
  // il est seulement noté avec la demande d'accès, et devient celui du membre quand Pat valide.
  const n = numeroScanne(sp);
  const libre = n != null && await carteLibre(n);
  const cache = libre ? <input type="hidden" name="n" value={n!} /> : null;
  if (!compte && libre) return { ok: false, ecran: <DemanderCarte n={n!} sp={sp} cache={cache} /> };
  // Membre connecté sans numéro qui scanne une carte libre : la carte est notée, Pat la lui attribue.
  if (compte && client && libre && !client.numero_membre && client.numero_demande !== n) {
    await requete('update client_boutique set numero_demande = $2 where compte_id = $1', [compte.id, n]);
    client.numero_demande = n;
  }
  // Carte déjà attribuée, personne pas encore connectée : la carte montre le prénom du membre (jamais son nom de famille ni son
  // e-mail, le numéro se devine) ; la connexion reste demandée.
  const [titulaire] = !compte && n != null && !libre
    ? await requete<{ nom: string }>(`select nom from client_boutique where numero_membre = $1 and statut = 'valide'`, [n]) : [];
  const prenom = titulaire?.nom.trim().split(/\s+/)[0] || 'Bienvenue';
  if (!compte) return { ok: false, ecran: (
    <div className="bo">{parScan(sp) && <IntroCarte><CarteMembre nom={prenom} numero={n} /></IntroCarte>}
    <EnteteBoutique />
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
            <Google carte={libre ? n : null} oneTap={parScan(sp)} />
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
        {cache}
        <Intro titre="Demander l’accès" />
        <Message erreur={sp.erreur} ok={sp.info} />
        <p style={{ margin: 0 }}>Vous êtes connecté avec <b>{compte.email}</b>. Pour entrer dans le club, demandez votre accès.</p>
        <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required autoComplete="name" defaultValue={typeof sp.nom === 'string' ? sp.nom : undefined} /></div>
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

/** Carte libre scannée, personne connectée : créer son compte et demander l'accès (Pat valide), ou se connecter à son compte. */
function DemanderCarte({ n, sp, cache }: { n: number; sp: ParamsClub; cache: ReactNode }) {
  const val = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return (
    <div className="bo">{!sp.erreur && <IntroCarte><CarteMembre nom="Bienvenue" numero={n} /></IntroCarte>}
    <EnteteBoutique compact />
    <div className="bo-connexion">
      <div className="pile" style={{ gap: 18, maxWidth: 480, width: '100%' }}>
        <form action={sInscrireBoutique} className="carte-bo sticker pile">
          <Intro titre={`Carte de membre n° ${numeroCarte(n)}`} />
          <Message erreur={sp.erreur} ok={sp.info} />
          <Google carte={n} texte="continue_with" oneTap />
          {cache}
          <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required maxLength={120} autoComplete="name" defaultValue={val(sp.nom)} /><span className="aide">Le nom écrit sur votre carte.</span></div>
          <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={val(sp.email)} /></div>
          <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required minLength={10} autoComplete="new-password" /><span className="aide">10 caractères au moins</span></div>
          <div className="champ"><label htmlFor="mdp2">Confirmer le mot de passe</label><input id="mdp2" name="mdp2" type="password" required autoComplete="new-password" /></div>
          <label className="petit" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" name="majeur" required style={{ marginTop: 3 }} /> <span>Je confirme avoir 18 ans ou plus.</span></label>
          <button type="submit" className="btn">Activer ma carte</button>
        </form>
        <form action={seConnecterBoutique} className="carte-bo pile">
          <p style={{ margin: 0 }}><b>Déjà membre ?</b> Associez cette carte à votre compte.</p>
          <Google carte={n} />
          {cache}
          <div className="champ"><label htmlFor="email2">Adresse e-mail</label><input id="email2" name="email" type="email" required autoComplete="email" /></div>
          <div className="champ"><label htmlFor="mdp3">Mot de passe</label><input id="mdp3" name="mdp" type="password" required autoComplete="current-password" /></div>
          <button type="submit" className="btn sec">Se connecter</button>
        </form>
      </div>
    </div></div>
  );
}
