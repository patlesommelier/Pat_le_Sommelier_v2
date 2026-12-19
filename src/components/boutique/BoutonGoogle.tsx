'use client';
// Bouton officiel « Se connecter avec Google » (noir), et One Tap (« Continuer en tant que … ») si `oneTap`.
// Mode redirection : après le choix du compte, Google envoie le jeton signé à /connexion/google, qui le vérifie et ouvre la
// session (pas de fenêtre surgissante : Safari sur iPhone la casse). Le numéro de la carte scannée l'accompagne dans un cookie.
import { useEffect, useRef, useState } from 'react';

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

export function BoutonGoogle({ clientId, carte = null, texte = 'signin_with', oneTap = false }: {
  clientId: string; carte?: number | null;
  texte?: 'signin_with' | 'continue_with' | 'signup_with'; oneTap?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    let fini = false;
    // Carte scannée (libre) : notée au retour de Google ; sinon, aucun numéro.
    document.cookie = carte ? `club_carte=${carte}; path=/; max-age=900; samesite=lax` : 'club_carte=; path=/; max-age=0';
    chargerGoogle().then(() => {
      const g = window.google?.accounts.id;
      if (fini || !g || !ref.current) return;
      g.initialize({
        client_id: clientId, ux_mode: 'redirect', login_uri: `${window.location.origin}/connexion/google`,
        auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_prompt: true,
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
  }, [clientId, carte, texte, oneTap]);
  return (
    <div className="pile" style={{ gap: 6, alignItems: 'center' }}>
      <div ref={ref} style={{ width: '100%', display: 'flex', justifyContent: 'center', minHeight: 44 }} />
      {erreur && <span className="petit" role="alert" style={{ color: '#9b1c1c' }}>{erreur}</span>}
    </div>
  );
}
