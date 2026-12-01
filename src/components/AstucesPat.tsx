'use client';
// Pendant la préparation des accords, à la place de « Quid Vinum prépare vos accords » : les possibilités de la plateforme
// et l'attente des étiquettes, l'une après l'autre (fondu toutes les 11 secondes).
import { useEffect, useState } from 'react';

const ASTUCES = [
  'Quid Vinum prépare vos accords : il étudie chaque vin de votre carte avec chacun de vos plats.',
  'Quid Vinum va aussi chercher les étiquettes de vos vins : il faudra peut-être quelques heures pour toutes les trouver.',
  'Dans votre App certaines étiquettes manqueront peut-être. Nous allons les chercher pour vous. Vous recevrez une notification quand nous les aurons toutes.',
  'À table vos clients scannent le QR code et choisissent leur plat. Quid Vinum leur propose les vins de votre carte qui s’y accordent le mieux.',
  'Vos clients peuvent aussi poser leurs questions. Quid Vinum leur répond avec les vins de vos accords et leur explication.',
  'Dans votre espace vous relisez chaque accord. Changez une note ou réécrivez un commentaire : Quid Vinum suit vos choix.',
  'Une rupture ? Décochez « Sur ma carte » dans la carte des vins : Quid Vinum ne propose plus ce vin.',
  'Mettez en avant vos coups de cœur : cochez « Coup de cœur de la maison » sur un vin de votre carte.',
  'Règles du sommelier : ajustez le nombre de vins proposés et la manière dont Quid Vinum les choisit.',
  'Imprimez une belle carte des vins avec votre logo et le QR code. Chaque vin y est présenté par Quid Vinum.',
  'Apparence : ajoutez votre logo et votre couleur. L’app de vos clients s’habille aux couleurs de votre restaurant.',
];

export function AstucesPat({ className }: { className?: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((x) => (x + 1) % ASTUCES.length), 11000); // 11 secondes par message
    return () => clearInterval(t);
  }, []);
  return (
    <span className={`astuces-pat ${className ?? ''}`} aria-live="polite">
      <span key={n} className="astuce">{ASTUCES[n]}</span>
      <span className="points" aria-hidden="true">{ASTUCES.map((_, i) => <i key={i} className={i === n ? 'actif' : ''} />)}</span>
    </span>
  );
}
