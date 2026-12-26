// Lien personnel d'un membre de l'équipe de salle (envoyé par e-mail, sans connexion) : la formation du restaurant
// (diaporama), ou son examen (questionnaire, noté une seule fois ; ensuite, la note et les corrections).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requete } from '@/lib/db';
import { accentLisible, logoAffiche } from '@/lib/couleurs';
import { corriger, questionsSansReponses, type Examen, type Formation } from '@/lib/equipe/contenu';
import { Diaporama } from '@/components/equipe/Diaporama';
import { Questionnaire, ResultatExamen } from '@/components/equipe/Questionnaire';
import { formationTerminee, repondreExamen } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Formation de l’équipe', robots: { index: false, follow: false } };

export default async function LienEquipe({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const [e] = await requete<{ restaurant_id: string; type: 'formation' | 'examen'; prenom: string | null; contenu: Examen | null; termine_le: string | null;
    reponses: Record<string, number> | null; nom: string; couleur: string; logo_url: string | null; logo_fonce_url: string | null; logo_choix: string | null }>(
    `select e.restaurant_id, e.type, e.prenom, e.contenu, e.termine_le::text as termine_le, e.reponses, r.nom, r.couleur, r.logo_url, r.logo_fonce_url, r.logo_choix
       from equipe_envoi e join restaurant r on r.id = e.restaurant_id where e.jeton = $1`, [jeton]);
  if (!e) notFound();
  await requete('update equipe_envoi set ouvert_le = now() where jeton = $1 and ouvert_le is null', [jeton]);
  const couleur = accentLisible(e.couleur);
  const logo = logoAffiche(e)?.url ?? null;
  let corps: React.ReactNode;
  if (e.type === 'formation') {
    const [s] = await requete<{ contenu: Formation }>(`select contenu from equipe_support where restaurant_id = $1 and type = 'formation'`, [e.restaurant_id]);
    if (!s) notFound();
    corps = <Diaporama diapos={s.contenu.diapos} nom={e.nom} couleur={couleur} logo={logo} fin={formationTerminee.bind(null, jeton)} />;
  } else {
    if (!e.contenu) notFound();
    corps = e.termine_le && e.reponses
      ? <ResultatExamen {...corriger(e.contenu, e.reponses)} couleur={couleur} />
      : <Questionnaire questions={questionsSansReponses(e.contenu)} couleur={couleur} repondre={repondreExamen.bind(null, jeton)} />;
  }
  return (
    <main style={{ minHeight: '100vh', background: '#FEFAF1', padding: 'clamp(14px, 3vw, 32px)', fontFamily: 'Lato, system-ui, sans-serif', color: '#241F20' }}>
      <div style={{ maxWidth: e.type === 'formation' ? 1100 : 720, margin: '0 auto', display: 'grid', gap: 16 }}>
        <header>
          <p style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '.08em', fontSize: 13, fontWeight: 700, color: couleur }}>{e.nom}</p>
          <h1 style={{ margin: '4px 0 0', fontSize: 'clamp(22px, 3vw, 30px)', fontFamily: 'Outfit, system-ui, sans-serif' }}>
            {e.type === 'formation' ? 'Formation de l’équipe' : 'Examen sur la carte des vins'}{e.prenom ? ` · ${e.prenom}` : ''}
          </h1>
          {e.type === 'examen' && !e.termine_le && <p style={{ margin: '6px 0 0', color: '#4A4244' }}>Une réponse par question. Vos réponses ne sont envoyées qu’une fois, à la fin.</p>}
        </header>
        {corps}
        <p style={{ textAlign: 'center', fontSize: 13, color: '#7A7072', margin: '8px 0 0' }}>Pat le sommelier</p>
      </div>
    </main>
  );
}
