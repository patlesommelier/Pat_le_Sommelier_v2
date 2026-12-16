import type { Metadata } from 'next';
import '../admin/admin.css';
import '../club/boutique.css';
import './producteurs.css';

export const metadata: Metadata = {
  title: 'LVQNEP — portail des producteurs',
  description: 'Où sont vos bouteilles chez LVQNEP et dans les restaurants.',
  icons: { icon: '/lvqnep/sceau.svg' },
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/** Portail des producteurs de LVQNEP, à l'identité du club (voir club/boutique.css). */
export default function ProducteursLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lvqnep">
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bellota+Text:wght@400&family=Josefin+Sans:wght@300&family=Jost:wght@300;400;500;600&display=swap" precedence="default" />
      {children}
    </div>
  );
}
