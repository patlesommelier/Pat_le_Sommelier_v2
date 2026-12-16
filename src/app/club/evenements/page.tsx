// Événements du club LVQNEP : rien n'est prévu pour l'instant.
import { porteClub, type ParamsClub } from '../porte';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';

export default async function Evenements({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const p = await porteClub(await searchParams);
  if (!p.ok) return p.ecran;
  return (
    <div className="bo"><EnteteBoutique email={p.compte.email} actif="evenements" />
      <main className="pile lv-page lv-texte" style={{ gap: 22 }}>
        <TitreSection>Les événements</TitreSection>
        <p style={{ textAlign: 'center' }}>Aucun événement n’est prévu pour l’instant. Vous serez prévenu par e-mail.</p>
      </main>
    </div>
  );
}
