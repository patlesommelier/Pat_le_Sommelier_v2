'use client';
// Tension de la pile d'un beacon dans le temps (super-admin, page « Détail ») : une seule courbe, moyenne par heure ;
// survol : la tension et le pourcentage approximatif à cet instant.
import { useRef, useState } from 'react';
import { pourcentagePile, volts, type CourbePile } from '@/lib/frigos/ble-historique';

const C = { ligne: '#257de0', texte: '#191919', discret: '#666666', grille: '#e7e7e7', axe: '#c2c2c2' };
const L = 960, H = 220, G = 52, D = 16, HAUT = 12, BAS = 190;
const fmt = (t: number, avecHeure = true) => new Date(t).toLocaleString('fr-BE', {
  timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', ...(avecHeure ? { hour: '2-digit', minute: '2-digit' } : {}) });

export function GraphiquePile({ c }: { c: CourbePile }) {
  const svg = useRef<SVGSVGElement>(null);
  const [survol, setSurvol] = useState<{ t: number; mv: number; px: number } | null>(null);
  const duree = Math.max(3_600_000, c.fin - c.debut);
  const x = (t: number) => G + ((t - c.debut) / duree) * (L - G - D);
  // Échelle d'au moins 0,1 V autour des valeurs, par pas de 0,02 V : une petite baisse reste lisible sans être grossie.
  const vMin = Math.floor((Math.min(c.min, c.max - 100) - 10) / 20) * 20, vMax = Math.ceil((c.max + 10) / 20) * 20;
  const y = (mv: number) => BAS - ((mv - vMin) / Math.max(20, vMax - vMin)) * (BAS - HAUT);
  const pas = Math.max(20, Math.ceil((vMax - vMin) / 5 / 20) * 20);
  const graduations: number[] = [];
  for (let v = vMin; v <= vMax; v += pas) graduations.push(v);
  const avecHeure = duree < 4 * 86_400_000;
  let d = '';
  c.points.forEach((p, i) => { d += `${i === 0 || c.trous.includes(i) ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.mv).toFixed(1)} `; });

  const bouger = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const vx = ((e.clientX - r.left) / r.width) * L;
    if (vx < G || vx > L - D) return setSurvol(null);
    const t = c.debut + ((vx - G) / (L - G - D)) * duree;
    let mieux = c.points[0];
    for (const p of c.points) if (Math.abs(p.t - t) < Math.abs(mieux.t - t)) mieux = p;
    setSurvol({ t: mieux.t, mv: mieux.mv, px: (x(mieux.t) / L) * r.width });
  };

  return (
    <div style={{ position: 'relative' }}>
      <svg ref={svg} viewBox={`0 0 ${L} ${H}`} width="100%" role="img" style={{ display: 'block', touchAction: 'none', fontFamily: 'inherit' }}
        aria-label={`Tension de la pile : ${volts(c.premierJour)} le premier jour, ${volts(c.dernierJour)} le dernier jour`}
        onPointerMove={bouger} onPointerLeave={() => setSurvol(null)}>
        {graduations.map((v) => <g key={v}>
          <line x1={G} x2={L - D} y1={y(v)} y2={y(v)} stroke={C.grille} />
          <text x={G - 8} y={y(v) + 4} fontSize={12} textAnchor="end" fill={C.discret}>{(v / 1000).toFixed(2).replace('.', ',')}</text>
        </g>)}
        <line x1={G} x2={L - D} y1={BAS} y2={BAS} stroke={C.axe} />
        {Array.from({ length: 5 }, (_, i) => c.debut + (duree * i) / 4).map((t, i) => (
          <text key={i} x={x(t)} y={BAS + 20} fontSize={12} fill={C.discret} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>{fmt(t, avecHeure)}</text>))}
        <path d={d} fill="none" stroke={C.ligne} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {c.points.length === 1 && <circle cx={x(c.points[0].t)} cy={y(c.points[0].mv)} r={4} fill={C.ligne} />}
        {survol && <>
          <line x1={x(survol.t)} x2={x(survol.t)} y1={HAUT} y2={BAS} stroke={C.axe} strokeDasharray="3 3" />
          <circle cx={x(survol.t)} cy={y(survol.mv)} r={5} fill={C.ligne} stroke="#fff" strokeWidth={2} />
        </>}
      </svg>
      {survol && (
        <div className="petit" style={{ position: 'absolute', top: 4, left: Math.min(survol.px + 12, 9999), transform: survol.px > 600 ? 'translateX(calc(-100% - 24px))' : undefined,
          background: '#fff', border: `1px solid ${C.grille}`, borderRadius: 6, padding: '6px 10px', pointerEvents: 'none', whiteSpace: 'nowrap', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
          <div style={{ color: C.discret }}>{fmt(survol.t)}</div>
          <b style={{ color: C.texte }}>{volts(survol.mv)}</b> <span style={{ color: C.discret }}>· ≈ {pourcentagePile(survol.mv)} %</span>
        </div>)}
    </div>
  );
}
