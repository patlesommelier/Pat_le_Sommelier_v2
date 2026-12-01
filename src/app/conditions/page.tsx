// Conditions d'utilisation du service (lien de la case à cocher du formulaire d'inscription).
// ⚠️ Texte complet à fournir par Pat : cette page ne contient volontairement aucune clause inventée. Seule l'offre de
// lancement décidée le 1er décembre 2026 y est décrite (36 mois offerts aux 100 premiers restaurants, puis 29 € par mois).
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Conditions d’utilisation — Quid Vinum' };

export default function Conditions() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 20px', fontFamily: 'Outfit, sans-serif', fontWeight: 700, color: '#241F20', background: '#EFEBE9', lineHeight: 1.6 }}>
      <p><Link href="/" style={{ color: '#680021', fontWeight: 700 }}>← Quid Vinum</Link></p>
      <h1 style={{ fontSize: 32, margin: '16px 0' }}>Conditions d’utilisation</h1>
      <h2 style={{ fontSize: 22, margin: '24px 0 8px' }}>Offre de lancement : restaurants fondateurs</h2>
      <p>Quid Vinum est offert pendant 36 mois aux 100 premiers restaurants inscrits. Les 36 mois courent à partir de l’inscription de chaque restaurant. Cette offre de lancement est limitée à 100 places et peut prendre fin à tout moment.</p>
      <p>Quid Vinum coûte 29 € par mois aux restaurants qui s’inscrivent après la fin de l’offre de lancement.</p>
      <h2 style={{ fontSize: 22, margin: '24px 0 8px' }}>Autres conditions</h2>
      <p>Les autres conditions d’utilisation du service Quid Vinum sont en cours de finalisation.</p>
      <p>Pour toute question avant de vous inscrire écrivez-nous : nous vous répondrons rapidement.</p>
    </main>
  );
}
