import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Envois de fichiers : pages du menu et de la carte, tarifs des distributeurs (PDF ou Excel, 20 Mo au plus).
  // (middlewareClientMaxBodySize : un envoi qui passerait quand même par le middleware n'est pas coupé à 10 Mo.)
  experimental: { serverActions: { bodySizeLimit: '21mb' }, middlewareClientMaxBodySize: '21mb' },
  // Lecture du texte des PDF (tarifs), accès gRPC à Centiloc : laissés hors du paquet du serveur.
  serverExternalPackages: ['unpdf', '@grpc/grpc-js', '@grpc/proto-loader'],
  // Ancien parcours d'inscription sur mobile : remplacé par le formulaire de la page d'accueil.
  async redirects() {
    return [
      { source: '/inscription/:chemin*', destination: '/', permanent: false },
      // La boutique des particuliers est devenue le club LVQNEP : anciens liens (e-mails, favoris) vers /club.
      { source: '/boutique', destination: '/club', permanent: false },
      { source: '/boutique/:chemin*', destination: '/club/:chemin*', permanent: false },
    ];
  },
};

export default nextConfig;
