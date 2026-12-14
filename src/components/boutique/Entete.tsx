// En-tête de la boutique LVQNEP : charte de l'« axe 3 » (fond blanc, noir, rouge) avec le logo de l'« axe 2 » — sceau ovale au
// L bouclé, « LES VINS » en capitales fines espacées, « — QUI N'EXISTENT PAS — » dessous ; en haut, l'accès membres et la déconnexion.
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
        <span className="lv-logo-fin lv-les-vins" aria-hidden="true">Les Vins</span>
        <span className="lv-logo-fin lv-sous-titre" aria-hidden="true"><i />Qui N’Existent Pas<i /></span>
      </Link>
    </header>
  );
}

/** Titre de section entre deux points, comme « · LES VIGNERONS · ». */
export const TitreSection = ({ children, id }: { children: React.ReactNode; id?: string }) =>
  <h2 className="lv-titre-section" id={id}><span aria-hidden="true">·</span>{children}<span aria-hidden="true">·</span></h2>;
