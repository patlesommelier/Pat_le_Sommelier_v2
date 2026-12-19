'use client';
// « + » au bout d'une ligne de la cave LVQNEP : un autre millésime du même vin. Hors du formulaire du tableau (champ sans nom,
// Entrée interceptée) : rien n'est enregistré dans le tableau, le nouveau millésime est ajouté par son propre bouton.
import { useEffect, useRef, useState, useTransition, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';

export function MillesimeLvqnep({ libelle, ajouter }: { libelle: string; ajouter: (millesime: string) => Promise<{ ok?: string; erreur?: string }> }) {
  const [ouvert, setOuvert] = useState(false);
  const [annee, setAnnee] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const router = useRouter();
  // Panneau posé par-dessus la page (le cadre du tableau le couperait) : sous le « + », ou au-dessus s'il manque de place.
  const bouton = useRef<HTMLButtonElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const [place, setPlace] = useState<CSSProperties>({});
  const ouvrir = () => {
    const b = bouton.current?.getBoundingClientRect();
    if (b) {
      const droite = Math.max(8, window.innerWidth - b.right);
      setPlace(window.innerHeight - b.bottom > 190 ? { top: b.bottom + 4, right: droite } : { bottom: window.innerHeight - b.top + 4, right: droite });
    }
    setErreur(null); setOuvert((o) => !o);
  };
  // La page défile : le panneau se ferme (il resterait sinon à sa place à l'écran).
  useEffect(() => {
    if (!ouvert) return;
    champ.current?.focus({ preventScroll: true }); // sans faire défiler la page (ce qui fermerait le panneau)
    const fermer = () => setOuvert(false);
    const t = setTimeout(() => { window.addEventListener('scroll', fermer, true); window.addEventListener('resize', fermer); }, 150);
    return () => { clearTimeout(t); window.removeEventListener('scroll', fermer, true); window.removeEventListener('resize', fermer); };
  }, [ouvert]);
  const valider = () => demarrer(async () => {
    const r = await ajouter(annee);
    if (r.erreur) { setErreur(r.erreur); return; }
    setOuvert(false); setAnnee(''); setErreur(null); router.refresh();
  });
  const plus = <button type="button" className="btn fantome petit" ref={bouton} onClick={ouvrir} title="Ajouter un autre millésime de ce vin"
    aria-label={`Ajouter un millésime : ${libelle}`} aria-expanded={ouvert}>+</button>;
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      {plus}
      {/* Petit panneau sous le « + » (ou au-dessus), aligné à droite. */}
      {ouvert && (
        <span role="group" aria-label={`Nouveau millésime de ${libelle}`} className="carte-bo" style={{ position: 'fixed', ...place, zIndex: 50,
          display: 'flex', flexDirection: 'column', gap: 6, padding: 10, width: 210, boxShadow: '0 8px 24px rgba(0,0,0,.18)', whiteSpace: 'normal', textAlign: 'left' }}>
          <span className="petit"><b>Nouveau millésime</b></span>
          <span style={{ display: 'flex', gap: 6 }}>
            <input value={annee} onChange={(e) => setAnnee(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="Année" ref={champ}
              aria-label={`Nouveau millésime : ${libelle}`} style={{ width: 72, textAlign: 'center' }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); valider(); } if (e.key === 'Escape') setOuvert(false); }} />
            <button type="button" className="btn sec petit" disabled={enCours || annee.length !== 4} onClick={valider}>{enCours ? '…' : 'Ajouter'}</button>
          </span>
          <span className="petit discret">Même vin, mêmes prix et cases, sans stock.</span>
          {erreur && <span className="petit" style={{ color: 'var(--rouge, #B3261E)' }}>{erreur}</span>}
        </span>
      )}
    </span>
  );
}
