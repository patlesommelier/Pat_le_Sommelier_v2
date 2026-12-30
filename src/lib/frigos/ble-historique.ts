// Historique d'une bouteille à beacon, du vigneron au frigo : prépare le graphique du super-admin (températures de la
// bouteille et du frigo, lieux, mouvements par période). Sans base : les points sont passés en paramètre, testé seul.

export interface PointHistorique { le: string; lieu: string | null; frigo_id: string | null; temp_c: number | null; evenement: string | null }
export interface PointReference { le: string; frigo_id: string; temp_c: number | null }

/** Un point d'une courbe de température ; null : trou (beacon pas entendu), la courbe s'interrompt. */
export type PointCourbe = { t: number; v: number } | null;
export interface Lieu { debut: number; fin: number; lieu: string; frigo: boolean }
export interface Periode { debut: number; fin: number; mouvements: number; alertes: number }
export interface Evenement { t: number; type: 'arrivee' | 'posee' | 'sortie' | 'alerte'; lieu: string | null }

export interface Graphique {
  debut: number; fin: number;
  lieux: Lieu[];
  bouteille: PointCourbe[];
  frigo: PointCourbe[];
  periodes: Periode[];
  pasPeriode: number;
  evenements: Evenement[];
  tempMin: number | null; tempMax: number | null;
}

/** Plus de 45 minutes sans relevé (un point toutes les 15 minutes) : le beacon n'était pas entendu. */
export const TROU_MS = 45 * 60_000;
const PAS = [3_600_000, 3 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000, 86_400_000, 2 * 86_400_000, 7 * 86_400_000, 14 * 86_400_000, 30 * 86_400_000];
/** Durée d'une barre de l'histogramme des mouvements : la plus courte qui donne au plus 60 barres. */
export const pasDePeriode = (duree: number) => PAS.find((p) => duree / p <= 60) ?? PAS[PAS.length - 1];

/** Courbe : points dans l'ordre, trous marqués, et au plus « max » points (moyenne par tranche au-delà). */
function courbe(points: { t: number; v: number }[], max = 1200): PointCourbe[] {
  const tries = [...points].sort((a, b) => a.t - b.t);
  let pts = tries;
  if (tries.length > max) {
    const pas = (tries[tries.length - 1].t - tries[0].t) / max;
    const tranches = new Map<number, { t: number; v: number; n: number }>();
    for (const p of tries) {
      const k = Math.floor((p.t - tries[0].t) / pas);
      const tr = tranches.get(k) ?? { t: 0, v: 0, n: 0 };
      tr.t += p.t; tr.v += p.v; tr.n += 1;
      tranches.set(k, tr);
    }
    pts = [...tranches.values()].map((tr) => ({ t: tr.t / tr.n, v: tr.v / tr.n }));
  }
  const sortie: PointCourbe[] = [];
  pts.forEach((p, i) => {
    if (i > 0 && p.t - pts[i - 1].t > TROU_MS) sortie.push(null);
    sortie.push({ t: p.t, v: Math.round(p.v * 10) / 10 });
  });
  return sortie;
}

export function preparerGraphique(points: PointHistorique[], references: PointReference[], maintenant = new Date()): Graphique | null {
  const pts = points.map((p) => ({ ...p, t: new Date(p.le).getTime() })).filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  if (!pts.length) return null;
  const debut = pts[0].t;
  const fin = Math.max(pts[pts.length - 1].t, Math.min(maintenant.getTime(), pts[pts.length - 1].t + TROU_MS));

  // Lieux successifs (un trou de plus de 45 minutes coupe aussi le lieu : « pas entendue »).
  const lieux: Lieu[] = [];
  for (const p of pts) {
    if (p.evenement === 'sortie') continue;
    const nom = p.lieu ?? 'Lieu inconnu';
    const dernier = lieux[lieux.length - 1];
    if (dernier && dernier.lieu === nom && p.t - dernier.fin <= TROU_MS) dernier.fin = p.t;
    else lieux.push({ debut: p.t, fin: p.t, lieu: nom, frigo: Boolean(p.frigo_id) });
  }
  for (const l of lieux) if (l.fin === l.debut) l.fin = l.debut + 15 * 60_000; // un seul relevé : un quart d'heure

  const bouteille = courbe(pts.filter((p) => p.temp_c != null && p.evenement !== 'sortie').map((p) => ({ t: p.t, v: Number(p.temp_c) })));

  // Température du frigo : son beacon de référence, seulement pendant que la bouteille était dans ce frigo.
  const TRANCHE = 20 * 60_000;
  const sejours = new Set(pts.filter((p) => p.frigo_id).map((p) => `${p.frigo_id}|${Math.floor(p.t / TRANCHE)}`));
  const dansCeFrigo = (t: number, frigo: string) => [-1, 0, 1].some((d) => sejours.has(`${frigo}|${Math.floor(t / TRANCHE) + d}`));
  const frigo = courbe(references.map((r) => ({ ...r, t: new Date(r.le).getTime() }))
    .filter((r) => r.temp_c != null && r.t >= debut && r.t <= fin && dansCeFrigo(r.t, r.frigo_id)).map((r) => ({ t: r.t, v: Number(r.temp_c) })));

  // Histogramme : mouvements et alertes par période.
  const pasPeriode = pasDePeriode(fin - debut);
  const origine = Math.floor(debut / pasPeriode) * pasPeriode;
  const periodes: Periode[] = [];
  for (let d = origine; d < fin; d += pasPeriode) periodes.push({ debut: d, fin: d + pasPeriode, mouvements: 0, alertes: 0 });
  for (const p of pts) {
    if (p.evenement !== 'mouvement' && p.evenement !== 'alerte') continue;
    const per = periodes[Math.floor((p.t - origine) / pasPeriode)];
    if (!per) continue;
    per.mouvements += 1;
    if (p.evenement === 'alerte') per.alertes += 1;
  }

  const evenements: Evenement[] = pts.filter((p) => p.evenement === 'arrivee' || p.evenement === 'posee' || p.evenement === 'sortie' || p.evenement === 'alerte')
    .map((p) => ({ t: p.t, type: p.evenement as Evenement['type'], lieu: p.lieu }));

  const temps = [...bouteille, ...frigo].filter((p): p is { t: number; v: number } => p !== null).map((p) => p.v);
  return {
    debut, fin, lieux, bouteille, frigo, periodes, pasPeriode, evenements,
    tempMin: temps.length ? Math.min(...temps) : null, tempMax: temps.length ? Math.max(...temps) : null,
  };
}

/** Courbe de la pile d'un beacon : moyenne par heure (la tension varie un peu avec la température), interrompue après
 * 6 heures sans relevé. Avec la tension moyenne du premier et du dernier jour pour lire la baisse. null : aucun relevé. */
export interface CourbePile { points: { t: number; mv: number }[]; trous: number[]; debut: number; fin: number; min: number; max: number;
  premierJour: number; dernierJour: number }
export function courbePile(releves: { le: string; batterie_mv: number }[]): CourbePile | null {
  const heures = new Map<number, { s: number; n: number }>();
  for (const r of releves) {
    const t = new Date(r.le).getTime();
    if (!Number.isFinite(t) || !(r.batterie_mv > 0)) continue;
    const h = Math.floor(t / 3_600_000) * 3_600_000;
    const c = heures.get(h) ?? { s: 0, n: 0 };
    c.s += r.batterie_mv; c.n++;
    heures.set(h, c);
  }
  if (!heures.size) return null;
  const points = [...heures.entries()].sort((a, b) => a[0] - b[0]).map(([h, c]) => ({ t: h + 1_800_000, mv: Math.round(c.s / c.n) }));
  const trous: number[] = [];
  for (let i = 1; i < points.length; i++) if (points[i].t - points[i - 1].t > 6 * 3_600_000) trous.push(i);
  const moyenne = (pts: typeof points) => Math.round(pts.reduce((a, p) => a + p.mv, 0) / pts.length);
  const debut = points[0].t, fin = points[points.length - 1].t;
  return { points, trous, debut, fin, min: Math.min(...points.map((p) => p.mv)), max: Math.max(...points.map((p) => p.mv)),
    premierJour: moyenne(points.filter((p) => p.t < debut + 86_400_000)), dernierJour: moyenne(points.filter((p) => p.t > fin - 86_400_000)) };
}

/**
 * Pourcentage approximatif de la pile d'un beacon (pile bouton au lithium, 3 V) d'après sa tension : elle reste presque
 * stable la plus grande partie de sa vie puis chute à la fin, d'où une courbe plutôt qu'une règle de trois. Le froid du
 * frigo la fait aussi baisser un peu : à lire comme une indication. null : tension inconnue.
 */
const COURBE_PILE: [number, number][] = [[3000, 100], [2950, 90], [2900, 80], [2850, 70], [2800, 60], [2750, 50], [2700, 40], [2600, 25], [2500, 15], [2400, 8], [2200, 2], [2000, 0]];
export function pourcentagePile(mv: number | null | undefined): number | null {
  if (mv == null || !Number.isFinite(mv) || mv <= 0) return null;
  if (mv >= COURBE_PILE[0][0]) return 100;
  for (let i = 1; i < COURBE_PILE.length; i++) {
    const [v1, p1] = COURBE_PILE[i - 1], [v2, p2] = COURBE_PILE[i];
    if (mv >= v2) return Math.round(p2 + ((mv - v2) / (v1 - v2)) * (p1 - p2));
  }
  return 0;
}

/** Tension lisible : 2931 → « 2,93 V ». */
export const volts = (mv: number) => `${(mv / 1000).toFixed(2).replace('.', ',')} V`;
