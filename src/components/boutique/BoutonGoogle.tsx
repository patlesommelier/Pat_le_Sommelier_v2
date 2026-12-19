'use client';
// Bouton officiel « Se connecter avec Google » (noir), et One Tap (« Continuer en tant que … ») si `oneTap`.
// Google renvoie un jeton signé, que l'action du serveur vérifie avant d'ouvrir la session.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Google = { accounts: { id: {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  prompt: () => void;
} } };
declare global { interface Window { google?: Google } }

let chargement: Promise<void> | null = null;
const chargerGoogle = () => chargement ??= new Promise<void>((ok, ko) => {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client?hl=fr'; s.async = true;
  s.onload = () => ok(); s.onerror = () => { chargement = null; ko(new Error('Google indisponible')); };
  document.head.appendChild(s);
});

export function BoutonGoogle({ clientId, connecter, texte = 'signin_with', oneTap = false }: {
  clientId: string; connecter: (jeton: string) => Promise<{ vers?: string; erreur?: string }>;
  texte?: 'signin_with' | 'continue_with' | 'signup_with'; oneTap?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    let fini = false;
    chargerGoogle().then(() => {
      const g = window.google?.accounts.id;
      if (fini || !g || !ref.current) return;
      g.initialize({
        client_id: clientId, ux_mode: 'popup', auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_prompt: true,
        callback: async ({ credential }: { credential: string }) => {
          setEnCours(true); setErreur(null);
          const r = await connecter(credential).catch(() => ({ erreur: 'La connexion avec Google a échoué. Réessayez.' } as { vers?: string; erreur?: string }));
          if (r.vers) { router.push(r.vers); router.refresh(); } else { setErreur(r.erreur ?? 'La connexion avec Google a échoué.'); setEnCours(false); }
        },
      });
      g.renderButton(ref.current, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: texte, locale: 'fr',
        width: Math.min(ref.current.offsetWidth || 320, 400) });
      if (oneTap) g.prompt();
      // Bouton toujours vide après quelques secondes : Google refuse de l'afficher (le plus souvent, origine non autorisée
      // pour cet identifiant client dans la console Google Cloud).
      window.setTimeout(() => {
        if (!fini && ref.current && !ref.current.querySelector('iframe, div[role=button]'))
          setErreur(`Le bouton Google n’a pas pu s’afficher : vérifiez que ${window.location.origin} est une origine autorisée de l’identifiant Google. En attendant, utilisez votre e-mail et votre mot de passe.`);
      }, 6000);
    }).catch(() => setErreur('Le bouton Google ne se charge pas : utilisez votre e-mail et votre mot de passe.'));
    return () => { fini = true; };
  }, [clientId, connecter, texte, oneTap, router]);
  return (
    <div className="pile" style={{ gap: 6, alignItems: 'center' }}>
      <div ref={ref} style={{ width: '100%', display: 'flex', justifyContent: 'center', minHeight: 44, opacity: enCours ? 0.5 : 1 }} />
      {enCours && <span className="petit discret">Connexion…</span>}
      {erreur && <span className="petit" role="alert" style={{ color: '#9b1c1c' }}>{erreur}</span>}
    </div>
  );
}
