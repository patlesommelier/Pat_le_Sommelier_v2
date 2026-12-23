'use client';
// Formulaire dont le résultat reste affiché sous lui (au lieu du petit message qui disparaît) : pour un texte à recopier,
// comme le jeton d'un boîtier, montré une seule fois.
import { useActionState, type CSSProperties, type ReactNode } from 'react';
import type { Retour } from './FormulaireAdmin';

export function FormulaireResultat({ action, children, className, style }: {
  action: (f: FormData) => Promise<Retour>; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  const [r, envoyer, enCours] = useActionState(async (_: Retour, f: FormData) => action(f), undefined);
  return (
    <form action={envoyer} className={className} style={style} aria-busy={enCours}>
      {children}
      {r?.erreur && <p className="message erreur" role="alert" style={{ margin: 0 }}>{r.erreur}</p>}
      {r?.ok && <p className="message ok" role="status" style={{ margin: 0, userSelect: 'all', wordBreak: 'break-all' }}>{r.ok}</p>}
    </form>
  );
}
