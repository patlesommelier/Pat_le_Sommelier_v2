'use client';
// Historique d'une bouteille à beacon (super-admin) : lieux successifs (vigneron, transport, frigo), températures de la
// bouteille (puce du beacon) et du frigo (beacon de référence), puis l'histogramme des mouvements par période. Deux graphiques
// l'un sous l'autre, sur le même axe du temps ; survol : le détail à cet instant.
import { useRef, useState } from 'react';
import type { Graphique, PointCourbe } from '@/lib/frigos/ble-historique';

const C = {
  bouteille: '#257de0', frigo: '#f47230', critique: '#dc3c3d',
  texte: '#191919', discret: '#666666', grille: '#e7e7e7', axe: '#c2c2c2', lieu: '#f3f1ee', lieuFrigo: '#e8f1fb',
};
const L = 960, G = 52, D = 16; // largeur, marges gauche et droite
const LIEU_H = 24, T_HAUT = 34, T_BAS = 254, H_HAUT = 288, H_BAS = 370, H = 400;

const fmt = (t: number, avecHeure = true) => new Date(t).toLocaleString('fr-BE', {
  timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', ...(avecHeure ? { hour: '2-digit', minute: '2-digit' } : {}) });
const deg = (v: number) => `${v.toFixed(1).replace('.', ',')} °C`;

function chemin(pts: PointCourbe[], x: (t: number) => number, y: (v: number) => number) {
  let d = '', leve = true;
  for (const p of pts) {
    if (!p) { leve = true; continue; }
    d += `${leve ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)} `;
    leve = false;
  }
  return d;
}
const plusProche = (pts: PointCourbe[], t: number, ecart: number) => {
  let mieux: { t: number; v: number } | null = null;
  for (const p of pts) if (p && Math.abs(p.t - t) <= ecart && (!mieux || Math.abs(p.t - t) < Math.abs(mieux.t - t))) mieux = p;
  return mieux;
};

export function GraphiqueBouteille({ g }: { g: Graphique }) {
  const svg = useRef<SVGSVGElement>(null);
  const [survol, setSurvol] = useState<{ t: number; px: number } | null>(null);
  const duree = Math.max(1, g.fin - g.debut);
  const x = (t: number) => G + ((t - g.debut) / duree) * (L - G - D);
  const tMin = Math.floor((g.tempMin ?? 10) - 1), tMax = Math.ceil((g.tempMax ?? 20) + 1);
  const y = (v: number) => T_BAS - ((v - tMin) / Math.max(1, tMax - tMin)) * (T_BAS - T_HAUT);
  const maxMvt = Math.max(1, ...g.periodes.map((p) => p.mouvements));
  const yh = (n: number) => H_BAS - (n / maxMvt) * (H_BAS - H_HAUT);
  const pasT = Math.max(1, Math.ceil((tMax - tMin) / 6));
  const graduationsT: number[] = [];
  for (let v = Math.ceil(tMin / pasT) * pasT; v <= tMax; v += pasT) graduationsT.push(v);
  const graduationsX = Array.from({ length: 6 }, (_, i) => g.debut + (duree * i) / 5);
  const avecHeure = duree < 4 * 86_400_000;

  const bouger = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const vx = ((e.clientX - r.left) / r.width) * L;
    if (vx < G || vx > L - D) return setSurvol(null);
    setSurvol({ t: g.debut + ((vx - G) / (L - G - D)) * duree, px: e.clientX - r.left });
  };
  const ecart = Math.max(30 * 60_000, duree / 200);
  const detail = survol && {
    lieu: g.lieux.find((l) => survol.t >= l.debut - ecart && survol.t <= l.fin + ecart)?.lieu ?? 'Pas entendue',
    bouteille: plusProche(g.bouteille, survol.t, ecart),
    frigo: plusProche(g.frigo, survol.t, ecart),
    periode: g.periodes.find((p) => survol.t >= p.debut && survol.t < p.fin),
  };
  const largeurBarre = Math.max(2, ((L - G - D) * g.pasPeriode) / duree - 2);

  return (
    <div className="pile" style={{ gap: 8 }}>
      <div className="petit" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, color: C.discret }} aria-hidden>
        <span><span style={{ display: 'inline-block', width: 16, height: 2, background: C.bouteille, verticalAlign: 'middle', marginRight: 6 }} />Bouteille (puce du beacon)</span>
        {g.frigo.length > 0 && <span><span style={{ display: 'inline-block', width: 16, height: 2, background: C.frigo, verticalAlign: 'middle', marginRight: 6 }} />Frigo (beacon de référence)</span>}
        <span><span style={{ color: C.critique, fontWeight: 700 }}>⚠</span> alerte « manipulée sans sortir »</span>
      </div>
      <div style={{ position: 'relative' }}>
        <svg ref={svg} viewBox={`0 0 ${L} ${H}`} width="100%" role="img" style={{ display: 'block', touchAction: 'none', fontFamily: 'inherit' }}
          aria-label="Températures de la bouteille et du frigo, et mouvements de la bouteille dans le temps"
          onPointerMove={bouger} onPointerLeave={() => setSurvol(null)}>
          {/* Lieux successifs */}
          {g.lieux.map((l, i) => {
            const x1 = x(l.debut), w = Math.max(2, x(l.fin) - x1);
            return <g key={i}>
              <rect x={x1} y={0} width={w} height={LIEU_H} rx={4} fill={l.frigo ? C.lieuFrigo : C.lieu} />
              {w > 70 && <text x={x1 + 6} y={16} fontSize={12} fill={C.texte}>{l.lieu.length > w / 7 ? `${l.lieu.slice(0, Math.floor(w / 7) - 1)}…` : l.lieu}</text>}
            </g>;
          })}
          {/* Températures */}
          {graduationsT.map((v) => <g key={v}>
            <line x1={G} x2={L - D} y1={y(v)} y2={y(v)} stroke={C.grille} strokeWidth={1} />
            <text x={G - 8} y={y(v) + 4} fontSize={11} fill={C.discret} textAnchor="end">{v} °C</text>
          </g>)}
          {g.evenements.filter((e) => e.type !== 'alerte').map((e, i, liste) => {
            // « Posée » souvent quelques minutes après « Arrivée » : son libellé passe dessous pour ne pas le chevaucher.
            const proche = i > 0 && x(e.t) - x(liste[i - 1].t) < 60;
            return <g key={i}>
              <line x1={x(e.t)} x2={x(e.t)} y1={T_HAUT - 4} y2={H_BAS} stroke={C.axe} strokeDasharray="3 3" />
              <text x={x(e.t) + 4} y={T_HAUT + (proche ? 22 : 8)} fontSize={11} fill={C.discret}>{e.type === 'arrivee' ? 'Arrivée' : e.type === 'posee' ? 'Posée' : 'Sortie'}</text>
            </g>;
          })}
          <path d={chemin(g.frigo, x, y)} fill="none" stroke={C.frigo} strokeWidth={2} strokeLinejoin="round" />
          <path d={chemin(g.bouteille, x, y)} fill="none" stroke={C.bouteille} strokeWidth={2} strokeLinejoin="round" />
          {g.evenements.filter((e) => e.type === 'alerte').map((e, i) =>
            <text key={i} x={x(e.t)} y={T_BAS - 4} fontSize={13} fill={C.critique} textAnchor="middle" fontWeight={700}>⚠</text>)}
          <line x1={G} x2={L - D} y1={T_BAS} y2={T_BAS} stroke={C.axe} />
          {/* Histogramme des mouvements */}
          <text x={G} y={H_HAUT - 10} fontSize={11} fill={C.discret}>Mouvements par {libellePas(g.pasPeriode)}</text>
          <text x={G - 8} y={H_HAUT + 4} fontSize={11} fill={C.discret} textAnchor="end">{maxMvt}</text>
          <line x1={G} x2={L - D} y1={H_HAUT} y2={H_HAUT} stroke={C.grille} />
          {g.periodes.filter((p) => p.mouvements > 0).map((p, i) => {
            const bx = x(p.debut) + 1, by = yh(p.mouvements), bh = H_BAS - by, r = Math.min(4, largeurBarre / 2, bh);
            return <g key={i}>
              <path d={`M${bx},${H_BAS} V${by + r} Q${bx},${by} ${bx + r},${by} H${bx + largeurBarre - r} Q${bx + largeurBarre},${by} ${bx + largeurBarre},${by + r} V${H_BAS} Z`} fill={C.bouteille} />
              {p.alertes > 0 && <text x={bx + largeurBarre / 2} y={by - 3} fontSize={11} fill={C.critique} textAnchor="middle" fontWeight={700}>⚠</text>}
            </g>;
          })}
          <line x1={G} x2={L - D} y1={H_BAS} y2={H_BAS} stroke={C.axe} />
          {graduationsX.map((t, i) => <text key={i} x={x(t)} y={H_BAS + 18} fontSize={11} fill={C.discret} textAnchor={i === 0 ? 'start' : i === 5 ? 'end' : 'middle'}>{fmt(t, avecHeure)}</text>)}
          {survol && <line x1={x(survol.t)} x2={x(survol.t)} y1={0} y2={H_BAS} stroke={C.discret} strokeWidth={1} />}
          {detail?.bouteille && <circle cx={x(detail.bouteille.t)} cy={y(detail.bouteille.v)} r={4} fill={C.bouteille} stroke="#fff" strokeWidth={2} />}
          {detail?.frigo && <circle cx={x(detail.frigo.t)} cy={y(detail.frigo.v)} r={4} fill={C.frigo} stroke="#fff" strokeWidth={2} />}
        </svg>
        {survol && detail && (
          <div className="petit" style={{ position: 'absolute', top: 30, left: Math.min(survol.px + 12, (svg.current?.clientWidth ?? 600) - 220), width: 210, pointerEvents: 'none',
            background: '#fff', border: `1px solid ${C.axe}`, borderRadius: 6, padding: '6px 8px', boxShadow: '0 2px 6px rgba(0,0,0,.08)', color: C.texte }}>
            <div style={{ color: C.discret }}>{fmt(survol.t)}</div>
            <div><b>{detail.lieu}</b></div>
            <div><b>{detail.bouteille ? deg(detail.bouteille.v) : '—'}</b> <span style={{ color: C.discret }}>bouteille</span></div>
            {g.frigo.length > 0 && <div><b>{detail.frigo ? deg(detail.frigo.v) : '—'}</b> <span style={{ color: C.discret }}>frigo</span></div>}
            {detail.periode && <div><b>{detail.periode.mouvements}</b> <span style={{ color: C.discret }}>mouvement(s) du {fmt(detail.periode.debut)} au {fmt(detail.periode.fin)}{detail.periode.alertes ? ` · ⚠ ${detail.periode.alertes} alerte(s)` : ''}</span></div>}
          </div>)}
      </div>
    </div>
  );
}

function libellePas(ms: number) {
  const h = ms / 3_600_000;
  if (h < 24) return h === 1 ? 'heure' : `${h} heures`;
  const j = h / 24;
  return j === 1 ? 'jour' : j === 7 ? 'semaine' : `${j} jours`;
}
