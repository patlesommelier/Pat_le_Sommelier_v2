'use server';
// Liens de l'équipe de salle (sans connexion) : formation regardée jusqu'au bout, réponses à l'examen.
import { requete } from '@/lib/db';
import { corriger, type Examen } from '@/lib/equipe/contenu';

export async function formationTerminee(jeton: string) {
  await requete(`update equipe_envoi set termine_le = coalesce(termine_le, now()) where jeton = $1 and type = 'formation'`, [jeton]);
}

/** Note l'examen (une seule fois) et renvoie les corrections. */
export async function repondreExamen(jeton: string, reponses: Record<string, number>) {
  const [e] = await requete<{ contenu: Examen | null; termine_le: string | null; reponses: Record<string, number> | null }>(
    `select contenu, termine_le::text as termine_le, reponses from equipe_envoi where jeton = $1 and type = 'examen'`, [jeton]);
  if (!e?.contenu) return { erreur: 'Ce lien n’est plus valable.' };
  if (e.termine_le && e.reponses) return corriger(e.contenu, e.reponses);
  const propres = Object.fromEntries(e.contenu.questions.map((q) => [q.id, Number.isInteger(reponses?.[q.id]) ? reponses[q.id] : -1]));
  const resultat = corriger(e.contenu, propres);
  await requete('update equipe_envoi set termine_le = now(), score = $2, total = $3, reponses = $4 where jeton = $1 and termine_le is null',
    [jeton, resultat.score, resultat.total, JSON.stringify(propres)]);
  return resultat;
}
