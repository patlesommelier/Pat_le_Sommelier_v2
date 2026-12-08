// Accès de l'app iPhone (scan des tags NFC) à Quid Vinum : un code créé dans le super-admin, collé une fois dans l'app et
// envoyé à chaque appel (Authorization: Bearer <code>). Seule son empreinte est gardée ; un accès retiré ne passe plus.
// Sans « server-only » : la base est passée en paramètre, testé seul.
import { createHash, randomBytes } from 'node:crypto';
import type { Base } from '../centiloc/releve';

const empreinte = (code: string) => createHash('sha256').update(code).digest('hex');

/** Crée un accès et renvoie son code, qui n'est montré qu'à ce moment-là. */
export async function creerAcces(q: Base, nom: string, par: string): Promise<string> {
  const code = `qv_${randomBytes(24).toString('base64url')}`;
  await q('insert into acces_app (nom, empreinte, cree_par) values ($1, $2, $3)', [nom.trim().slice(0, 80) || 'iPhone', empreinte(code), par]);
  return code;
}

/** L'accès correspondant à l'en-tête Authorization, s'il existe et n'a pas été retiré ; note son dernier usage. */
export async function accesDe(q: Base, autorisation: string | null): Promise<{ id: number; nom: string } | null> {
  const code = /^Bearer\s+(qv_[A-Za-z0-9_-]{20,80})$/.exec(autorisation ?? '')?.[1];
  if (!code) return null;
  const [a] = await q<{ id: number; nom: string }>(
    `update acces_app set utilise_le = now() where empreinte = $1 and retire_le is null returning id::int, nom`, [empreinte(code)]);
  return a ?? null;
}

export const listerAcces = (q: Base) => q<{ id: number; nom: string; cree_le: string; utilise_le: string | null }>(
  `select id::int, nom, cree_le::text, utilise_le::text from acces_app where retire_le is null order by cree_le desc`);
export const retirerAcces = (q: Base, id: number) => q('update acces_app set retire_le = now() where id = $1 and retire_le is null', [id]);
