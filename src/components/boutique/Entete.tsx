// En-tête de la boutique LVQNEP (identité « axe 3 ») : fond blanc, le L bouclé dans son cercle ouvert suivi de « ES VINS »
// (comme « LOYAL »), « · QUI N'EXISTENT PAS · » dessous ; en haut, l'accès membres et la déconnexion.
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
        <span className="lv-ligne-logo" style={{ '--h': `${compact ? 74 : 104}px` } as React.CSSProperties} aria-hidden="true">
          <Sceau hauteur={compact ? 74 : 104} /><span className="lv-es-vins">es vins</span>
        </span>
        <span className="lv-sous-titre" aria-hidden="true">· Qui N’Existent Pas ·</span>
      </Link>
    </header>
  );
}

/** Titre de section entre deux points, comme « · LES VIGNERONS · ». */
export const TitreSection = ({ children, id }: { children: React.ReactNode; id?: string }) =>
  <h2 className="lv-titre-section" id={id}><span aria-hidden="true">·</span>{children}<span aria-hidden="true">·</span></h2>;
