// Boutique LVQNEP — inscription d'un particulier : son compte et sa demande d'accès, que Pat valide.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connecterAvecGoogle, sInscrireBoutique } from '../actions';
import { BoutonGoogle } from '@/components/boutique/BoutonGoogle';
import { googleClientId } from '@/lib/comptes/google';
import { Message } from '@/components/admin/Ui';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { clientConnecte } from '@/lib/boutique/donnees';

export default async function Inscription({ searchParams }: { searchParams: Promise<{ erreur?: string; nom?: string; email?: string }> }) {
  if ((await clientConnecte()).compte) redirect('/club');
  const sp = await searchParams;
  return (
    <div className="bo"><EnteteBoutique compact />
    <div className="bo-connexion">
      <form action={sInscrireBoutique} className="carte-bo sticker" style={{ maxWidth: 480 }}>
        <div className="lv-intro"><h1 className="lv-bellota">Créer mon compte</h1></div>
        <Message erreur={sp.erreur} />
        {googleClientId() && <><BoutonGoogle clientId={googleClientId()!} connecter={connecterAvecGoogle.bind(null, null)} texte="signup_with" />
          <div className="petit discret" style={{ textAlign: 'center' }}>ou</div></>}
        <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required autoComplete="name" defaultValue={sp.nom} /></div>
        <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
        <div className="champ"><label htmlFor="telephone">Téléphone (facultatif)</label><input id="telephone" name="telephone" type="tel" autoComplete="tel" /></div>
        <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required minLength={10} autoComplete="new-password" /><span className="aide">10 caractères au moins</span></div>
        <div className="champ"><label htmlFor="mdp2">Confirmer le mot de passe</label><input id="mdp2" name="mdp2" type="password" required autoComplete="new-password" /></div>
        <label className="petit" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" name="majeur" required style={{ marginTop: 3 }} /> <span>Je confirme avoir 18 ans ou plus.</span></label>
        <button type="submit" className="btn">Demander mon accès</button>
        <p className="discret" style={{ margin: 0, fontSize: 14 }}>Votre accès au catalogue est ouvert après validation de votre demande. <Link href="/club">J’ai déjà un compte</Link></p>
      </form>
    </div></div>
  );
}
