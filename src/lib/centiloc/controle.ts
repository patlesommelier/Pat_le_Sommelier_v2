// Contrôle des frigos : ce que Centiloc voit à l'instant (chaque tag présent ou sorti) à côté de ce que Quid Vinum a
// retenu de WineMS. Les écarts sont signalés : c'est l'outil pour savoir laquelle des vues a raison.
// Sans « server-only » ni base : la comparaison est testée seule.
import type { PlaqueCentiloc, TagCentiloc } from './client';

export interface BouteilleQV { id: string; frigo_id: string; frigo: string; restaurant: string; cycle: number | null; statut: number | null;
  vin: string; millesime: number | null; absente_depuis: string | null }
export type Ecart = 'presente-ici-sortie-centiloc' | 'absente-ici-presente-centiloc' | 'inconnue-ici' | 'inconnue-centiloc' | null;
export interface LigneControle { lien?: string | null; tag: string; vin: string | null; millesime: number | null; centiloc: TagCentiloc['etat'] | null; dernierMouvement: string | null;
  ici: 'presente' | 'absente' | 'inconnue'; absenteDepuis: string | null; ecart: Ecart }
export interface FrigoControle { frigoId: string | null; frigo: string; restaurant: string | null; cycle: number | null; statut: number | null;
  plaque: PlaqueCentiloc | null; plaqueSn: string | null; lignes: LigneControle[]; ecarts: number }

const ecartDe = (centiloc: TagCentiloc['etat'] | null, ici: LigneControle['ici']): Ecart =>
  centiloc == null ? 'inconnue-centiloc'
    : centiloc === 'IN' ? (ici === 'presente' ? null : ici === 'absente' ? 'absente-ici-presente-centiloc' : 'inconnue-ici')
      : centiloc === 'OUT' && ici === 'presente' ? 'presente-ici-sortie-centiloc' : null;

/**
 * Un bloc par frigo de Quid Vinum (sa plaque : celle où Centiloc a vu le plus de ses bouteilles), puis un bloc par plaque
 * que Quid Vinum ne connaît pas et où des tags sont présents. Les tags sortis ou supprimés inconnus ici ne sont pas listés.
 */
export function comparer(tags: TagCentiloc[], plaques: PlaqueCentiloc[], bouteilles: BouteilleQV[], liens: Map<string, string> = new Map()): FrigoControle[] {
  const parUid = new Map(tags.map((t) => [t.uid, t]));
  const frigos = new Map<string, BouteilleQV[]>();
  for (const b of bouteilles) frigos.set(b.frigo_id, [...(frigos.get(b.frigo_id) ?? []), b]);
  const plaquesPrises = new Set<string>();
  const blocs: FrigoControle[] = [];
  for (const [frigoId, siennes] of frigos) {
    const voix = new Map<string, number>();
    for (const b of siennes) { const p = parUid.get(b.id)?.plaque; if (p) voix.set(p, (voix.get(p) ?? 0) + 1); }
    // Le lien enregistré (fixé à la main, ou déduit lors d'un relevé précédent) passe avant la déduction du moment.
    const plaqueSn = liens.get(frigoId) ?? [...voix.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (plaqueSn) plaquesPrises.add(plaqueSn);
    const connues = new Set(siennes.map((b) => b.id));
    const lignes: LigneControle[] = siennes.map((b) => {
      const t = parUid.get(b.id);
      const ici = b.absente_depuis ? 'absente' as const : 'presente' as const;
      return { lien: t?.lien ?? null, tag: b.id, vin: b.vin, millesime: b.millesime, centiloc: t?.etat ?? null, dernierMouvement: t?.dernierMouvement ?? null, ici, absenteDepuis: b.absente_depuis, ecart: ecartDe(t?.etat ?? null, ici) };
    });
    // Tags présents sur la plaque de ce frigo que Quid Vinum ne connaît pas (pas encore envoyés par WineMS, ou déjà vendus ici).
    if (plaqueSn) for (const t of tags) if (t.plaque === plaqueSn && t.etat === 'IN' && !connues.has(t.uid)) {
      lignes.push({ lien: t.lien ?? null, tag: t.uid, vin: null, millesime: null, centiloc: t.etat, dernierMouvement: t.dernierMouvement, ici: 'inconnue', absenteDepuis: null, ecart: 'inconnue-ici' });
    }
    lignes.sort((a, b) => Number(Boolean(b.ecart)) - Number(Boolean(a.ecart)) || (a.vin ?? '~').localeCompare(b.vin ?? '~', 'fr') || a.tag.localeCompare(b.tag));
    const s = siennes[0];
    blocs.push({ frigoId, frigo: s.frigo, restaurant: s.restaurant, cycle: s.cycle, statut: s.statut, plaqueSn, plaque: plaques.find((p) => p.sn === plaqueSn) ?? null,
      lignes, ecarts: lignes.filter((l) => l.ecart).length });
  }
  const connuesIci = new Set(bouteilles.map((b) => b.id));
  for (const p of plaques) {
    if (plaquesPrises.has(p.sn)) continue;
    const lignes: LigneControle[] = tags.filter((t) => t.plaque === p.sn && t.etat === 'IN' && !connuesIci.has(t.uid))
      .map((t) => ({ lien: t.lien ?? null, tag: t.uid, vin: null, millesime: null, centiloc: t.etat, dernierMouvement: t.dernierMouvement, ici: 'inconnue' as const, absenteDepuis: null, ecart: 'inconnue-ici' as const }));
    if (lignes.length) blocs.push({ frigoId: null, frigo: `Plaque ${p.sn}`, restaurant: null, cycle: null, statut: null, plaqueSn: p.sn, plaque: p, lignes, ecarts: lignes.length });
  }
  return blocs.sort((a, b) => b.ecarts - a.ecarts || (a.restaurant ?? '~').localeCompare(b.restaurant ?? '~', 'fr') || a.frigo.localeCompare(b.frigo, 'fr'));
}
