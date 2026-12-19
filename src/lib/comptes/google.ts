import 'server-only';
// Connexion avec Google (bouton officiel « Se connecter avec Google » et One Tap) : le navigateur reçoit de Google un jeton
// signé (JWT) qui atteste l'adresse e-mail ; il est vérifié ici avec les clés publiques de Google. Seul l'identifiant client
// est nécessaire (GOOGLE_CLIENT_ID, public : il figure dans la page) ; il n'y a pas de code secret.
import { createPublicKey, verify } from 'node:crypto';

export const googleClientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || null;

type Cle = { kid: string; kty: string; n: string; e: string; alg?: string };
let cles: { liste: Cle[]; jusqua: number } | null = null;

async function clesGoogle(forcer = false): Promise<Cle[]> {
  if (!forcer && cles && cles.jusqua > Date.now()) return cles.liste;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cache: 'no-store' });
  if (!r.ok) throw new Error(`clés Google : HTTP ${r.status}`);
  const age = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') ?? '')?.[1] ?? 3600);
  cles = { liste: ((await r.json()) as { keys: Cle[] }).keys, jusqua: Date.now() + Math.min(age, 6 * 3600) * 1000 };
  return cles.liste;
}

const b64 = (s: string) => Buffer.from(s, 'base64url');

export interface IdentiteGoogle { email: string; nom: string | null }

/** Identité attestée par le jeton Google, ou null s'il n'est pas valable (signature, émetteur, destinataire, date, e-mail vérifié). */
export async function verifierJetonGoogle(jeton: string): Promise<IdentiteGoogle | null> {
  const client = googleClientId();
  const parts = String(jeton ?? '').split('.');
  if (!client || parts.length !== 3) return null;
  try {
    const entete = JSON.parse(b64(parts[0]).toString('utf8')) as { kid?: string; alg?: string };
    if (entete.alg !== 'RS256' || !entete.kid) return null;
    let cle = (await clesGoogle()).find((k) => k.kid === entete.kid);
    if (!cle) cle = (await clesGoogle(true)).find((k) => k.kid === entete.kid); // clés renouvelées par Google
    if (!cle) return null;
    const ok = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: cle, format: 'jwk' }), b64(parts[2]));
    if (!ok) return null;
    const p = JSON.parse(b64(parts[1]).toString('utf8')) as { iss?: string; aud?: string; exp?: number; email?: string; email_verified?: boolean | string; name?: string };
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(p.iss ?? '')) return null;
    if (p.aud !== client || !p.exp || p.exp * 1000 < Date.now()) return null;
    if (!p.email || !(p.email_verified === true || p.email_verified === 'true')) return null;
    return { email: p.email.trim().toLowerCase(), nom: p.name?.trim() || null };
  } catch (e) {
    console.error('[google] vérification', e);
    return null;
  }
}
