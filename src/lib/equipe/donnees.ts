import 'server-only';
// Transmission à l'équipe : lecture des membres, de la formation et de l'examen d'un restaurant, et des liens envoyés.
import { headers } from 'next/headers';
import { requete } from '@/lib/db';
import { adressePour } from '@/lib/domaines';
import type { Examen, Formation } from './contenu';

export type TypeSupport = 'formation' | 'examen';
export interface Membre { id: string; prenom: string; nom: string | null; email: string; role: string | null }
export interface Envoi { jeton: string; membre_id: string | null; email: string; prenom: string | null; nom: string | null; type: TypeSupport;
  envoye_le: string; email_parti: boolean; ouvert_le: string | null; termine_le: string | null; score: number | null; total: number | null;
  contenu: Examen | null; reponses: Record<string, number> | null }

export async function lireSupport<T extends TypeSupport>(resto: string, type: T) {
  const [s] = await requete<{ contenu: T extends 'formation' ? Formation : Examen; cree_le: string }>(
    'select contenu, cree_le::text as cree_le from equipe_support where restaurant_id = $1 and type = $2', [resto, type]);
  return s ?? null;
}

export const lireMembres = (resto: string) => requete<Membre>(
  'select id, prenom, nom, email, role from equipe_membre where restaurant_id = $1 order by lower(prenom), lower(coalesce(nom, \'\'))', [resto]);

export const lireEnvois = (resto: string) => requete<Envoi>(
  `select e.jeton, e.membre_id, e.email, coalesce(m.prenom, e.prenom) as prenom, m.nom, e.type, e.envoye_le::text as envoye_le, e.email_parti,
          e.ouvert_le::text as ouvert_le, e.termine_le::text as termine_le, e.score, e.total, e.contenu, e.reponses
     from equipe_envoi e left join equipe_membre m on m.id = e.membre_id
    where e.restaurant_id = $1 order by e.envoye_le desc limit 200`, [resto]);

/** Adresse du lien d'un membre de l'équipe (côté apps des clients, sans connexion). */
export async function lienEquipe(jeton: string) {
  const chemin = `/equipe/${jeton}`;
  const base = adressePour(chemin);
  if (base) return `${base}${chemin}`;
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}${chemin}`;
}
