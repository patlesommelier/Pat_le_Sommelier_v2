'use client';
// Catalogue de la boutique des particuliers, avec le panier des restaurants : sur chaque vin, disponible ou non (jamais le stock), un nombre de
// bouteilles et « + 🛒 » ; le panier apparaît en bas à droite dès qu'il a une bouteille, saute à chaque ajout, et s'ouvre en
// fenêtre (bouteilles modifiables, retirer, vider) pour être validé. Il est enregistré à chaque changement et gardé d'une visite à l'autre.
import { useState, useTransition } from 'react';
import { Superposition } from '@/components/admin/Superposition';

export interface VinCatalogue { id: string; libelle: string; millesime: string | null; producteur: string | null; appellation: string | null; contenance: string | null;
  etiquette_url: string | null; prix: number; stock: number; texte: string | null }

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const nom = (v: VinCatalogue) => `${v.libelle}${v.millesime ? ` ${v.millesime}` : ''}`;

/** Sur un vin : un nombre de bouteilles et « + 🛒 », comme sur la page Vins d'un restaurant. */
function Ajout({ v, dansPanier, ajouter }: { v: VinCatalogue; dansPanier: number; ajouter: (n: number) => void }) {
  const reste = Math.max(0, v.stock - dansPanier);
  const [n, setN] = useState('1');
  const valide = Number(n) > 0 && Number(n) <= reste;
  return (
    <span className="ajout-panier">
      <input type="number" min={1} max={reste} value={n} onChange={(e) => setN(e.target.value)} disabled={!reste} aria-label={`Bouteilles à mettre au panier : ${nom(v)}`}
        onKeyDown={(e) => { if (e.key === 'Enter' && valide) { e.preventDefault(); ajouter(Number(n)); } }} />
      <button type="button" className="btn sec petit bouton-panier" disabled={!valide} onClick={() => ajouter(Number(n))}
        title={reste ? 'Ajouter ces bouteilles au panier' : 'Il n’y a pas plus de bouteilles disponibles'} aria-label={`Ajouter au panier : ${nom(v)}`}>+ 🛒</button>
      {dansPanier > 0 && <span className="petit dans-panier" title="Déjà au panier">{dansPanier} au panier</span>}
    </span>
  );
}

export function Catalogue({ groupes, panier, regler, valider }: {
  groupes: { titre: string; vins: VinCatalogue[] }[]; panier: Record<string, number>;
  regler: (vinId: string, quantite: number) => Promise<number>; valider: () => Promise<void> }) {
  const [q, setQ] = useState<Record<string, number>>(panier);
  const [enCours, lancer] = useTransition();
  const vins = groupes.flatMap((g) => g.vins);
  const choisis = vins.filter((v) => (q[v.id] ?? 0) > 0);
  const bouteilles = choisis.reduce((n, v) => n + q[v.id], 0);
  const total = choisis.reduce((n, v) => n + q[v.id] * v.prix, 0);
  // Le nombre est affiché tout de suite, puis remplacé par celui que le serveur a retenu (stock).
  const changer = (v: VinCatalogue, n: number) => {
    const voulu = Math.max(0, Math.min(v.stock, Number.isFinite(n) ? Math.floor(n) : 0));
    setQ((x) => ({ ...x, [v.id]: voulu }));
    lancer(async () => { const retenu = await regler(v.id, voulu); setQ((x) => ({ ...x, [v.id]: retenu })); });
  };
  return (
    <div className="pile" style={{ gap: 18 }}>
      {groupes.map((g) => (
        <section key={g.titre} className="pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>{g.titre}</h2>
          <div className="pile" style={{ gap: 10 }}>
            {g.vins.map((v) => (
              <div key={v.id} className="carte-bo" style={{ padding: '12px 16px' }}>
                {/* « n au panier » s'affiche sous le bouton : de la place lui est laissée avant le texte du vin. */}
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: (q[v.id] ?? 0) > 0 ? 16 : 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.etiquette_url ? <img src={v.etiquette_url} alt="" style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 10, background: '#fff' }} /> : <span style={{ width: 64 }} aria-hidden="true" />}
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}</div>
                    <div className="petit discret">{[v.producteur, v.appellation, v.contenance].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div style={{ textAlign: 'right', minWidth: 120, whiteSpace: 'nowrap' }}><b style={{ fontSize: 17 }}>{euros(v.prix)}</b> <span className="petit discret">TVAC</span></div>
                  {/* Disponibilité, puis le panier : colonne de largeur fixe, pour que les prix s'alignent d'une ligne à l'autre. */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: 290, justifyContent: 'flex-end' }}>
                    {v.stock > 0 ? (<>
                      <span className="petit discret" style={{ whiteSpace: 'nowrap' }}>Disponible</span>
                      <Ajout v={v} dansPanier={q[v.id] ?? 0} ajouter={(n) => changer(v, (q[v.id] ?? 0) + n)} />
                    </>) : <span className="petit discret">Pas disponible pour l’instant</span>}
                  </div>
                </div>
                {v.texte && <p style={{ margin: '12px 0 0', lineHeight: 1.5 }}>{v.texte}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
      {bouteilles > 0 && (
        <Superposition titre="Mon panier" bouton={`Voir le panier : ${bouteilles} bouteille${bouteilles > 1 ? 's' : ''}`} classeBouton="btn rouge panier-flottant"
          contenuBouton={<span key={bouteilles} className="panier-flottant-contenu">
            <span className="panier-icone" aria-hidden="true">🛒<b className="panier-nombre">{bouteilles}</b></span>
            <span className="pile" style={{ gap: 0, alignItems: 'flex-start', lineHeight: 1.15 }}><b>Voir le panier</b>
              <small>{bouteilles} bouteille{bouteilles > 1 ? 's' : ''} · {euros(total)} TVAC</small></span></span>}>
          <div className="pile" style={{ gap: 14 }}>
            <div className="pile" style={{ gap: 6 }}>
              {choisis.map((v) => (
                <div key={v.id} className="ligne-panier">
                  <span style={{ flex: 1 }}>{nom(v)}<span className="petit discret"> · {euros(v.prix)} TVAC</span></span>
                  <input type="number" min={0} max={v.stock} defaultValue={q[v.id]} key={`${v.id}-${q[v.id]}`} aria-label={`Bouteilles : ${nom(v)}`} disabled={enCours}
                    onBlur={(e) => { const n = Number(e.target.value); if (n !== q[v.id]) changer(v, n); }} />
                  <button type="button" className="btn fantome petit" aria-label={`Retirer ${nom(v)} du panier`} disabled={enCours} onClick={() => changer(v, 0)}>✕</button>
                </div>
              ))}
            </div>
            <div className="ligne-actions" style={{ alignItems: 'center', borderTop: '1px solid var(--ligne)', paddingTop: 12 }}>
              <span style={{ flex: 1 }}><b>{bouteilles}</b> bouteille{bouteilles > 1 ? 's' : ''} · <b>{euros(total)}</b> TVAC</span>
              <button type="button" className="btn fantome petit" disabled={enCours} onClick={() => { if (window.confirm('Vider le panier ?')) choisis.forEach((v) => changer(v, 0)); }}>Vider</button>
              <form action={valider}><button className="btn rouge" disabled={enCours}>{enCours ? '…' : 'Valider mon panier'}</button></form>
            </div>
            <span className="petit discret">Valider le panier prépare votre bon de commande, que vous relisez avant de l’envoyer à LVQNEP. Rien n’est payé en ligne.</span>
          </div>
        </Superposition>
      )}
    </div>
  );
}
