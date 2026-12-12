import type { Metadata } from 'next';
import '../admin/admin.css';

export const metadata: Metadata = { title: 'LVQNEP — Les Vins Qui N’Existent Pas', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Boutique des particuliers (LVQNEP) : même habillage sobre que le reste du site, sans menu. */
export default function BoutiqueLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" precedence="default" />
      {children}
    </>
  );
}
