'use client';
// Diaporama de la formation de l'équipe : une diapositive à la fois, flèches du clavier, glissement du doigt, plein écran.
import './equipe.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Diapo } from '@/lib/equipe/contenu';

export function Diaporama({ diapos, nom, couleur, logo, fin }: { diapos: Diapo[]; nom: string; couleur: string; logo?: string | null; fin?: () => Promise<void> }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const toucher = useRef<number | null>(null);
  const finVue = useRef(false);
  const aller = useCallback((n: number) => setI(Math.max(0, Math.min(diapos.length - 1, n))), [diapos.length]);
  useEffect(() => {
    const clavier = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); setI((x) => Math.min(diapos.length - 1, x + 1)); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    };
    window.addEventListener('keydown', clavier);
    return () => window.removeEventListener('keydown', clavier);
  }, [diapos.length]);
  // Dernière diapositive atteinte : la formation compte comme suivie.
  useEffect(() => { if (i === diapos.length - 1 && fin && !finVue.current) { finVue.current = true; void fin(); } }, [i, diapos.length, fin]);
  const d = diapos[i];
  if (!d) return null;
  return (
    <div ref={ref} className="eq-diaporama" style={{ '--eq-c': couleur } as React.CSSProperties}
      onTouchStart={(e) => { toucher.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const x = toucher.current; toucher.current = null; if (x == null) return; const dx = e.changedTouches[0].clientX - x; if (Math.abs(dx) > 50) aller(i + (dx < 0 ? 1 : -1)); }}>
      <section className={`eq-cadre ${i === 0 ? 'eq-premiere' : ''}`} aria-roledescription="diapositive" aria-label={`${i + 1} sur ${diapos.length}`}>
        <div className="eq-haut">{logo ? <img src={logo} alt={nom} /> : <span>{nom}</span>}<span>{i + 1} / {diapos.length}</span></div>
        {d.surtitre && <p className="eq-surtitre">{d.surtitre}</p>}
        <h2 className="eq-titre">{d.titre}</h2>
        {d.texte && !d.conseils && <p className="eq-texte">{d.texte}</p>}
        {d.chiffres && <div className="eq-chiffres">{d.chiffres.map((c) => <div key={c.libelle}><b>{c.n}</b><span>{c.libelle}</span></div>)}</div>}
        {d.points && <ul className="eq-points">{d.points.map((p, k) => <li key={k}><b>{p.titre}</b>{p.note ? <span className="eq-prix">{p.note}</span> : <span />}{p.detail && <small>{p.detail}</small>}</li>)}</ul>}
        {d.accords && <div className="eq-accords">{d.accords.map((a, k) => (
          <div className="eq-accord" key={k}>
            <div className="eq-plat">{a.plat}</div>
            <div className="eq-vin">{a.vin}</div>
            {a.pourquoi && <p>{a.pourquoi}</p>}
            {a.autres && <p className="eq-autres">Aussi : {a.autres}</p>}
          </div>))}</div>}
        {d.conseils && <><ol className="eq-conseils">{d.conseils.map((c) => <li key={c}>{c}</li>)}</ol>{d.texte && <p className="eq-texte"><b>{d.texte}</b></p>}</>}
      </section>
      <nav className="eq-nav" aria-label="Diapositives">
        <button type="button" className="eq-bouton" onClick={() => aller(i - 1)} disabled={i === 0}>← Précédent</button>
        <div className="eq-points-nav">{diapos.map((x, k) => <button key={k} type="button" aria-label={`Diapositive ${k + 1} : ${x.titre}`} aria-current={k === i} onClick={() => aller(k)} />)}</div>
        <button type="button" className="eq-bouton" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : ref.current?.requestFullscreen())}>Plein écran</button>
        <button type="button" className="eq-bouton plein" onClick={() => aller(i + 1)} disabled={i === diapos.length - 1}>Suivant →</button>
      </nav>
    </div>
  );
}
