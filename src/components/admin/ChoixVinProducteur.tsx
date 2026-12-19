'use client';
// Cave LVQNEP, « Ajouter un vin » : le producteur choisi, ses vins déjà dans la base se proposent. Un vin existant remplit
// le nom et la couleur (la ligne y est reliée) ; « Nouveau vin » laisse tout écrire.
import { useEffect, useState } from 'react';

type VinBase = { id: string; nom: string; couleur: string | null; appellation: string | null };

export function ChoixVinProducteur({ producteurs, couleurs, chercher }: {
  producteurs: string[]; couleurs: readonly (readonly [string, string])[];
  chercher: (nom: string) => Promise<VinBase[]>;
}) {
  const [producteur, setProducteur] = useState('');
  const [vins, setVins] = useState<VinBase[]>([]);
  const [choix, setChoix] = useState('');
  const [libelle, setLibelle] = useState('');
  const [couleur, setCouleur] = useState('rouge');
  // Les vins du producteur, dès que son nom est celui d'un producteur connu (choisi dans la liste ou tapé en entier).
  useEffect(() => {
    const nom = producteur.trim();
    const connu = producteurs.some((p) => p.toLowerCase() === nom.toLowerCase());
    if (!connu) { setVins([]); setChoix(''); return; }
    let actif = true;
    chercher(nom).then((v) => { if (actif) { setVins(v); setChoix(''); } }).catch(() => { if (actif) setVins([]); });
    return () => { actif = false; };
  }, [producteur, producteurs, chercher]);
  const choisir = (id: string) => {
    setChoix(id);
    const v = vins.find((x) => x.id === id);
    if (v) { setLibelle(v.nom); if (v.couleur && couleurs.some(([k]) => k === v.couleur)) setCouleur(v.couleur); }
    else setLibelle('');
  };
  return (
    <>
      <div className="champ"><label htmlFor="n-prod">Producteur</label>
        <input id="n-prod" name="producteur" list="producteurs-base" value={producteur} onChange={(e) => setProducteur(e.target.value)} autoComplete="off" /></div>
      {vins.length > 0 && (
        <div className="champ"><label htmlFor="n-cuvee">Vin du producteur</label>
          <select id="n-cuvee" name="cuvee" value={choix} onChange={(e) => choisir(e.target.value)}>
            <option value="">+ Nouveau vin</option>
            {vins.map((v) => <option key={v.id} value={v.id}>{v.nom}{v.appellation && v.appellation.toLowerCase() !== v.nom.toLowerCase() ? ` (${v.appellation})` : ''}</option>)}
          </select></div>
      )}
      <div className="champ"><label htmlFor="n-lib">Vin (appellation, cuvée)</label>
        <input id="n-lib" name="libelle" required value={libelle} onChange={(e) => setLibelle(e.target.value)} /></div>
      <div className="champ"><label htmlFor="n-coul">Couleur</label>
        <select id="n-coul" name="couleur" value={couleur} onChange={(e) => setCouleur(e.target.value)}>{couleurs.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <datalist id="producteurs-base">{producteurs.map((p) => <option key={p} value={p} />)}</datalist>
    </>
  );
}
