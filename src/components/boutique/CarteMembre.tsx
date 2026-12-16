// Carte de membre virtuelle du club LVQNEP, au dessin des cartes NFC : le sceau, le nom en écriture manuscrite (Great Vibes),
// un filet, puis « 37/50 ». Noir et or pour les dix premiers numéros, mauve et blanc pour les autres.
import { Sceau } from './Sceau';

export const MEMBRES_MAX = 50;
export const numeroCarte = (n: number) => `${String(n).padStart(2, '0')}/${MEMBRES_MAX}`;

/** Sans numéro (visiteur pas encore connecté) : carte mauve, « Bienvenue » à la place du nom. */
export function CarteMembre({ nom, numero }: { nom: string; numero?: number | null }) {
  const premiers = !!numero && numero <= 10;
  return (
    <div className={`lv-carte ${premiers ? 'lv-carte-or' : 'lv-carte-mauve'}`} role="img" aria-label={numero ? `Carte de membre de ${nom}, n° ${numeroCarte(numero)}` : 'Carte de membre'}>
      <div className="lv-carte-sceau"><Sceau hauteur={100} /></div>
      <span className="lv-carte-nom">{nom}</span>
      <i className="lv-carte-filet" />
      <span className="lv-carte-numero">{numero ? numeroCarte(numero) : 'Les Vins Qui N’Existent Pas'}</span>
    </div>
  );
}
