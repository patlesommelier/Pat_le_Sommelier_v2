// Portail des producteurs — choisir son mot de passe (après le lien d'invitation ou « mot de passe oublié »).
import { redirect } from 'next/navigation';
import { changerMotDePasseProducteur } from '../actions';
import { Message } from '@/components/admin/Ui';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { compteConnecte } from '@/lib/comptes/comptes';

export default async function MotDePasseProducteur({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const u = await compteConnecte();
  if (!u) redirect('/producteurs');
  const { erreur } = await searchParams;
  return (
    <div className="bo"><EnteteBoutique compact producteurs />
    <div className="bo-connexion">
      <form action={changerMotDePasseProducteur} className="carte-bo sticker">
        <div className="lv-intro"><h1 className="lv-bellota">Votre mot de passe</h1><span className="discret">{u!.email}</span></div>
        <Message erreur={erreur} />
        <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required minLength={10} autoComplete="new-password" /><span className="aide">10 caractères au moins</span></div>
        <div className="champ"><label htmlFor="mdp2">Confirmer</label><input id="mdp2" name="mdp2" type="password" required autoComplete="new-password" /></div>
        <button type="submit" className="btn">Enregistrer et ouvrir le portail</button>
      </form>
    </div></div>
  );
}
