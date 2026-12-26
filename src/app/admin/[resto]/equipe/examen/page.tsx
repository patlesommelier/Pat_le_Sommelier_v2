// Transmission à l'équipe — Examen : une douzaine de questions à choix sur la carte et les accords, envoyées par e-mail.
import Link from 'next/link';
import { exigerAcces } from '@/lib/admin/auth';
import { accentLisible } from '@/lib/couleurs';
import { getRestaurantBO } from '@/lib/admin/donnees';
import { lireSupport } from '@/lib/equipe/donnees';
import { Entete } from '@/components/admin/Ui';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Corrections } from '@/components/equipe/Corrections';
import { creerSupport } from '../actions';

const date = (d: string) => new Date(d).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default async function ExamenEquipe({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerAcces(resto);
  const [r, s] = await Promise.all([getRestaurantBO(resto), lireSupport(resto, 'examen')]);
  const creer = creerSupport.bind(null, resto, 'examen');
  return (
    <>
      <Entete titre="Examen" texte="Un questionnaire web d’une douzaine de questions sur votre carte et vos accords, à envoyer à votre équipe par e-mail. Chacun répond depuis son téléphone et voit ensuite ses corrections ; vous voyez sa note dans « Tester l’équipe »." />
      {!s ? (
        <div className="carte-bo sticker pile">
          <h2 style={{ margin: 0 }}>Créez l’examen de votre équipe</h2>
          <p className="sous" style={{ margin: 0 }}>Surtout des questions d’accords (« Avec ce plat, quel vin proposez-vous en premier ? »), puis le verre, les cépages et les prix.</p>
          <FormulaireAdmin action={creer}><button className="btn">Créer l’examen</button></FormulaireAdmin>
        </div>
      ) : (
        <>
          <div className="carte-bo ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="petit"><b>{s.contenu.questions.length} questions</b>, créées le {date(s.cree_le)}. Les bonnes réponses sont en vert.</span>
            <span className="ligne-actions">
              <FormulaireAdmin action={creer}><button className="btn sec petit">Créer de nouvelles questions</button></FormulaireAdmin>
              <Link href={`/admin/${resto}/equipe/tester`} className="btn petit">Envoyer à l’équipe →</Link>
            </span>
          </div>
          <Corrections corrections={s.contenu.questions.map((q) => ({ ...q, donnee: null, explication: q.explication ?? null }))} couleur={accentLisible(r?.couleur)} />
        </>
      )}
    </>
  );
}
