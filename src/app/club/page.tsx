// Accueil du club LVQNEP : après la porte (connexion, demande d'accès, attente), le menu du club — le catalogue, les cuvées
// exclusives et les événements.
import Link from 'next/link';
import { porteClub, type ParamsClub } from './porte';
import { CarteMembre } from '@/components/boutique/CarteMembre';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { IntroCarte } from '@/components/boutique/IntroCarte';
import { Message } from '@/components/admin/Ui';
import { parScan } from '@/lib/boutique/cartes';

const RUBRIQUES = [
  { href: '/club/catalogue', titre: 'Le catalogue', texte: 'Quelques vins qui sortent de l’ordinaire, en toutes petites quantités.' },
  { href: '/club/cuvees', titre: 'Les cuvées exclusives', texte: 'Des vins qui n’existent pas, façonnés différemment.' },
  { href: '/club/evenements', titre: 'Les événements', texte: 'Les rendez-vous.' },
];

/** Le prénom : le premier mot du nom donné à la demande d'accès (« Patrick Eischen » → « Patrick »). */
const prenom = (nom: string) => nom.trim().split(/\s+/)[0] ?? nom;

export default async function Club({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const sp = await searchParams;
  const p = await porteClub(sp);
  if (!p.ok) return p.ecran;
  return (
    <div className="bo">{parScan(sp) && <IntroCarte><CarteMembre nom={p.client.nom} numero={p.client.numero_membre} /></IntroCarte>}
      <EnteteBoutique email={p.compte.email} />
      <main className="pile lv-page" style={{ gap: 28 }}>
        <Message erreur={sp.erreur} ok={sp.info} />
        <div className="lv-intro"><h1 className="lv-bellota">Bienvenue, {prenom(p.client.nom)}</h1></div>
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
