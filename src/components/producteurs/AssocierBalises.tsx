'use client';
// Étape 1 : choisir un de ses vins, taper le millésime, puis scanner les QR codes des balises placées sous les bouteilles,
// l'une après l'autre. Chaque balise lue est associée tout de suite ; le compteur et la dernière lecture restent à l'écran.
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { scannerBalise, type ResultatScan } from '@/app/producteurs/envois/actions';
import type { VinAAssocier } from '@/lib/lvqnep/envois';
import { ScannerQr } from './ScannerQr';

type Lecture = ResultatScan & { le: number };
const lisible = (mac?: string) => mac?.match(/../g)?.join(':') ?? '';

export function AssocierBalises({ producteurId, vins }: { producteurId: string; vins: VinAAssocier[] }) {
  const router = useRouter();
  const [vinId, setVinId] = useState(vins.length === 1 ? vins[0].id : '');
  const vin = vins.find((v) => v.id === vinId);
  const [millesime, setMillesime] = useState('');
  const [scanner, setScanner] = useState(false);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [, transition] = useTransition();

  const lire = async (texte: string) => {
    const r = await scannerBalise(producteurId, vinId, millesime, texte);
    setLectures((l) => [{ ...r, le: Date.now() }, ...l].slice(0, 30));
  };
  const fermer = () => { setScanner(false); transition(() => router.refresh()); };
  const millesimeIncomplet = millesime.length > 0 && millesime.length < 4;
  const reussies = lectures.filter((l) => l.ok).length;
  const derniere = lectures[0];

  if (!vins.length) return <p className="pp-vide">Aucun de vos vins n’est encore au catalogue de LVQNEP : contactez LVQNEP pour l’y ajouter.</p>;
  return (
    <div className="pe-associer">
      <div className="pe-champ">
        <span className="pe-etiquette">Le vin</span>
        <div className="pe-vins" role="radiogroup" aria-label="Vin">
          {vins.map((v) => (
            <button key={v.id} type="button" role="radio" aria-checked={v.id === vinId} className="pe-vin" onClick={() => setVinId(v.id)}>
              <span className="pp-etiquette pp-etiquette-grande">{v.etiquette_url && <img src={v.etiquette_url} alt="" loading="lazy" />}</span>
              <span className="pe-vin-nom"><b>{v.libelle}</b>{v.contenance && <small>{v.contenance}</small>}</span>
              <span className="pe-coche" aria-hidden="true" />
            </button>))}
        </div>
      </div>
      <label className="pe-champ pe-millesime">
        <span className="pe-etiquette">Millésime</span>
        <input inputMode="numeric" maxLength={4} placeholder="ex. 2022" value={millesime} onChange={(e) => setMillesime(e.target.value.replace(/\D/g, ''))} />
        <small>Laissez vide pour un vin non millésimé.</small>
      </label>
      <button type="button" className="pe-bouton" disabled={!vinId || millesimeIncomplet} onClick={() => setScanner(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" /></svg>
        Scanner les balises
      </button>
      {lectures.length > 0 && !scanner && (
        <ul className="pe-lectures">{lectures.map((l) => (
          <li key={l.le} className={l.ok ? 'pe-ok' : 'pe-erreur'}><b>{l.ok ? '✓' : '✕'}</b><span>{l.ok ?? l.erreur}{l.ok && l.mac && <small> · balise {lisible(l.mac)}</small>}</span></li>))}
        </ul>)}
      {scanner && vin && (
        <ScannerQr continu titre={`${vin.libelle}${millesime ? ` ${millesime}` : ''}`} onCode={lire} onFermer={fermer}>
          <div className="pe-compteur"><b>{reussies}</b><span>bouteille{reussies > 1 ? 's' : ''} associée{reussies > 1 ? 's' : ''}</span></div>
          <p className={`pe-derniere ${derniere ? (derniere.ok ? 'pe-ok' : 'pe-erreur') : ''}`}>
            {derniere ? (derniere.ok ? `✓ Balise ${lisible(derniere.mac)} associée` : `✕ ${derniere.erreur}`) : 'Visez le QR code de la balise placée sous la bouteille.'}
          </p>
        </ScannerQr>)}
    </div>
  );
}
