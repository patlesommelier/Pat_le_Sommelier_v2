// Transmission à l'équipe — Formation : une dizaine de diapositives créées depuis la carte des vins, le menu et les accords.
import Link from 'next/link';
import { exigerAcces } from '@/lib/admin/auth';
import { getRestaurantBO } from '@/lib/admin/donnees';
import { accentLisible, logoAffiche } from '@/lib/couleurs';
import { lireSupport } from '@/lib/equipe/donnees';
import { Entete } from '@/components/admin/Ui';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Diaporama } from '@/components/equipe/Diaporama';
import { creerSupport } from '../actions';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default async function FormationEquipe({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerAcces(resto);
  const [r, s] = await Promise.all([getRestaurantBO(resto), lireSupport(resto, 'formation')]);
  const creer = creerSupport.bind(null, resto, 'formation');
  return (
    <>
      <Entete titre="Formation" texte="Une présentation d’une dizaine de diapositives pour votre équipe de salle : la carte, les vins au verre et le vin à proposer avec chaque plat. Elle est créée depuis votre carte des vins, votre menu et vos accords." />
      {!s ? (
        <div className="carte-bo sticker pile">
          <h2 style={{ margin: 0 }}>Créez la formation de votre équipe</h2>
          <p className="sous" style={{ margin: 0 }}>Pat reprend votre carte actuelle, vos plats et les vins qu’il propose en premier avec chacun, et en fait une présentation à regarder sur un téléphone, une tablette ou un écran.</p>
          <FormulaireAdmin action={creer}><button className="btn">Créer la formation</button></FormulaireAdmin>
        </div>
      ) : (
        <>
          <Diaporama diapos={s.contenu.diapos} nom={r?.nom ?? ''} couleur={accentLisible(r?.couleur)} logo={r ? logoAffiche(r)?.url ?? null : null} />
          <div className="carte-bo ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="petit">Créée le {date(s.cree_le)}. Votre carte, votre menu ou vos accords ont changé depuis ?</span>
            <span className="ligne-actions">
              <FormulaireAdmin action={creer}><button className="btn sec petit">Mettre à jour la formation</button></FormulaireAdmin>
              <Link href={`/admin/${resto}/equipe/tester`} className="btn petit">Envoyer à l’équipe →</Link>
            </span>
          </div>
        </>
      )}
    </>
  );
}
