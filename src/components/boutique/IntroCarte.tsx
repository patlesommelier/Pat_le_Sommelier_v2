'use client';
// Arrivée par un scan de carte de membre : la carte monte, se retourne et s'éclaire, puis s'efface sur le club (9 s environ : la carte complète reste 3 s).
// Le club reste masqué tant que la carte est à l'écran : la carte est le premier élément de la page, et cache le reste.
// Un toucher la passe. « ?carte=1 » est retiré de l'adresse : recharger la page ne la rejoue pas.
import { useEffect, useState } from 'react';

const DUREE = 9300;

export function IntroCarte({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const u = new URL(window.location.href);
    // Paramètres du scan retirés (« carte », et ceux du service des cartes) : recharger la page ne rejoue pas l'animation.
    const scan = ['carte', 'product_id', 'product_serial_number'].filter((k) => u.searchParams.has(k));
    if (scan.length) { scan.forEach((k) => u.searchParams.delete(k)); window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); }
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => setVisible(false), reduit ? 1200 : DUREE);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div className="lv-intro-carte" onClick={() => setVisible(false)} role="presentation">
      {/* Dès le premier affichage, le club sous la carte reste caché ; il réapparaît quand la carte s'efface. */}
      <style>{'.lvqnep .bo > :not(.lv-intro-carte){visibility:hidden;animation:lv-intro-revele 0s linear 8.2s forwards}@media (prefers-reduced-motion: reduce){.lvqnep .bo > :not(.lv-intro-carte){animation-delay:.8s}}'}</style>
      <div className="lv-intro-scene">{children}<span className="lv-intro-reflet" aria-hidden="true" /></div>
    </div>
  );
}
