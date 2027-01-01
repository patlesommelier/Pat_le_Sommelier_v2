'use client';
// Étape 2 : toutes les bouteilles associées partent dans l'envoi. On scanne le QR code du capteur de température (SM05)
// placé dans le carton, on allume la passerelle (reconnue d'après les balises qu'elle entend), puis « Envoyer ».
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { envoyer, retirer } from '@/app/producteurs/envois/actions';
import type { BouteillePrete } from '@/lib/lvqnep/envois';
import { ScannerQr } from './ScannerQr';

export function PreparerEnvoi({ producteurId, bouteilles, destination }: { producteurId: string; bouteilles: BouteillePrete[]; destination: string }) {
  const router = useRouter();
  const [capteur, setCapteur] = useState('');
  const [scan, setScan] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; erreur?: string } | null>(null);
  const [enCours, transition] = useTransition();

  // Les bouteilles par vin et millésime.
  const groupes = useMemo(() => {
    const m = new Map<string, BouteillePrete[]>();
    for (const b of bouteilles) {
      const cle = `${b.libelle ?? 'Vin'}${b.millesime ? ` ${b.millesime}` : ''}`;
      m.set(cle, [...(m.get(cle) ?? []), b]);
    }
    return [...m.entries()];
  }, [bouteilles]);
  const nb = bouteilles.length;

  const valider = () => transition(async () => {
    const r = await envoyer(producteurId, capteur);
    setMessage(r);
    if (r.ok) { setCapteur(''); router.refresh(); }
  });

  if (!nb) return (
    <>
      {message?.ok && <p className="pe-message pe-ok">✓ {message.ok}</p>}
      <p className="pp-vide">Aucune bouteille à envoyer : associez d’abord les bouteilles (étape 1).</p>
    </>);
  return (
    <div className="pe-envoi">
      <div className="pe-groupes">
        {groupes.map(([nom, liste]) => (
          <details key={nom} className="pe-groupe">
            <summary className="pe-groupe-tete">
              <span className="pp-etiquette">{liste[0].etiquette_url && <img src={liste[0].etiquette_url} alt="" loading="lazy" />}</span>
              <b>{nom}</b><span className="pe-nombre">{liste.length}</span>
            </summary>
            <ul>{liste.map((b) => (
              <li key={b.mac}>
                <span className="pe-mac">Balise {b.mac.match(/../g)?.join(':')}</span>
                <button type="button" className="pe-retirer" onClick={() => transition(async () => { await retirer(producteurId, b.mac); router.refresh(); })}
                  title="Retirer la balise de cette bouteille (erreur d’association)">Retirer</button>
              </li>))}
            </ul>
          </details>))}
      </div>

      <div className={`pe-appareil${capteur ? ' pe-appareil-pret' : ''}`}>
        <span className="pe-etiquette">Capteur de température <small>SM05</small></span>
        {capteur
          ? <p className="pe-capteur"><b>✓ Capteur {capteur}</b><button type="button" className="pe-retirer" onClick={() => setScan(true)}>Changer</button></p>
          : <button type="button" className="btn sec pe-scan-capteur" onClick={() => setScan(true)}>Scanner le QR code du capteur</button>}
      </div>

      <div className="pe-rappel">
        <span className="pe-etiquette">Passerelle <small>MKGW4</small></span>
        <p>Allumez la passerelle et placez-la dans le carton avec le capteur : elle suit les bouteilles pendant le transport.</p>
      </div>

      <div className="pe-destination"><span className="pe-etiquette">Destination</span><b>Entrepôt de {destination}</b></div>
      {message?.erreur && <p className="pe-message pe-erreur">{message.erreur}</p>}
      <button type="button" className="pe-bouton" disabled={!capteur || enCours} onClick={valider}>
        {enCours ? 'Envoi…' : `Envoyer ${nb} bouteille${nb > 1 ? 's' : ''}`}
      </button>

      {scan && (
        <ScannerQr titre="Capteur de température SM05" onFermer={() => setScan(false)} onCode={(t) => { setCapteur(t.trim().slice(0, 200)); setScan(false); }}>
          <p className="pe-derniere">Visez le QR code collé sur le capteur.</p>
        </ScannerQr>)}
    </div>
  );
}
