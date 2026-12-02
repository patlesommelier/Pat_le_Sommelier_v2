// Conditions d'utilisation du service. ⚠️ Texte complet à fournir par Pat : cette page ne contient volontairement aucune
// clause inventée. L'offre de lancement « restaurants fondateurs » a été retirée le 2 décembre 2026.
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Conditions d’utilisation — Quid Vinum' };

export default function Conditions() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 20px', fontFamily: 'Outfit, sans-serif', fontWeight: 700, color: '#241F20', background: '#EFEBE9', lineHeight: 1.6 }}>
      <p><Link href="/" style={{ color: '#680021', fontWeight: 700 }}>← Quid Vinum</Link></p>
      <h1 style={{ fontSize: 32, margin: '16px 0' }}>Conditions d’utilisation</h1>
      <p>Les conditions d’utilisation du service Quid Vinum sont en cours de finalisation.</p>
      <p>Pour toute question vous pouvez <Link href="/#contact" style={{ color: '#680021' }}>prendre contact avec nous</Link>.</p>
    </main>
  );
}
