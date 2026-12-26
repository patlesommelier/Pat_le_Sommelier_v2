'use client';
// Examen de l'équipe : toutes les questions sur une page, une réponse par question ; à l'envoi, la note et les corrections.
import './equipe.css';
import { useState, useTransition } from 'react';
import { Corrections } from './Corrections';
import type { Correction } from '@/lib/equipe/contenu';

type Resultat = { score: number; total: number; corrections: Correction[] } | { erreur: string };

export function Questionnaire({ questions, couleur, repondre }: { questions: { id: string; texte: string; choix: string[] }[]; couleur: string;
  repondre: (reponses: Record<string, number>) => Promise<Resultat> }) {
  const [reponses, setReponses] = useState<Record<string, number>>({});
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const style = { '--eq-c': couleur } as React.CSSProperties;
  if (resultat && 'score' in resultat) return <ResultatExamen {...resultat} couleur={couleur} />;
  const reste = questions.filter((q) => reponses[q.id] == null).length;
  return (
    <form className="eq-examen" style={style} onSubmit={(e) => { e.preventDefault(); demarrer(async () => setResultat(await repondre(reponses))); }}>
      {questions.map((q, n) => (
        <fieldset className="eq-question" key={q.id} style={{ margin: 0 }}>
          <h3><span>{n + 1}.</span>{q.texte}</h3>
          <div className="eq-choix">
            {q.choix.map((x, k) => (
              <label key={k}><input type="radio" name={q.id} checked={reponses[q.id] === k} onChange={() => setReponses((r) => ({ ...r, [q.id]: k }))} />{x}</label>
            ))}
          </div>
        </fieldset>
      ))}
      {resultat && 'erreur' in resultat && <p role="alert" style={{ color: '#C62828' }}>{resultat.erreur}</p>}
      <button className="eq-bouton plein" disabled={reste > 0 || enCours} style={{ justifySelf: 'center', minWidth: 220 }}>
        {enCours ? 'Correction…' : reste ? `Encore ${reste} question${reste > 1 ? 's' : ''}` : 'Envoyer mes réponses'}
      </button>
    </form>
  );
}

export function ResultatExamen({ score, total, corrections, couleur }: { score: number; total: number; corrections: Correction[]; couleur: string }) {
  const bravo = score / total >= 0.8 ? 'Bravo, vous connaissez la carte !' : score / total >= 0.5 ? 'Pas mal ! Revoyez les corrections ci-dessous.' : 'Revoyez la formation et les corrections ci-dessous.';
  return (
    <div className="eq-examen" style={{ '--eq-c': couleur } as React.CSSProperties}>
      <div className="eq-score"><b>{score} / {total}</b>{bravo}</div>
      <Corrections corrections={corrections} couleur={couleur} />
    </div>
  );
}
