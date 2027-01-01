'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icone } from './Icone';

type Lien = { href: string; libelle: string; icone: string };
/** Menu du super-admin : « Restaurants » seul, puis des groupes qui se déroulent, comme le menu de l'espace restaurant. */
const SEUL: Lien = { href: '/admin/super', libelle: 'Restaurants', icone: 'home' };
const GROUPES: { titre: string; liens: Lien[] }[] = [
  { titre: 'Base de Pat', liens: [
    { href: '/admin/super/producteurs', libelle: 'Producteurs', icone: 'users' },
    { href: '/admin/super/vins', libelle: 'Vins', icone: 'bottle' },
    { href: '/admin/super/appellations', libelle: 'Appellations', icone: 'lieu' },
    { href: '/admin/super/principes', libelle: 'Principes de Pat', icone: 'menu' },
    { href: '/admin/super/regles', libelle: 'Règles par défaut', icone: 'sliders' },
    { href: '/admin/super/accords-reference', libelle: 'Accords de référence', icone: 'link' },
  ] },
  { titre: 'Achat de vin', liens: [
    { href: '/admin/super/distributeurs', libelle: 'Distributeurs', icone: 'camion' },
    { href: '/admin/super/commandes', libelle: 'Commandes', icone: 'camion' },
  ] },
  { titre: 'LVQNEP', liens: [
    { href: '/admin/super/lvqnep', libelle: 'Cave', icone: 'stock' },
    { href: '/admin/super/centiloc', libelle: 'Gestion des frigos', icone: 'stock' },
    { href: '/admin/super/frigos-ble', libelle: 'Frigos Bluetooth', icone: 'stock' },
    { href: '/admin/super/envois', libelle: 'Envois', icone: 'camion' },
    { href: '/admin/tags', libelle: 'Tags et bouteilles', icone: 'bottle' },
    { href: '/admin/super/boutique', libelle: 'Boutique particuliers', icone: 'users' },
    { href: '/admin/super/lvqnep/producteurs', libelle: 'Portail producteurs', icone: 'users' },
    { href: '/admin/super/lvqnep/societe', libelle: 'Données société', icone: 'sliders' },
  ] },
  { titre: 'Tech', liens: [
    { href: '/admin/super/comptes', libelle: 'Comptes', icone: 'users' },
    { href: '/admin/super/utilisateurs', libelle: 'Utilisateurs de l’App', icone: 'users' },
    { href: '/admin/super/wine-labs', libelle: 'Wine Labs', icone: 'bottle' },
    { href: '/admin/super/winems', libelle: 'Frigo connecté (WineMS)', icone: 'stock' },
    { href: '/admin/super/comparaison', libelle: 'Comparer les modèles', icone: 'sliders' },
    { href: '/admin/super/consommation', libelle: 'Consommation Claude', icone: 'sliders' },
  ] },
];

/** Menu de l'espace super-admin (barre foncée). */
export function NavSuper({ aValider, appellationsAValider = 0, boutique = 0 }: { aValider: number; appellationsAValider?: number;
  /** Boutique des particuliers : accès à valider et demandes de commande pas encore traitées. */ boutique?: number }) {
  const chemin = usePathname();
  // Page ouverte : l'entrée dont l'adresse est le plus long début du chemin (« Producteurs » de LVQNEP, pas aussi « Cave »).
  const tous = [SEUL, ...GROUPES.flatMap((g) => g.liens)];
  const debut = (href: string) => (href === '/admin/super' ? chemin === href || chemin.startsWith('/admin/super/restaurants') : chemin === href || chemin.startsWith(`${href}/`));
  const ouverte = tous.filter((l) => debut(l.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const ici = (href: string) => href === ouverte;
  // Groupes repliés en arrivant, sauf celui de la page ouverte ; ceux qu'on ouvre ou ferme restent ainsi pendant la visite.
  const [choix, setChoix] = useState<Record<string, boolean>>({});
  const ouvert = (g: { titre: string; liens: Lien[] }) => choix[g.titre] ?? g.liens.some((l) => ici(l.href));
  const nombre = (href: string) => (href === '/admin/super/producteurs' ? aValider : href === '/admin/super/appellations' ? appellationsAValider : href === '/admin/super/boutique' ? boutique : 0);
  const fleche = <svg className="fleche-section" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;
  const lien = (l: Lien, seul = false) => (
    <Link key={l.href} href={l.href} className={`bo-lien${seul ? ' bo-lien-seul' : ''}`} aria-current={ici(l.href) ? 'page' : undefined}>
      <span className="bo-num" style={{ border: 0 }}><Icone nom={l.icone} /></span>
      <span style={{ flexGrow: 1 }}>{l.libelle}</span>
      {nombre(l.href) > 0 && <b style={{ fontSize: 12.5 }} title={`${nombre(l.href)} à ${l.href === '/admin/super/boutique' ? 'traiter' : 'valider'}`}>{nombre(l.href)}</b>}
    </Link>
  );
  return (
    <nav aria-label="Super-admin" className="bo-liens">
      <div className="section">Super-admin</div>
      {lien(SEUL)}
      {GROUPES.map((g) => {
        const o = ouvert(g);
        // Groupe replié qui cache quelque chose à valider : un point le signale.
        const aVoir = !o && g.liens.some((l) => nombre(l.href) > 0);
        return (
          <div key={g.titre} style={{ display: 'contents' }}>
            <button type="button" className="section section-repliable" aria-expanded={o} onClick={() => setChoix((c) => ({ ...c, [g.titre]: !o }))}>
              {g.titre}{aVoir && <span className="point-notif" aria-label="À valider" />}{fleche}
            </button>
            {o && g.liens.map((l) => lien(l))}
          </div>
        );
      })}
    </nav>
  );
}
