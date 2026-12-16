// Cuvées exclusives du club LVQNEP : la cuvée de chaque année, faite avec un vigneron, attribuée aux membres.
import { porteClub, type ParamsClub } from '../porte';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';

export default async function Cuvees({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const p = await porteClub(await searchParams);
  if (!p.ok) return p.ecran;
  return (
    <div className="bo"><EnteteBoutique email={p.compte.email} actif="cuvees" />
      <main className="pile lv-page lv-texte" style={{ gap: 22 }}>
        <TitreSection>Les cuvées exclusives</TitreSection>
        <p>Chaque année, une cuvée unique, faite avec un grand vigneron. Elle n’est pas mise en vente. Seuls les membres du club la reçoivent.</p>
        <section className="carte-bo lv-cuvee pile" style={{ gap: 12 }}>
          <span className="lv-dispo">Millésime 2023</span>
          <h2 className="lv-bellota">Meursault les Clous</h2>
          <p>Un Meursault blanc, en deux versions. Une partie est élevée en WineGlobe, un globe de verre. L’autre en fût de chêne.</p>
          <p>Votre allocation : 3 bouteilles WineGlobe et 3 bouteilles fût. 600 € HTVA, envoi compris en Belgique et en France.</p>
          <p>Pas de commande à passer : l’allocation vous est attribuée. Le paiement se fait par virement.</p>
        </section>
      </main>
    </div>
  );
}
