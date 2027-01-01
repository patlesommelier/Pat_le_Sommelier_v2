'use client';
// Lecteur de QR codes en plein écran, avec l'appareil photo arrière du téléphone (iPhone et Android, dans le navigateur).
// En continu (balises, l'une après l'autre) ou pour un seul code (capteur). Un même code n'est relu que s'il revient devant
// l'objectif après 4 secondes d'absence.
import jsQR from 'jsqr';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function ScannerQr({ titre, onCode, onFermer, continu = false, children }: {
  titre: string; onCode: (texte: string) => void; onFermer: () => void; continu?: boolean; children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [eclair, setEclair] = useState(false);
  const rappel = useRef(onCode);
  rappel.current = onCode;

  useEffect(() => {
    let flux: MediaStream | null = null;
    let boucle = 0;
    let arrete = false;
    let dernier = { texte: '', le: 0 };
    const toile = document.createElement('canvas');
    (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      } catch {
        setErreur('L’appareil photo n’est pas accessible. Autorisez-le pour ce site dans les réglages du navigateur, puis réessayez.');
        return;
      }
      if (arrete || !video.current) { flux.getTracks().forEach((t) => t.stop()); return; }
      video.current.srcObject = flux;
      await video.current.play().catch(() => undefined);
      const lire = () => {
        if (arrete) return;
        const v = video.current;
        if (v && v.readyState >= 2 && v.videoWidth) {
          // Image réduite (lecture plus rapide), centrée sur le cadre de visée.
          const cote = Math.min(v.videoWidth, v.videoHeight);
          const taille = Math.min(cote, 640);
          toile.width = taille; toile.height = taille;
          const ctx = toile.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(v, (v.videoWidth - cote) / 2, (v.videoHeight - cote) / 2, cote, cote, 0, 0, taille, taille);
          const code = jsQR(ctx.getImageData(0, 0, taille, taille).data, taille, taille, { inversionAttempts: 'dontInvert' });
          const maintenant = Date.now();
          if (code?.data && (code.data !== dernier.texte || maintenant - dernier.le > 4000)) {
            dernier = { texte: code.data, le: maintenant };
            navigator.vibrate?.(60);
            setEclair(true);
            setTimeout(() => setEclair(false), 350);
            rappel.current(code.data);
            if (!continu) { arrete = true; return; }
          } else if (code?.data) dernier.le = maintenant;
        }
        boucle = requestAnimationFrame(lire);
      };
      boucle = requestAnimationFrame(lire);
    })();
    return () => { arrete = true; cancelAnimationFrame(boucle); flux?.getTracks().forEach((t) => t.stop()); };
  }, [continu]);

  return (
    <div className="pe-scanner" role="dialog" aria-modal="true" aria-label={titre}>
      <div className="pe-scanner-tete">
        <span>{titre}</span>
        <button type="button" onClick={onFermer}>Terminer</button>
      </div>
      <div className="pe-scanner-image">
        <video ref={video} playsInline muted />
        <div className={`pe-scanner-viseur${eclair ? ' pe-eclair' : ''}`}><i /><i /><i /><i /></div>
        {erreur && <p className="pe-scanner-erreur">{erreur}</p>}
      </div>
      {children && <div className="pe-scanner-pied">{children}</div>}
    </div>
  );
}
