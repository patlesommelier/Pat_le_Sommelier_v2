// Page d'accueil du site (quidvinum.com) : introduction aux services de Quid Vinum et formulaire de contact (sans inscription).
// Les apps des restaurants restent à leur adresse (/lola…), celle de leurs QR codes ; l'espace restaurant est sous /admin.
import type { Metadata } from 'next';
import { PageIntroduction } from '@/components/accueil/PageIntroduction';

export const metadata: Metadata = {
  title: 'Quid Vinum — La solution vin pour les restaurants',
  description: 'Quid Vinum aide les restaurateurs à réduire leurs coûts et à mieux vendre leur vin : conseil en vin à chaque instant, gestion de stock et commandes automatiques, frigo connecté avec vins en consignation.',
  // Le Q de Quid Vinum dans l'onglet, comme dans l'espace restaurant.
  icons: { icon: '/quidvinum/icone.png', apple: '/quidvinum/icone.png' },
};

export default function Page() {
  return <PageIntroduction illustration="/accueil/intro/bouteille-personnage.svg" />;
}
