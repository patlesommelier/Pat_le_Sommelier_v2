// En-tête de la boutique LVQNEP (identité « axe 2 ») : bandeau aubergine, sceau au L bouclé, « LES VINS » en capitales fines
// très espacées et « — QUI N'EXISTENT PAS — » dessous ; en haut, l'accès membres et la déconnexion.
import Link from 'next/link';
import { Sceau } from './Sceau';
import { seDeconnecterBoutique } from '@/app/boutique/actions';

export function EnteteBoutique({ email, compact = false }: { email?: string | null; compact?: boolean }) {
  return (
    <header className="lv-entete">
      <div className="lv-barre">
        <span className="lv-petites-capitales">Catalogue accessible aux membres</span>
        {email && (
          <form action={seDeconnecterBoutique} className="lv-compte">
            <span className="lv-petites-capitales lv-email" title={email}>{email}</span>
            <button className="lv-lien-capitales">Se déconnecter</button>
          </form>
        )}
      </div>
      <Link href="/boutique" className="lv-logo" aria-label="Les Vins Qui N’Existent Pas — catalogue">
        <Sceau hauteur={compact ? 64 : 92} />
        <span className="lv-fin lv-les-vins">Les Vins</span>
        <span className="lv-fin lv-sous-titre"><i aria-hidden="true" />Qui N’Existent Pas<i aria-hidden="true" /></span>
      </Link>
    </header>
  );
}

/** Titre de section au milieu de deux traits, comme « — LES VIGNERONS — ». */
export const TitreSection = ({ children, id }: { children: React.ReactNode; id?: string }) =>
  <h2 className="lv-fin lv-titre-section" id={id}><i aria-hidden="true" />{children}<i aria-hidden="true" /></h2>;
