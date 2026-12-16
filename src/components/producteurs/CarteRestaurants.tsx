'use client';
// Carte des restaurants du portail des producteurs (Leaflet, fond OpenStreetMap) : un repère par restaurant, avec le nombre
// de bouteilles du producteur ; un clic ouvre le contenu de ses frigos, et « Voir le détail » mène à sa fiche plus bas.
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface PointRestaurant {
  id: string; nom: string; ville: string | null; latitude: number; longitude: number; total: number;
  frigos: { nom: string; temperature: number | null; vins: { libelle: string; n: number }[] }[];
}

const degres = (n: number) => `${n.toFixed(1).replace('.', ',')} °C`;

/** Contenu de la bulle, construit en éléments (jamais en HTML assemblé) : les noms viennent de la base. */
function bulle(r: PointRestaurant) {
  const el = (tag: string, classe?: string, texte?: string) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texte) e.textContent = texte; return e; };
  const racine = el('div', 'pp-bulle');
  racine.append(el('strong', 'pp-bulle-nom', r.nom), el('span', 'pp-bulle-ville', [r.ville, `${r.total} bouteille${r.total > 1 ? 's' : ''}`].filter(Boolean).join(' · ')));
  for (const f of r.frigos) {
    const bloc = el('div', 'pp-bulle-frigo');
    bloc.append(el('span', 'pp-bulle-frigo-nom', f.temperature != null ? `${f.nom} · ${degres(f.temperature)}` : f.nom));
    const liste = el('ul');
    for (const v of f.vins) liste.append(el('li', undefined, `${v.n} × ${v.libelle}`));
    bloc.append(liste);
    racine.append(bloc);
  }
  const lien = el('a', 'pp-bulle-lien', 'Voir le détail et les températures →') as HTMLAnchorElement;
  lien.href = `#restaurant-${r.id}`;
  racine.append(lien);
  return racine;
}

export function CarteRestaurants({ points }: { points: PointRestaurant[] }) {
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let carte: import('leaflet').Map | undefined;
    let fini = false;
    (async () => {
      const L = await import('leaflet');
      if (fini || !boite.current) return;
      carte = L.map(boite.current, { scrollWheelZoom: false, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(carte);
      const reperes = points.map((r) => {
        const icone = L.divIcon({ className: 'pp-repere', html: `<span>${r.total}</span>`, iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16] });
        return L.marker([r.latitude, r.longitude], { icon: icone, title: r.nom, keyboard: true })
          .bindPopup(() => bulle(r), { maxWidth: 280, minWidth: 200 }).addTo(carte!);
      });
      if (points.length === 1) carte.setView([points[0].latitude, points[0].longitude], 14);
      else carte.fitBounds(L.featureGroup(reperes).getBounds(), { padding: [36, 36], maxZoom: 14 });
    })();
    return () => { fini = true; carte?.remove(); };
  }, [points]);
  return <div ref={boite} className="pp-carte" role="region" aria-label="Carte des restaurants où se trouvent vos bouteilles" />;
}
