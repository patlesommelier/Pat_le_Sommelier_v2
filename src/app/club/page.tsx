// Accueil du club LVQNEP : après la porte (connexion, demande d'accès, attente), le menu du club — le catalogue, les cuvées
// exclusives et les événements.
import Link from 'next/link';
import { porteClub, type ParamsClub } from './porte';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { Message } from '@/components/admin/Ui';

const RUBRIQUES = [
  { href: '/club/catalogue', titre: 'Le catalogue', texte: 'Les vins de la cave LVQNEP, à commander en quelques clics.' },
  { href: '/club/cuvees', titre: 'Les cuvées exclusives', texte: 'Les vins qui n’existent pas. Réservés aux membres du club.' },
  { href: '/club/evenements', titre: 'Les événements', texte: 'Les rendez-vous du club.' },
];

export default async function Club({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const sp = await searchParams;
  const p = await porteClub(sp);
  if (!p.ok) return p.ecran;
  return (
    <div className="bo"><EnteteBoutique email={p.compte.email} />
      <main className="pile lv-page" style={{ gap: 28 }}>
        <Message erreur={sp.erreur} ok={sp.info} />
        <div className="lv-intro"><h1 className="lv-bellota">Bienvenue au club, {p.client.nom}</h1></div>
        <nav className="lv-menu" aria-label="Le club">
          {RUBRIQUES.map((r) => (
            <Link key={r.href} href={r.href} className="lv-rubrique">
              <span className="lv-rubrique-titre">{r.titre}</span>
              <span className="lv-rubrique-texte">{r.texte}</span>
              <span className="lv-rubrique-lien">Entrer →</span>
            </Link>))}
        </nav>
      </main>
    </div>
  );
}
