/** Un vin sans texte après un essai n'est repris qu'après ce délai : la synchronisation passe chaque minute. */
export const REPRISE_MS = 6 * 60 * 60 * 1000;
/** Les vins à écrire maintenant, parmi ceux sans texte : ni essayés récemment, ni déjà en cours (limite de vins par passage). */
export function aEcrire(ids: string[], maintenant: number, dernierEssai: (id: string) => number | undefined, max = 6): string[] {
  return ids.filter((id) => { const e = dernierEssai(id); return e === undefined || maintenant - e >= REPRISE_MS; }).slice(0, max);
}

