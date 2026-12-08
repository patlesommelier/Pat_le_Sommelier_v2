'use client';
// Choix du vin à associer, comme dans l'app de scan d'origine : une recherche (vin ou producteur), la liste des vins du
// frigo, puis le millésime des bouteilles.
import { useMemo, useState } from 'react';
import type { VinFrigo } from '@/lib/centiloc/appairage';

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ChoixVin({ vins }: { vins: VinFrigo[] }) {
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<VinFrigo | null>(null);
  const [millesime, setMillesime] = useState('');
  const filtres = useMemo(() => { const q = sansAccents(recherche.trim()); return q ? vins.filter((v) => sansAccents(`${v.libelle} ${v.producteur ?? ''} ${v.millesime ?? ''}`).includes(q)) : vins; }, [recherche, vins]);
  const duCatalogue = choisi && /^\d{4}$/.test(choisi.millesime ?? '') ? choisi.millesime! : null;
  if (choisi) {
    return (
      <div className="pile" style={{ gap: 14 }}>
        <input type="hidden" name="vin" value={choisi.id} />
        <input type="hidden" name="millesime" value={millesime} />
        <button type="button" onClick={() => { setChoisi(null); setMillesime(''); }} style={{ textAlign: 'left', padding: '14px 16px', borderRadius: 12, border: '1px solid var(--ligne)', background: 'var(--carte)', font: 'inherit', cursor: 'pointer' }}>
          <b style={{ display: 'block', fontSize: 17 }}>{choisi.libelle}</b>
          <span className="discret">{choisi.producteur ?? 'Producteur non renseigné'} · changer de vin</span>
        </button>
        <div className="pile" style={{ gap: 6 }}>
          <span className="petit discret">Millésime</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {duCatalogue && <button type="button" onClick={() => setMillesime(millesime === duCatalogue ? '' : duCatalogue)} aria-pressed={millesime === duCatalogue}
              style={{ padding: '10px 18px', borderRadius: 999, border: '1px solid var(--ligne)', font: 'inherit', fontWeight: 600, cursor: 'pointer', background: millesime === duCatalogue ? '#7A1538' : 'var(--carte)', color: millesime === duCatalogue ? '#fff' : 'inherit' }}>{duCatalogue}</button>}
            <input inputMode="numeric" maxLength={4} placeholder={duCatalogue ? 'Autre' : 'Année'} value={millesime === duCatalogue ? '' : millesime} onChange={(e) => setMillesime(e.target.value.replace(/\D/g, ''))}
              aria-label="Autre millésime" style={{ fontSize: 16, width: 110 }} />
          </div>
        </div>
        <button className="btn" style={{ padding: '16px', fontSize: 17 }}>Démarrer le scan</button>
        <div style={{ padding: '12px 14px', borderRadius: 10, background: '#E0F0FB', color: '#0B5C8A' }}>Vin sélectionné : {choisi.libelle}{millesime ? ` - ${millesime}` : ''}</div>
      </div>
    );
  }
  return (
    <div className="pile" style={{ gap: 0 }}>
      <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un vin ou un producteur" aria-label="Rechercher un vin ou un producteur" style={{ fontSize: 16, padding: '12px 14px', marginBottom: 6 }} />
      <div style={{ maxHeight: '52vh', overflowY: 'auto' }}>
        {filtres.map((v) => (
          <button key={v.id} type="button" onClick={() => { setChoisi(v); setMillesime(/^\d{4}$/.test(v.millesime ?? '') ? v.millesime! : ''); }}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 4px', border: 0, borderBottom: '1px solid var(--separation)', background: 'none', font: 'inherit', cursor: 'pointer' }}>
            <span style={{ display: 'block', fontSize: 17 }}>{v.libelle}{v.millesime ? ` ${v.millesime}` : ''}</span>
            <span className="discret">{v.producteur ?? 'Producteur non renseigné'}</span>
          </button>))}
        {!filtres.length && <p className="discret" style={{ margin: '12px 4px' }}>Aucun vin ne correspond.</p>}
      </div>
    </div>
  );
}
