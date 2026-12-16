// En-tête de la boutique LVQNEP : charte de l'« axe 3 » (fond blanc, noir, rouge) avec le logo de l'« axe 2 » — sceau ovale au
// L bouclé, « LES VINS » en capitales fines espacées, « — QUI N'EXISTENT PAS — » dessous ; en haut, l'accès membres et la déconnexion ;
// dans une rubrique du club, le menu des rubriques sous le logo.
import Link from 'next/link';
import { Sceau } from './Sceau';
import { seDeconnecterBoutique } from '@/app/club/actions';

const RUBRIQUES = [
  { cle: 'catalogue', href: '/club/catalogue', titre: 'Catalogue' },
  { cle: 'cuvees', href: '/club/cuvees', titre: 'Cuvées exclusives' },
  { cle: 'evenements', href: '/club/evenements', titre: 'Événements' },
  { cle: 'coordonnees', href: '/club/coordonnees', titre: 'Mes coordonnées' },
] as const;
export type RubriqueClub = (typeof RUBRIQUES)[number]['cle'];

/** `actif` : la rubrique du club ouverte ; le menu des rubriques s'affiche alors sous le logo. */
export function EnteteBoutique({ email, compact = false, actif }: { email?: string | null; compact?: boolean; actif?: RubriqueClub }) {
  return (
    <header className="lv-entete">
      <div className="lv-barre">
        <span className="lv-petites-capitales">Club réservé aux membres</span>
        {email && (
          <form action={seDeconnecterBoutique} className="lv-compte">
            <span className="lv-petites-capitales lv-email" title={email}>{email}</span>
            <Link href="/club/coordonnees" className="lv-lien-capitales">Mes coordonnées</Link>
            <button className="lv-lien-capitales">Se déconnecter</button>
          </form>
        )}
      </div>
      <Link href="/club" className="lv-logo" aria-label="Les Vins Qui N’Existent Pas — accueil du club">
        <Sceau hauteur={compact ? 64 : 92} />
        <span className="lv-logo-fin lv-les-vins" aria-hidden="true">Les Vins</span>
        <span className="lv-logo-fin lv-sous-titre" aria-hidden="true"><i />Qui N’Existent Pas<i /></span>
      </Link>
      {actif && (
        <nav className="lv-nav" aria-label="Le club">
          {RUBRIQUES.map((r) => <Link key={r.cle} href={r.href} aria-current={r.cle === actif ? 'page' : undefined}>{r.titre}</Link>)}
        </nav>
      )}
    </header>
  );
}

/** Titre de section entre deux points, comme « · LES VIGNERONS · ». */
export const TitreSection = ({ children, id }: { children: React.ReactNode; id?: string }) =>
  <h2 className="lv-titre-section" id={id}><span aria-hidden="true">·</span>{children}<span aria-hidden="true">·</span></h2>;
