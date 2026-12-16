// Mes coordonnées : le membre corrige son nom, son téléphone et son adresse de livraison ; sa carte de membre virtuelle
// est sur la même page.
import Link from 'next/link';
import { enregistrerCoordonnees } from '../actions';
import { porteClub, type ParamsClub } from '../porte';
import { CarteMembre } from '@/components/boutique/CarteMembre';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';
import { Message } from '@/components/admin/Ui';

export default async function Coordonnees({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const sp = await searchParams;
  const p = await porteClub(sp);
  if (!p.ok) return p.ecran;
  const { compte, client } = p;
  const n = client.numero_membre;
  return (
    <div className="bo"><EnteteBoutique email={compte.email} actif="coordonnees" />
      <main className="pile lv-page lv-texte" style={{ gap: 26 }}>
        <TitreSection>Mes coordonnées</TitreSection>
        <Message erreur={sp.erreur} ok={sp.info} />
        <section className="pile" style={{ gap: 14, alignItems: 'center' }}>
          {n ? <CarteMembre nom={client.nom} numero={n} />
            : <p style={{ textAlign: 'center' }}>Votre carte de membre n’est pas encore prête. Elle apparaîtra ici dès que votre numéro sera attribué.</p>}
        </section>
        <form action={enregistrerCoordonnees} className="carte-bo pile" style={{ gap: 14 }}>
          <div className="champ"><label htmlFor="nom">Prénom et nom</label><input id="nom" name="nom" required maxLength={120} autoComplete="name" defaultValue={client.nom} />
            <span className="aide">C’est le nom écrit sur votre carte.</span></div>
          <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" value={compte.email} readOnly disabled /></div>
          <div className="champ"><label htmlFor="telephone">Téléphone</label><input id="telephone" name="telephone" type="tel" maxLength={40} autoComplete="tel" defaultValue={client.telephone ?? ''} /></div>
          <div className="champ"><label htmlFor="adresse">Adresse de livraison</label><textarea id="adresse" name="adresse" rows={3} maxLength={300} autoComplete="street-address" defaultValue={client.adresse ?? ''} /></div>
          <span className="ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <button type="submit" className="btn">Enregistrer</button>
            <Link href="/club/mot-de-passe" className="discret">Changer mon mot de passe</Link>
          </span>
        </form>
      </main>
    </div>
  );
}
