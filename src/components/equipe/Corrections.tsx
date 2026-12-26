// Corrections de l'examen : chaque question, la bonne réponse (en vert), celle donnée si elle est fausse (en rouge), et
// l'explication de l'accord. Sans réponse donnée (aperçu du restaurant) : seulement la bonne réponse.
import './equipe.css';
import type { Correction } from '@/lib/equipe/contenu';

export function Corrections({ corrections, couleur }: { corrections: Pick<Correction, 'id' | 'texte' | 'choix' | 'bonne' | 'donnee' | 'explication'>[]; couleur?: string }) {
  return (
    <div className="eq-examen" style={couleur ? ({ '--eq-c': couleur } as React.CSSProperties) : undefined}>
      {corrections.map((c, n) => (
        <div className="eq-question" key={c.id}>
          <h3><span>{n + 1}.</span>{c.texte}</h3>
          <div className="eq-choix">
            {c.choix.map((x, k) => (
              <label key={k} className={k === c.bonne ? 'bonne' : k === c.donnee ? 'fausse' : undefined} style={{ cursor: 'default' }}>
                <span aria-hidden>{k === c.bonne ? '✓' : k === c.donnee ? '✗' : '·'}</span>{x}
              </label>
            ))}
          </div>
          {c.explication && <p className="eq-explication">{c.explication}</p>}
        </div>
      ))}
    </div>
  );
}
