'use client';
// Choix du vin à associer, comme dans l'app de scan d'origine : une recherche (vin ou producteur), la liste des vins du
// frigo sans millésime, puis le millésime des bouteilles parmi ceux connus pour ce vin (ou un autre, ou aucun).
import { useMemo, useState } from 'react';
import type { VinFrigo } from '@/lib/centiloc/appairage';

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const puce = (active: boolean): React.CSSProperties => ({ padding: '10px 18px', borderRadius: 999, border: '1px solid var(--ligne)', font: 'inherit', fontWeight: 600, cursor: 'pointer',
  background: active ? '#7A1538' : 'var(--carte)', color: active ? '#fff' : 'inherit' });

export function ChoixVin({ vins }: { vins: VinFrigo[] }) {
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<VinFrigo | null>(null);
  /** Une année, « sans » (vin non millésimé) ou vide (pas encore choisi). */
  const [millesime, setMillesime] = useState('');
  const [autre, setAutre] = useState('');
  const filtres = useMemo(() => { const q = sansAccents(recherche.trim()); return q ? vins.filter((v) => sansAccents(`${v.libelle} ${v.producteur ?? ''}`).includes(q)) : vins; }, [recherche, vins]);
  if (choisi) {
    const valide = millesime === 'sans' || /^(19|20)\d{2}$/.test(millesime);
    // La ligne du catalogue de ce millésime s'il y en a une, sinon la première du vin.
    const ligne = choisi.lignes.find((l) => String(l.millesime) === millesime) ?? choisi.lignes[0];
    return (
      <div className="pile" style={{ gap: 14 }}>
        <input type="hidden" name="vin" value={ligne.id} />
        <input type="hidden" name="millesime" value={millesime} />
        <button type="button" onClick={() => { setChoisi(null); setMillesime(''); setAutre(''); }} style={{ textAlign: 'left', padding: '14px 16px', borderRadius: 12, border: '1px solid var(--ligne)', background: 'var(--carte)', font: 'inherit', cursor: 'pointer' }}>
          <b style={{ display: 'block', fontSize: 17 }}>{choisi.libelle}</b>
          <span className="discret">{choisi.producteur ?? 'Producteur non renseigné'} · changer de vin</span>
        </button>
        <div className="pile" style={{ gap: 6 }}>
          <span className="petit discret">Millésime des bouteilles</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {choisi.millesimes.map((m) => <button key={m} type="button" aria-pressed={millesime === String(m)} onClick={() => { setMillesime(String(m)); setAutre(''); }} style={puce(millesime === String(m))}>{m}</button>)}
            <input inputMode="numeric" maxLength={4} placeholder="Autre" value={autre} aria-label="Autre millésime" style={{ fontSize: 16, width: 96, padding: '9px 10px' }}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setAutre(v); setMillesime(v); }} />
            <button type="button" aria-pressed={millesime === 'sans'} onClick={() => { setMillesime('sans'); setAutre(''); }} style={puce(millesime === 'sans')}>Sans millésime</button>
          </div>
        </div>
        <button className="btn" disabled={!valide} style={{ padding: '16px', fontSize: 17, opacity: valide ? 1 : 0.45 }}>Démarrer le scan</button>
        <div style={{ padding: '12px 14px', borderRadius: 10, background: '#E0F0FB', color: '#0B5C8A' }}>
          Vin sélectionné : {choisi.libelle}{valide ? (millesime === 'sans' ? ' - sans millésime' : ` - ${millesime}`) : ''}{!valide && <span style={{ display: 'block', fontSize: 14 }}>Choisissez le millésime pour démarrer.</span>}</div>
      </div>
    );
  }
  return (
    <div className="pile" style={{ gap: 0 }}>
      <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un vin ou un producteur" aria-label="Rechercher un vin ou un producteur" style={{ fontSize: 16, padding: '12px 14px', marginBottom: 6 }} />
      <div style={{ maxHeight: '52vh', overflowY: 'auto' }}>
        {filtres.map((v) => (
          <button key={v.cle} type="button" onClick={() => { setChoisi(v); setMillesime(''); setAutre(''); }}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 4px', border: 0, borderBottom: '1px solid var(--separation)', background: 'none', font: 'inherit', cursor: 'pointer' }}>
            <span style={{ display: 'block', fontSize: 17 }}>{v.libelle}</span>
            <span className="discret">{v.producteur ?? 'Producteur non renseigné'}</span>
          </button>))}
        {!filtres.length && <p className="discret" style={{ margin: '12px 4px' }}>Aucun vin ne correspond.</p>}
      </div>
    </div>
  );
}
