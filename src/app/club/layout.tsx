import type { Metadata } from 'next';
import '../admin/admin.css';
import './boutique.css';

export const metadata: Metadata = {
  title: 'Les Vins Qui N’Existent Pas',
  description: 'Catalogue de LVQNEP, accessible aux membres.',
  icons: { icon: '/lvqnep/sceau.svg' },
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/** Boutique des particuliers (LVQNEP), à son identité : voir boutique.css. */
export default function BoutiqueLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lvqnep">
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bellota+Text:wght@400&family=Great+Vibes&family=Josefin+Sans:wght@300&family=Jost:wght@300;400;500;600&display=swap" precedence="default" />
      {children}
    </div>
  );
}
