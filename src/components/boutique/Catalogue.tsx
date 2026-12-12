'use client';
// Catalogue de la boutique des particuliers, avec le panier : les boutons − et + d'un vin règlent le nombre de bouteilles dans
// le panier (enregistré à chaque clic, il reste d'une visite à l'autre) ; le panier validé devient un bon de commande à approuver.
import { useState, useTransition } from 'react';

export interface VinCatalogue { id: string; libelle: string; millesime: string | null; producteur: string | null; appellation: string | null; contenance: string | null;
  etiquette_url: string | null; prix: number; stock: number; texte: string | null }

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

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
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.etiquette_url ? <img src={v.etiquette_url} alt="" style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 10, background: '#fff' }} /> : <span style={{ width: 64 }} aria-hidden="true" />}
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}</div>
                    <div className="petit discret">{[v.producteur, v.appellation, v.contenance].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div style={{ textAlign: 'right', minWidth: 120, whiteSpace: 'nowrap' }}><b style={{ fontSize: 17 }}>{euros(v.prix)}</b> <span className="petit discret">TVAC</span></div>
                  {v.stock > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: 300, justifyContent: 'flex-end' }}>
                      {(q[v.id] ?? 0) > 0 ? (<>
                        <button type="button" className="btn fantome petit" aria-label={`Une bouteille de moins : ${v.libelle}`} onClick={() => changer(v, q[v.id] - 1)}>−</button>
                        <input inputMode="numeric" value={q[v.id]} onChange={(e) => changer(v, Number(e.target.value))} aria-label={`Bouteilles dans le panier : ${v.libelle}`}
                          style={{ width: 52, textAlign: 'center', fontWeight: 700 }} />
                        <button type="button" className="btn fantome petit" aria-label={`Une bouteille de plus : ${v.libelle}`} onClick={() => changer(v, q[v.id] + 1)} disabled={q[v.id] >= v.stock}>+</button>
                      </>) : <button type="button" className="btn sec petit" aria-label={`Ajouter au panier : ${v.libelle}`} onClick={() => changer(v, 1)}>Ajouter au panier</button>}
                      <span className="petit discret" style={{ minWidth: 88 }}>{v.stock <= 6 ? `${v.stock} disponible${v.stock > 1 ? 's' : ''}` : 'disponible'}</span>
                    </div>
                  ) : <span className="petit discret" style={{ width: 300, textAlign: 'right' }}>Épuisé pour l’instant</span>}
                </div>
                {v.texte && <p style={{ margin: '10px 0 0', lineHeight: 1.5 }}>{v.texte}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="carte-bo pile" aria-label="Mon panier" style={{ gap: 10, position: 'sticky', bottom: 12, boxShadow: 'var(--ombre)' }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <span><b>Mon panier</b> · <b style={{ fontSize: 20 }}>{euros(total)}</b> <span className="discret">TVAC · {bouteilles} bouteille{bouteilles > 1 ? 's' : ''}</span></span>
          <form action={valider}><button className="btn" disabled={!bouteilles || enCours}>Valider mon panier</button></form>
        </div>
        {choisis.length > 0 && <ul className="petit" style={{ margin: 0, paddingLeft: 18 }}>
          {choisis.map((v) => <li key={v.id}>{q[v.id]} × {v.libelle}{v.millesime ? ` ${v.millesime}` : ''} · {euros(q[v.id] * v.prix)}</li>)}</ul>}
        <span className="petit discret">{bouteilles ? 'Valider le panier prépare votre bon de commande, que vous relisez avant de l’envoyer. Rien n’est payé en ligne.' : 'Ajoutez des bouteilles : votre panier est gardé d’une visite à l’autre.'}</span>
      </section>
    </div>
  );
}
