'use client';
// Catalogue de la boutique des particuliers : une quantité par vin, le total qui suit, et l'envoi de la demande.
import { useState } from 'react';

export interface VinCatalogue { id: string; libelle: string; millesime: string | null; producteur: string | null; appellation: string | null; contenance: string | null;
  etiquette_url: string | null; prix: number; stock: number; texte: string | null }

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

export function Catalogue({ groupes, envoyer }: { groupes: { titre: string; vins: VinCatalogue[] }[]; envoyer: (f: FormData) => Promise<void> }) {
  const [q, setQ] = useState<Record<string, number>>({});
  const vins = groupes.flatMap((g) => g.vins);
  const bouteilles = vins.reduce((n, v) => n + (q[v.id] ?? 0), 0);
  const total = vins.reduce((n, v) => n + (q[v.id] ?? 0) * v.prix, 0);
  const regler = (v: VinCatalogue, n: number) => setQ((x) => ({ ...x, [v.id]: Math.max(0, Math.min(v.stock, Number.isFinite(n) ? Math.floor(n) : 0)) }));
  return (
    <form action={envoyer} className="pile" style={{ gap: 18 }}>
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
                <div style={{ textAlign: 'right', minWidth: 90 }}><b style={{ fontSize: 17 }}>{euros(v.prix)}</b><div className="petit discret">la bouteille, TVAC</div></div>
                {v.stock > 0 ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button type="button" className="btn fantome petit" aria-label={`Une bouteille de moins : ${v.libelle}`} onClick={() => regler(v, (q[v.id] ?? 0) - 1)} disabled={!(q[v.id] ?? 0)}>−</button>
                    <input name={`q_${v.id}`} inputMode="numeric" value={q[v.id] ?? 0} onChange={(e) => regler(v, Number(e.target.value))} aria-label={`Nombre de bouteilles : ${v.libelle}`}
                      style={{ width: 52, textAlign: 'center', fontWeight: 700 }} />
                    <button type="button" className="btn fantome petit" aria-label={`Une bouteille de plus : ${v.libelle}`} onClick={() => regler(v, (q[v.id] ?? 0) + 1)} disabled={(q[v.id] ?? 0) >= v.stock}>+</button>
                    <span className="petit discret" style={{ minWidth: 88 }}>{v.stock <= 6 ? `${v.stock} disponible${v.stock > 1 ? 's' : ''}` : 'disponible'}</span>
                  </div>
                ) : <span className="petit discret" style={{ minWidth: 200, textAlign: 'right' }}>Épuisé pour l’instant</span>}
              </div>
              {v.texte && <p style={{ margin: '10px 0 0', lineHeight: 1.5 }}>{v.texte}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="carte-bo pile" style={{ gap: 12, position: 'sticky', bottom: 12, boxShadow: 'var(--ombre)' }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <span><b style={{ fontSize: 20 }}>{euros(total)}</b> <span className="discret">TVAC · {bouteilles} bouteille{bouteilles > 1 ? 's' : ''}</span></span>
          <button className="btn" disabled={!bouteilles}>Envoyer ma demande</button>
        </div>
        <div className="champ" style={{ margin: 0 }}><label htmlFor="message">Un mot pour nous (facultatif)</label>
          <textarea id="message" name="message" rows={2} maxLength={1000} placeholder="Retrait, livraison, question…" /></div>
        <span className="petit discret">Rien n’est payé en ligne. Nous vous écrivons pour confirmer la disponibilité, la remise des bouteilles et le paiement.</span>
      </section>
    </form>
  );
}
