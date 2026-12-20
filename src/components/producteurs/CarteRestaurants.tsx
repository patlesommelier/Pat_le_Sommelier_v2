'use client';
// Carte des restaurants du portail des producteurs (Leaflet, fond OpenStreetMap). Au-dessus, deux menus : un vin, un pays.
// Un repère par restaurant (le nombre de bouteilles retenues) ; un clic ouvre ses frigos — logo du restaurant à côté de son
// nom, étiquette à côté de chaque vin. Sous la carte, les mêmes restaurants en liste, avec un lien vers leurs frigos.
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface VinCarte { vin_id: string; libelle: string; millesime: number | string | null; n: number; etiquette: string | null }
export interface PointRestaurant {
  id: string; nom: string; ville: string | null; pays: string | null; latitude: number | null; longitude: number | null;
  couleur: string; logo: string | null;
  frigos: { nom: string; temperature: number | null; vins: VinCarte[] }[];
}
export interface ChoixVin { id: string; libelle: string }

const degres = (n: number) => `${n.toFixed(1).replace('.', ',')} °C`;
const bouteilles = (n: number) => `${n} bouteille${n > 1 ? 's' : ''}`;

/** Le restaurant vu à travers les filtres : seulement les vins retenus, et leur total. */
function filtrer(r: PointRestaurant, vin: string) {
  const frigos = r.frigos.map((f) => ({ ...f, vins: f.vins.filter((v) => !vin || v.vin_id === vin) })).filter((f) => f.vins.length);
  return { ...r, frigos, total: frigos.reduce((n, f) => n + f.vins.reduce((m, v) => m + v.n, 0), 0) };
}

/** Pastille du restaurant : son logo sur sa couleur, comme dans son app (sans logo, son initiale). */
function Pastille({ r, taille = 34 }: { r: Pick<PointRestaurant, 'nom' | 'couleur' | 'logo'>; taille?: number }) {
  return (
    <span className="pp-pastille" style={{ background: r.couleur, width: taille, height: taille }} aria-hidden="true">
      {r.logo ? <img src={r.logo} alt="" /> : <b>{r.nom.slice(0, 1)}</b>}
    </span>);
}

/** Contenu de la bulle, construit en éléments (jamais en HTML assemblé) : les noms viennent de la base. */
function bulle(r: ReturnType<typeof filtrer>, lien: string) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, classe?: string, texte?: string) => {
    const e = document.createElement(tag); if (classe) e.className = classe; if (texte) e.textContent = texte; return e;
  };
  const racine = el('div', 'pp-bulle');
  const tete = el('div', 'pp-bulle-tete');
  const pastille = el('span', 'pp-pastille'); pastille.style.background = r.couleur;
  if (r.logo) { const img = el('img'); img.src = r.logo; img.alt = ''; pastille.append(img); } else pastille.append(el('b', undefined, r.nom.slice(0, 1)));
  const noms = el('div');
  noms.append(el('strong', 'pp-bulle-nom', r.nom), el('span', 'pp-bulle-ville', [r.ville, bouteilles(r.total)].filter(Boolean).join(' · ')));
  tete.append(pastille, noms);
  racine.append(tete);
  for (const f of r.frigos) {
    const bloc = el('div', 'pp-bulle-frigo');
    bloc.append(el('span', 'pp-bulle-frigo-nom', f.temperature != null ? `${f.nom} · ${degres(f.temperature)}` : f.nom));
    const liste = el('ul');
    for (const v of f.vins) {
      const li = el('li');
      const etiquette = el('span', 'pp-etiquette');
      if (v.etiquette) { const img = el('img'); img.src = v.etiquette; img.alt = ''; img.loading = 'lazy'; etiquette.append(img); }
      li.append(etiquette, el('span', undefined, `${v.n} × ${v.libelle}${v.millesime ? ` ${v.millesime}` : ''}`));
      liste.append(li);
    }
    bloc.append(liste);
    racine.append(bloc);
  }
  const a = el('a', 'pp-bulle-lien', 'Voir le détail du restaurant →');
  a.href = lien;
  racine.append(a);
  return racine;
}

export function CarteRestaurants({ restaurants, vins, lienRestaurant }: {
  restaurants: PointRestaurant[]; vins: ChoixVin[];
  /** Adresse de la fiche d'un restaurant (page « Les restaurants »), `{id}` remplacé par son identifiant. */
  lienRestaurant: string;
}) {
  const [vin, setVin] = useState('');
  const [pays, setPays] = useState('');
  const tousPays = useMemo(() => [...new Set(restaurants.map((r) => r.pays).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b, 'fr')), [restaurants]);
  const retenus = useMemo(() => restaurants.filter((r) => !pays || r.pays === pays).map((r) => filtrer(r, vin)).filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom)), [restaurants, vin, pays]);
  const lien = (id: string) => lienRestaurant.replace('{id}', encodeURIComponent(id));

  const boite = useRef<HTMLDivElement>(null);
  const carte = useRef<{ L: typeof import('leaflet'); map: import('leaflet').Map; calque: import('leaflet').LayerGroup } | null>(null);
  const [prete, setPrete] = useState(false);
  // Plein écran : la carte occupe toute la fenêtre (aussi sur iPhone, où le plein écran du navigateur n'existe pas pour une carte).
  const [plein, setPlein] = useState(false);
  useEffect(() => {
    const c = carte.current;
    if (!c) return;
    c.map.invalidateSize();
    if (plein) c.map.scrollWheelZoom.enable(); else c.map.scrollWheelZoom.disable();
    document.body.style.overflow = plein ? 'hidden' : '';
    if (!plein) return;
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlein(false); };
    window.addEventListener('keydown', echap);
    return () => { window.removeEventListener('keydown', echap); document.body.style.overflow = ''; };
  }, [plein]);

  // La carte, une seule fois.
  useEffect(() => {
    let fini = false;
    (async () => {
      const L = await import('leaflet');
      if (fini || !boite.current) return;
      const map = L.map(boite.current, { scrollWheelZoom: false }).setView([50.6, 4.6], 7);
      map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      carte.current = { L, map, calque: L.layerGroup().addTo(map) };
      setPrete(true);
    })();
    return () => { fini = true; carte.current?.map.remove(); carte.current = null; };
  }, []);

  // Les repères, à chaque changement de filtre ; la carte se recadre sur eux.
  useEffect(() => {
    const c = carte.current;
    if (!prete || !c) return;
    c.calque.clearLayers();
    const places = retenus.filter((r) => r.latitude != null && r.longitude != null);
    const reperes = places.map((r) => {
      const icone = c.L.divIcon({ className: 'pp-repere', html: `<span>${r.total}</span>`, iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16] });
      return c.L.marker([r.latitude!, r.longitude!], { icon: icone, title: r.nom, keyboard: true })
        .bindPopup(() => bulle(r, lien(r.id)), { maxWidth: 300, minWidth: 220 }).addTo(c.calque);
    });
    if (places.length === 1) c.map.setView([places[0].latitude!, places[0].longitude!], 14);
    else if (places.length > 1) c.map.fitBounds(c.L.featureGroup(reperes).getBounds(), { padding: [40, 40], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prete, retenus]);

  const sansPosition = retenus.filter((r) => r.latitude == null || r.longitude == null);
  return (
    <div className="pile" style={{ gap: 14 }}>
      <div className="pp-filtres">
        <label className="pp-filtre"><span>Vin</span>
          <select value={vin} onChange={(e) => setVin(e.target.value)}>
            <option value="">Tous vos vins</option>
            {vins.map((v) => <option key={v.id} value={v.id}>{v.libelle}</option>)}
          </select></label>
        <label className="pp-filtre"><span>Pays</span>
          <select value={pays} onChange={(e) => setPays(e.target.value)} disabled={tousPays.length < 2 && !pays}>
            <option value="">{tousPays.length === 1 ? tousPays[0] : 'Tous les pays'}</option>
            {tousPays.length > 1 && tousPays.map((p) => <option key={p} value={p}>{p}</option>)}
          </select></label>
        <span className="pp-filtres-total">{retenus.length} restaurant{retenus.length > 1 ? 's' : ''} · {bouteilles(retenus.reduce((n, r) => n + r.total, 0))}</span>
      </div>
      <div className={`pp-carte-boite${plein ? ' pp-plein-ecran' : ''}`}>
        <div ref={boite} className="pp-carte" role="region" aria-label="Carte des restaurants où se trouvent vos bouteilles" />
        <button type="button" className="pp-bouton-plein" onClick={() => setPlein((x) => !x)} aria-pressed={plein}
          title={plein ? 'Revenir à la page (Échap)' : 'Afficher la carte en plein écran'}>
          {plein ? '✕ Fermer' : '⤢ Plein écran'}
        </button>
      </div>
      {!retenus.length ? <p className="pp-vide">Aucune bouteille de ce vin dans un restaurant {pays ? `en ${pays} ` : ''}en ce moment.</p> : (
        <ul className="pp-liste-restos">
          {retenus.map((r) => (
            <li key={r.id}>
              <a href={lien(r.id)}>
                <Pastille r={r} />
                <span className="pp-liste-nom"><b>{r.nom}</b><span>{[r.ville, r.pays].filter(Boolean).join(' · ')}</span></span>
                <span className="pp-liste-etiquettes" aria-hidden="true">
                  {[...new Map(r.frigos.flatMap((f) => f.vins).map((v) => [v.vin_id, v])).values()].slice(0, 4).map((v) => (
                    <span key={v.vin_id} className="pp-etiquette">{v.etiquette && <img src={v.etiquette} alt="" loading="lazy" />}</span>))}
                </span>
                <span className="pp-liste-n">{bouteilles(r.total)}</span>
              </a>
            </li>))}
        </ul>)}
      {sansPosition.length > 0 && <p className="pp-legende">Pas encore sur la carte (adresse à vérifier) : {sansPosition.map((r) => r.nom).join(', ')}.</p>}
    </div>
  );
}

export { Pastille };
