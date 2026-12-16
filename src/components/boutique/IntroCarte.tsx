'use client';
// Arrivée par un scan de carte de membre : la carte monte, se retourne et s'éclaire, puis s'efface sur le club (3 s environ).
// Un toucher la passe. « ?carte=1 » est retiré de l'adresse : recharger la page ne la rejoue pas.
import { useEffect, useState } from 'react';

const DUREE = 3400;

export function IntroCarte({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.has('carte')) { u.searchParams.delete('carte'); window.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); }
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => setVisible(false), reduit ? 1200 : DUREE);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div className="lv-intro-carte" onClick={() => setVisible(false)} role="presentation">
      <div className="lv-intro-scene">{children}<span className="lv-intro-reflet" aria-hidden="true" /></div>
    </div>
  );
}
