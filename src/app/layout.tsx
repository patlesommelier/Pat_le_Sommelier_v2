import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pat le sommelier',
  description: 'Le bon vin pour votre plat, choisi sur la carte du restaurant.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#FFFFFF' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;1,400&family=Outfit:wght@500;600;700&family=Archivo+Black&family=Space+Grotesk:wght@500;700&family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;1,9..144,400&family=Inter:wght@400;500;600&family=Jost:wght@300;400&family=Cabin+Sketch:wght@700&family=Kalam:wght@400;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}
        {/* Plateforme de démonstration : un bandeau discret rappelle que les données sont fictives. */}
        {process.env.MODE_DEMO?.trim() === '1' && <div className="bandeau-demo" role="note">Démo · données fictives, remises à zéro chaque nuit</div>}
      </body>
    </html>
  );
}
