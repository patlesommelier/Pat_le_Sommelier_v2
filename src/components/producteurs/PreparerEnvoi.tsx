'use client';
// Préparer un envoi : on choisit les bouteilles à envoyer (toutes cochées par défaut, ou au scan des balises), elles passent « En transit ».
// On scanne le QR code du capteur de température (SM05) collé dans une des caisses, on branche la passerelle sur sa batterie, puis « Envoyer ».
//  - espace producteur (producteurId) : les bouteilles au chai, vers l'entrepôt de LVQNEP ; « − » désassocie une balise ;
//  - super-admin (restaurants) : les bouteilles en stock à l'entrepôt, vers un restaurant (le frigo est celui qui entendra la balise).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { envoyer, retirer } from '@/app/producteurs/envois/actions';
import { envoyerAuRestaurant } from '@/app/admin/super/envois/actions';
import type { BouteillePrete } from '@/lib/lvqnep/envois';
import { macDuQr, macLisible } from '@/lib/frigos/mac';
import { ScannerQr } from './ScannerQr';

type Props = { bouteilles: (BouteillePrete & { producteur?: string | null })[] } & (
  { producteurId: string; lienAssociation: string; restaurants?: undefined } | { restaurants: { id: string; nom: string }[]; producteurId?: undefined; lienAssociation?: undefined });

export function PreparerEnvoi({ producteurId, bouteilles, lienAssociation, restaurants }: Props) {
  const router = useRouter();
  const lvqnep = Boolean(restaurants);
  const lieu = lvqnep ? 'en stock' : 'au chai';
  const [restaurant, setRestaurant] = useState('');
  const [capteur, setCapteur] = useState('');
  const [scan, setScan] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; erreur?: string } | null>(null);
  const [enCours, transition] = useTransition();
  // Choix au scan : la première balise lue décoche tout, puis chaque balise scannée est cochée.
  const [scanBalises, setScanBalises] = useState(false);
  const [scannees, setScannees] = useState<Set<string>>(new Set());
  const [derniere, setDerniere] = useState<{ ok: boolean; texte: string } | null>(null);
  const lireBalise = (texte: string) => {
    const mac = macDuQr(texte);
    const b = mac ? bouteilles.find((x) => x.mac === mac) : undefined;
    if (!mac) { setDerniere({ ok: false, texte: 'QR code illisible : ce n’est pas une balise.' }); return; }
    if (!b) { setDerniere({ ok: false, texte: `Balise ${macLisible(mac)} : pas ${lieu} (${lvqnep ? 'pas reçue à l’entrepôt' : 'pas associée'}, ou déjà envoyée).` }); return; }
    const deja = scannees.has(mac);
    const n = new Set(scannees); n.add(mac);
    setScannees(n);
    setExclues(new Set(bouteilles.filter((x) => !n.has(x.mac)).map((x) => x.mac)));
    setDerniere({ ok: true, texte: `${deja ? 'Déjà scannée' : '✓ Ajoutée'} : ${b.libelle ?? 'Vin'}${b.millesime ? ` ${b.millesime}` : ''}` });
  };
  const ouvrirScan = () => { setScannees(new Set()); setDerniere(null); setScanBalises(true); };
  // Bouteilles décochées (toutes les autres partent) : une bouteille qui arrive au chai est donc cochée d'office.
  const [exclues, setExclues] = useState<Set<string>>(new Set());
  useEffect(() => setExclues((e) => new Set([...e].filter((m) => bouteilles.some((b) => b.mac === m)))), [bouteilles]);
  const basculer = (macs: string[], cocher: boolean) => setExclues((e) => {
    const n = new Set(e);
    for (const m of macs) { if (cocher) n.delete(m); else n.add(m); }
    return n;
  });

  // Les bouteilles par vin et millésime.
  const groupes = useMemo(() => {
    const m = new Map<string, Props["bouteilles"]>();
    for (const b of bouteilles) {
      const cle = `${b.libelle ?? 'Vin'}${b.millesime ? ` ${b.millesime}` : ''}`;
      m.set(cle, [...(m.get(cle) ?? []), b]);
    }
    return [...m.entries()];
  }, [bouteilles]);
  const choisies = bouteilles.filter((b) => !exclues.has(b.mac));
  const nb = choisies.length;

  const valider = () => transition(async () => {
    const macs = choisies.map((b) => b.mac);
    const r = producteurId ? await envoyer(producteurId, capteur, macs) : await envoyerAuRestaurant(restaurant, capteur, macs);
    setMessage(r);
    if (r.ok) { setCapteur(''); setRestaurant(''); setExclues(new Set()); router.refresh(); }
  });
  // « − » : désassocier une balise mise sur la mauvaise bouteille (espace producteur, bouteille pas encore envoyée).
  const desassocier = (b: BouteillePrete) => {
    if (!producteurId || !window.confirm(`Désassocier la balise ${macLisible(b.mac)} de ${b.libelle ?? 'cette bouteille'} ? Elle redevient libre.`)) return;
    transition(async () => { await retirer(producteurId, b.mac); router.refresh(); });
  };

  if (!bouteilles.length) return (
    <>
      {message?.ok && <p className="pe-message pe-ok">✓ {message.ok}</p>}
      {lienAssociation
        ? <p className="pp-vide">Aucune bouteille au chai à envoyer : associez d’abord les bouteilles dans la rubrique <Link href={lienAssociation}>« Association »</Link>.</p>
        : <p className="pp-vide">Aucune bouteille en stock à l’entrepôt à envoyer.</p>}
    </>);
  return (
    <div className="pe-envoi">
      <div className="pe-choix-tete">
        <span className="pe-etiquette">Bouteilles {lieu} à envoyer</span>
        <span className="pe-choix-liens">
          <button type="button" className="pe-retirer" onClick={() => setExclues(new Set())}>Tout cocher</button>
          <button type="button" className="pe-retirer" onClick={() => setExclues(new Set(bouteilles.map((b) => b.mac)))}>Tout décocher</button>
        </span>
      </div>
      <button type="button" className="btn sec pe-scan-capteur" onClick={ouvrirScan}>Choisir en scannant les balises</button>
      <div className="pe-groupes">
        {groupes.map(([nom, liste]) => {
          const n = liste.filter((b) => !exclues.has(b.mac)).length;
          return (
            <details key={nom} className="pe-groupe">
              <summary className="pe-groupe-tete">
                <input type="checkbox" className="pe-case" aria-label={`Envoyer toutes les bouteilles de ${nom}`} checked={n === liste.length}
                  ref={(el) => { if (el) el.indeterminate = n > 0 && n < liste.length; }}
                  onClick={(ev) => ev.stopPropagation()} onChange={(ev) => basculer(liste.map((b) => b.mac), ev.target.checked)} />
                <span className="pp-etiquette">{liste[0].etiquette_url && <img src={liste[0].etiquette_url} alt="" loading="lazy" />}</span>
                <b>{nom}</b><span className="pe-nombre">{n < liste.length ? `${n}/${liste.length}` : liste.length}</span>
              </summary>
              <ul>{liste.map((b) => (
                <li key={b.mac}>
                  <label className="pe-bouteille">
                    <input type="checkbox" className="pe-case" checked={!exclues.has(b.mac)} onChange={(ev) => basculer([b.mac], ev.target.checked)} />
                    <span className="pe-mac">Balise {b.mac.match(/../g)?.join(':')}{b.producteur && <small>{b.producteur}</small>}</span>
                  </label>
                  {producteurId && <button type="button" className="pe-moins" title="Désassocier cette balise" aria-label={`Désassocier la balise ${macLisible(b.mac)}`}
                    disabled={enCours} onClick={() => desassocier(b)}>−</button>}
                </li>))}
              </ul>
            </details>);
        })}
      </div>

      <div className={`pe-appareil${capteur ? ' pe-appareil-pret' : ''}`}>
        <span className="pe-etiquette">Capteur de température <small>SM05</small></span>
        {capteur
          ? <p className="pe-capteur"><b>✓ Capteur {capteur}</b><button type="button" className="pe-retirer" onClick={() => setScan(true)}>Changer</button></p>
          : <button type="button" className="btn sec pe-scan-capteur" onClick={() => setScan(true)}>Scanner le QR code du capteur</button>}
      </div>

      {restaurants && (
        <label className="pe-destination">
          <span className="pe-etiquette">Restaurant</span>
          <select value={restaurant} onChange={(e) => setRestaurant(e.target.value)}>
            <option value="">Choisir le restaurant…</option>
            {restaurants.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
          </select>
          <small className="discret">Pas de frigo à choisir : chaque bouteille entre dans le frigo du restaurant qui entend sa balise.</small>
        </label>)}

      {message?.erreur && <p className="pe-message pe-erreur">{message.erreur}</p>}
      {message?.ok && lvqnep && <p className="pe-message pe-ok">✓ {message.ok}</p>}
      <button type="button" className="pe-bouton" disabled={!capteur || !nb || enCours || (lvqnep && !restaurant)} onClick={valider}>
        {enCours ? 'Envoi…' : nb ? `Envoyer ${nb} bouteille${nb > 1 ? 's' : ''}` : 'Cochez au moins une bouteille'}
      </button>

      {scanBalises && (
        <ScannerQr continu titre="Bouteilles à envoyer" onCode={lireBalise} onFermer={() => setScanBalises(false)}>
          <div className="pe-compteur"><b>{scannees.size}</b><span>bouteille{scannees.size > 1 ? 's' : ''} choisie{scannees.size > 1 ? 's' : ''}</span></div>
          <p className={`pe-derniere ${derniere ? (derniere.ok ? 'pe-ok' : 'pe-erreur') : ''}`}>{derniere?.texte ?? 'Scannez la balise de chaque bouteille à envoyer.'}</p>
        </ScannerQr>)}
      {scan && (
        <ScannerQr titre="Capteur de température SM05" onFermer={() => setScan(false)} onCode={(t) => { setCapteur(t.trim().slice(0, 200)); setScan(false); }}>
          <p className="pe-derniere">Visez le QR code collé sur le capteur.</p>
        </ScannerQr>)}
    </div>
  );
}
