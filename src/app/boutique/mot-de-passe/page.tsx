// Boutique LVQNEP — nouveau mot de passe (après le lien reçu par e-mail).
import { redirect } from 'next/navigation';
import { changerMotDePasseBoutique } from '../actions';
import { Message } from '@/components/admin/Ui';
import { compteConnecte } from '@/lib/comptes/comptes';
import { EnteteBoutique } from '@/components/boutique/Entete';

export default async function MotDePasse({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const u = await compteConnecte();
  if (!u) redirect('/boutique');
  const { erreur } = await searchParams;
  return (
    <div className="bo"><EnteteBoutique compact />
    <div className="bo-connexion">
      <form action={changerMotDePasseBoutique} className="carte-bo sticker">
        <div className="lv-intro"><h1 className="lv-bellota">Mon mot de passe</h1><span className="discret">{u!.email}</span></div>
        <Message erreur={erreur} />
        <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required minLength={10} autoComplete="new-password" /><span className="aide">10 caractères au moins</span></div>
        <div className="champ"><label htmlFor="mdp2">Confirmer</label><input id="mdp2" name="mdp2" type="password" required autoComplete="new-password" /></div>
        <button type="submit" className="btn">Enregistrer</button>
      </form>
    </div></div>
  );
}
