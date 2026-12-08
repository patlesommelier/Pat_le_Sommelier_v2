'use client';
// Lecture d'un tag par le téléphone lui-même, là où le navigateur le permet (Chrome sur Android). Sur iPhone, une page web
// ne peut pas lire un tag : c'est l'iPhone qui ouvre le lien du tag, et la bouteille s'associe à l'ouverture de ce lien.
import { useEffect, useState, useTransition } from 'react';
import { associerALaSeance } from '../super/tags-actions';

type Lecteur = { scan: (o?: { signal?: AbortSignal }) => Promise<void>; onreading: ((e: { serialNumber: string }) => void) | null; onreadingerror: (() => void) | null };

export function Scanner() {
  const [possible, setPossible] = useState(false);
  const [actif, setActif] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur?: boolean; aRemplacer?: string } | null>(null);
  const [, lancer] = useTransition();
  useEffect(() => { setPossible('NDEFReader' in window); }, []);
  useEffect(() => {
    if (!actif) return;
    const arret = new AbortController();
    const lecteur = new (window as unknown as { NDEFReader: new () => Lecteur }).NDEFReader();
    lecteur.onreading = (e) => lancer(async () => {
      const r = await associerALaSeance(e.serialNumber);
      setMessage(r.erreur ? { texte: r.erreur, erreur: true, aRemplacer: r.aRemplacer } : { texte: r.ok ?? '' });
      navigator.vibrate?.(r.erreur ? [60, 60, 60] : 80);
    });
    lecteur.onreadingerror = () => setMessage({ texte: 'Tag illisible : réessayez en le tenant plus près.', erreur: true });
    lecteur.scan({ signal: arret.signal }).catch(() => { setMessage({ texte: 'Le téléphone a refusé la lecture NFC. Vérifiez que le NFC est activé et autorisé.', erreur: true }); setActif(false); });
    return () => arret.abort();
  }, [actif]);
  if (!possible) return null;
  return (
    <div className="pile" style={{ gap: 8 }}>
      <button type="button" className="btn" onClick={() => { setMessage(null); setActif((a) => !a); }}>{actif ? 'Arrêter le scan' : 'Scanner avec ce téléphone'}</button>
      {actif && <span className="petit">Approchez le téléphone d’une bouteille, puis de la suivante.</span>}
      {message && <span className="petit" role="status" style={{ color: message.erreur ? '#B3261E' : '#2E9E5B', fontWeight: 700 }}>{message.texte}</span>}
      {message?.aRemplacer && <button type="button" className="btn fantome petit" onClick={() => lancer(async () => {
        const r = await associerALaSeance(message.aRemplacer!, true); setMessage(r.erreur ? { texte: r.erreur, erreur: true } : { texte: r.ok ?? '' }); })}>Remplacer par le vin choisi</button>}
    </div>
  );
}
