// Carte de membre virtuelle : la même que la carte NFC, avec le nom et le numéro du membre.
import { porteClub, type ParamsClub } from '../porte';
import { CarteMembre } from '@/components/boutique/CarteMembre';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';

export default async function Carte({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const p = await porteClub(await searchParams);
  if (!p.ok) return p.ecran;
  const n = p.client.numero_membre;
  return (
    <div className="bo"><EnteteBoutique email={p.compte.email} actif="carte" />
      <main className="pile lv-page lv-texte" style={{ gap: 26, alignItems: 'center' }}>
        <TitreSection>Ma carte de membre</TitreSection>
        {n ? <CarteMembre nom={p.client.nom} numero={n} />
          : <p style={{ textAlign: 'center' }}>Votre carte n’est pas encore prête. Elle apparaîtra ici dès que votre numéro de membre sera attribué.</p>}
      </main>
    </div>
  );
}
