import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Les Vins Qui N’Existent Pas — la distribution de vin qui garantit une dégustation parfaite',
  description: 'LVQNEP achète le vin en direct chez le vigneron et suit chaque bouteille jusqu’au restaurant, où le vin est placé en consignation : le restaurant paie la bouteille quand elle est consommée.',
  icons: { icon: '/lvqnep/sceau.svg' },
};

/** Site de LVQNEP (accueil de lvqnep.com), à l'identité du club : Josefin Sans (logo), Bellota (titres), Jost (texte). */
export default function SiteLvqnepLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bellota+Text:wght@400&family=Josefin+Sans:wght@300&family=Jost:wght@300;400;500;600&display=swap" precedence="default" />
      {children}
    </>
  );
}
