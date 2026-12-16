// Graphiques du portail des producteurs, dessinés côté serveur en SVG : la température d'un frigo sur 7 jours, et les
// bouteilles consommées par mois.

const nombre = (n: number) => n.toFixed(1).replace('.', ',');
const jour = (d: Date) => d.toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Brussels' });

/** Plage de service des frigos (alertes en dehors) : voir lib/alertes/frigos.ts. */
const MIN = 4, MAX = 20;

/** Courbe de température sur `jours` jours ; les pointillés marquent 4 et 20 °C quand ils tombent dans l'échelle. */
/** Deux dessins : large (ordinateur) et étroit (téléphone, un jour sur deux), pour que le texte reste lisible ; le CSS montre le bon. */
export function CourbeTemperature({ mesures, jours = 7 }: { mesures: { mesure_le: string; temperature: number }[]; jours?: number }) {
  return <>{dessinCourbe(mesures, jours, false)}{dessinCourbe(mesures, jours, true)}</>;
}

function dessinCourbe(mesures: { mesure_le: string; temperature: number }[], jours: number, etroit: boolean) {
  if (mesures.length < 2) return <p className="pp-vide">L’historique des températures se remplit à chaque relevé du frigo : la courbe apparaîtra d’ici quelques heures.</p>;
  const W = etroit ? 360 : 760, H = etroit ? 170 : 150, G = 34, D = 8, HAUT = 10, BAS = 24;
  const fin = Date.now(), debut = fin - jours * 864e5;
  const t = mesures.map((m) => m.temperature);
  const bas = Math.floor(Math.min(...t) - 1), haut = Math.ceil(Math.max(...t) + 1);
  const x = (d: number) => G + ((d - debut) / (fin - debut)) * (W - G - D);
  const y = (v: number) => HAUT + (1 - (v - bas) / (haut - bas || 1)) * (H - HAUT - BAS);
  const points = mesures.map((m) => `${x(new Date(m.mesure_le).getTime()).toFixed(1)},${y(m.temperature).toFixed(1)}`).join(' ');
  const graduations = [bas, Math.round((bas + haut) / 2), haut];
  const jours7 = Array.from({ length: jours }, (_, i) => new Date(debut + (i + 1) * 864e5));
  const derniere = mesures[mesures.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`pp-courbe ${etroit ? 'pp-etroit' : 'pp-large'}`} role="img" aria-hidden={etroit || undefined}
      aria-label={`Température sur ${jours} jours : de ${nombre(Math.min(...t))} à ${nombre(Math.max(...t))} °C, dernière mesure ${nombre(derniere.temperature)} °C`}>
      {graduations.map((g) => <g key={g}><line x1={G} x2={W - D} y1={y(g)} y2={y(g)} className="pp-grille" /><text x={G - 6} y={y(g) + 4} textAnchor="end">{g}°</text></g>)}
      {[MIN, MAX].filter((s) => s > bas && s < haut).map((s) => <line key={s} x1={G} x2={W - D} y1={y(s)} y2={y(s)} className="pp-seuil" />)}
      {jours7.filter((_, i) => !etroit || i % 2 === (jours % 2 ? 0 : 1)).map((d) => <text key={d.getTime()} x={x(d.getTime() - 432e5)} y={H - 6} textAnchor="middle">{jour(d)}</text>)}
      <polyline points={points} className="pp-ligne" />
      <circle cx={x(new Date(derniere.mesure_le).getTime())} cy={y(derniere.temperature)} r={3.5} className="pp-point" />
    </svg>
  );
}

/** Barres : bouteilles consommées chaque mois (12 mois). */
export function BarresMois({ mois }: { mois: { mois: string; n: number }[] }) {
  return <>{dessinBarres(mois, false)}{dessinBarres(mois, true)}</>;
}

function dessinBarres(mois: { mois: string; n: number }[], etroit: boolean) {
  const W = etroit ? 360 : 860, H = etroit ? 190 : 170, G = 8, HAUT = 18, BAS = 26;
  const max = Math.max(1, ...mois.map((m) => m.n));
  const pas = (W - 2 * G) / mois.length, large = pas * 0.62;
  const nom = (m: string) => { const n = new Date(`${m}-15`).toLocaleDateString('fr-BE', { month: 'short' }).replace('.', ''); return etroit ? n.slice(0, 1).toUpperCase() : n; };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`pp-barres ${etroit ? 'pp-etroit' : 'pp-large'}`} role="img" aria-hidden={etroit || undefined}
      aria-label={`Bouteilles consommées par mois : ${mois.map((m) => `${nom(m.mois)} ${m.n}`).join(', ')}`}>
      <line x1={G} x2={W - G} y1={H - BAS} y2={H - BAS} className="pp-grille" />
      {mois.map((m, i) => {
        const h = (m.n / max) * (H - HAUT - BAS), cx = G + i * pas + pas / 2;
        return (
          <g key={m.mois}>
            {m.n > 0 && <rect x={cx - large / 2} y={H - BAS - h} width={large} height={h} rx={2} className="pp-barre" />}
            {m.n > 0 && <text x={cx} y={H - BAS - h - 5} textAnchor="middle" className="pp-valeur">{m.n}</text>}
            <text x={cx} y={H - 8} textAnchor="middle">{nom(m.mois)}</text>
          </g>);
      })}
    </svg>
  );
}
