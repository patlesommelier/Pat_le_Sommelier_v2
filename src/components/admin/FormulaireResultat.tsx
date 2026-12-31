'use client';
// Formulaire dont le résultat reste affiché sous lui (au lieu du petit message qui disparaît) : pour un texte à recopier,
// comme le jeton d'un boîtier, montré une seule fois.
import { useActionState, useState, type CSSProperties, type ReactNode } from 'react';
import type { Retour } from './FormulaireAdmin';

export function FormulaireResultat({ action, children, className, style }: {
  action: (f: FormData) => Promise<Retour>; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  const [r, envoyer, enCours] = useActionState(async (_: Retour, f: FormData) => action(f), undefined);
  return (
    <form action={envoyer} className={className} style={style} aria-busy={enCours}>
      {children}
      {r?.erreur && <p className="message erreur" role="alert" style={{ margin: 0 }}>{r.erreur}</p>}
      {r?.ok && <p className="message ok" role="status" style={{ margin: 0, wordBreak: 'break-word' }}>{r.ok}</p>}
      {r?.copier && <ACopier texte={r.copier} />}
    </form>
  );
}

/** Texte à recopier : seul dans son cadre (sélection d'un clic), avec un bouton qui le copie. */
function ACopier({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', maxWidth: '100%' }}>
      <code style={{ userSelect: 'all', wordBreak: 'break-all', padding: '6px 8px', border: '1px solid var(--ligne)', borderRadius: 6, background: '#fff' }}>{texte}</code>
      <button type="button" className="btn petit" onClick={() => { navigator.clipboard?.writeText(texte).then(() => setCopie(true), () => setCopie(false)); }}>
        {copie ? 'Copié ✓' : 'Copier'}
      </button>
    </div>
  );
}
