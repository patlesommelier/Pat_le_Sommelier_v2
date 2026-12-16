// Carte de membre virtuelle du club LVQNEP, au dessin des cartes NFC : le sceau, le nom en écriture manuscrite (Great Vibes),
// un filet, puis « 37/50 ». Noir et or pour les dix premiers numéros, mauve et blanc pour les autres.
import { Sceau } from './Sceau';

export const MEMBRES_MAX = 50;
export const numeroCarte = (n: number) => `${String(n).padStart(2, '0')}/${MEMBRES_MAX}`;

export function CarteMembre({ nom, numero }: { nom: string; numero: number }) {
  const premiers = numero <= 10;
  return (
    <div className={`lv-carte ${premiers ? 'lv-carte-or' : 'lv-carte-mauve'}`} role="img" aria-label={`Carte de membre de ${nom}, n° ${numeroCarte(numero)}`}>
      <div className="lv-carte-sceau"><Sceau hauteur={100} /></div>
      <span className="lv-carte-nom">{nom}</span>
      <i className="lv-carte-filet" />
      <span className="lv-carte-numero">{numeroCarte(numero)}</span>
    </div>
  );
}
