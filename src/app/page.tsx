// Page d'accueil du site (quidvinum.com) : présentation de la solution Quid Vinum et inscription d'un restaurant.
// Les apps des restaurants restent à leur adresse (/lola…), celle de leurs QR codes.
import type { Metadata } from 'next';
import { PageQuidVinum } from '@/components/accueil/PageQuidVinum';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Quid Vinum — Les conseils d’un expert en vin, à chaque instant',
  description: 'Un QR code sur la table : vos clients choisissent leur plat et Quid Vinum leur conseille les vins de votre carte, selon les principes d’un expert en vin diplômé du WSET. Accords mets-vins et carte des vins prêts en quelques minutes. 36 mois offerts aux 100 premiers restaurants.',
  // Le Q de Quid Vinum dans l'onglet, comme dans l'espace restaurant (l'icône des conseils à table reste celle des apps des clients).
  icons: { icon: '/quidvinum/icone.png', apple: '/quidvinum/icone.png' },
};

export default function Page() {
  return <PageQuidVinum />;
}
