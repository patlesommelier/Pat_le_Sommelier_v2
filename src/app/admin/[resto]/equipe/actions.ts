'use server';
// Transmission à l'équipe (espace restaurant) : créer la formation et l'examen, gérer les membres de l'équipe, leur envoyer
// les liens par e-mail.
import { randomBytes, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requete } from '@/lib/db';
import { exigerAcces } from '@/lib/admin/auth';
import { emailsCoupes } from '@/lib/admin/stocks';
import { envoyerEmail } from '@/lib/email';
import { creerExamen, creerFormation } from '@/lib/equipe/contenu';
import { lienEquipe, lireSupport, type TypeSupport } from '@/lib/equipe/donnees';
import type { Retour } from '@/components/admin/FormulaireAdmin';

const txt = (f: FormData, k: string) => String(f.get(k) ?? '').replace(/\s+/g, ' ').trim();
const revalider = (resto: string) => revalidatePath(`/admin/${resto}/equipe`, 'layout');

/** Crée (ou met à jour) la formation ou l'examen depuis la carte, le menu et les accords d'aujourd'hui. */
export async function creerSupport(resto: string, type: TypeSupport): Promise<Retour> {
  await exigerAcces(resto);
  try {
    const contenu = type === 'formation' ? await creerFormation(resto) : await creerExamen(resto);
    await requete(`insert into equipe_support (restaurant_id, type, contenu) values ($1, $2, $3)
                   on conflict (restaurant_id, type) do update set contenu = excluded.contenu, cree_le = now()`, [resto, type, JSON.stringify(contenu)]);
  } catch (e) { return { erreur: (e as Error).message }; }
  revalider(resto);
  return { ok: type === 'formation' ? 'Formation créée depuis votre carte et vos accords.' : 'Examen créé : de nouvelles questions sur votre carte et vos accords.' };
}

export async function ajouterMembre(resto: string, f: FormData): Promise<Retour> {
  await exigerAcces(resto);
  const prenom = txt(f, 'prenom').slice(0, 60), nom = txt(f, 'nom').slice(0, 80) || null, role = txt(f, 'role').slice(0, 60) || null;
  const email = txt(f, 'email').toLowerCase();
  if (!prenom) return { erreur: 'Indiquez le prénom.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erreur: 'Cette adresse e-mail n’est pas valable.' };
  await requete(`insert into equipe_membre (id, restaurant_id, prenom, nom, email, role) values ($1, $2, $3, $4, $5, $6)
                 on conflict (restaurant_id, email) do update set prenom = excluded.prenom, nom = excluded.nom, role = excluded.role`,
  [randomUUID(), resto, prenom, nom, email, role]);
  revalider(resto);
  return { ok: `${prenom} fait partie de l’équipe.` };
}

export async function supprimerMembre(resto: string, id: string): Promise<Retour> {
  await exigerAcces(resto);
  await requete('delete from equipe_membre where restaurant_id = $1 and id = $2', [resto, id]);
  revalider(resto);
  return { ok: 'Retiré de l’équipe (ses résultats restent dans le suivi).' };
}

/** Envoie à chaque membre coché son lien personnel vers la formation ou l'examen. */
export async function envoyerAEquipe(resto: string, f: FormData): Promise<Retour> {
  const u = await exigerAcces(resto);
  const type: TypeSupport = f.get('type') === 'examen' ? 'examen' : 'formation';
  const ids = f.getAll('membre').map(String);
  if (!ids.length) return { erreur: 'Cochez au moins une personne de l’équipe.' };
  const support = await lireSupport(resto, type);
  if (!support) return { erreur: type === 'formation' ? 'Créez d’abord la formation (menu Formation).' : 'Créez d’abord l’examen (menu Examen).' };
  const [[r], membres, coupes] = await Promise.all([requete<{ nom: string }>('select nom from restaurant where id = $1', [resto]),
    requete<{ id: string; prenom: string; email: string }>('select id, prenom, email from equipe_membre where restaurant_id = $1 and id = any($2)', [resto, ids]),
    emailsCoupes(resto)]);
  const erreurs: string[] = [];
  let partis = 0;
  for (const m of membres) {
    const jeton = randomBytes(18).toString('base64url');
    await requete(`insert into equipe_envoi (jeton, restaurant_id, membre_id, email, prenom, type, contenu) values ($1, $2, $3, $4, $5, $6, $7)`,
      [jeton, resto, m.id, m.email, m.prenom, type, type === 'examen' ? JSON.stringify(support.contenu) : null]);
    if (coupes) continue;
    const lien = await lienEquipe(jeton);
    const n = type === 'examen' ? (support.contenu as { questions: unknown[] }).questions.length : 0;
    const erreur = await envoyerEmail({ a: m.email, repondreA: u.email, sujet: type === 'formation' ? `${r?.nom} : votre formation sur la carte des vins` : `${r?.nom} : l’examen sur la carte des vins`,
      texte: type === 'formation'
        ? `Bonjour ${m.prenom},\n\n${r?.nom} vous invite à suivre sa formation sur la carte des vins et les accords avec les plats : une dizaine de diapositives, environ dix minutes.\n\n${lien}\n\nBonne découverte !\nPat le sommelier`
        : `Bonjour ${m.prenom},\n\n${r?.nom} vous propose un petit examen sur sa carte des vins et ses accords : ${n} questions, environ cinq minutes.\n\n${lien}\n\nBonne chance !\nPat le sommelier` });
    if (erreur) erreurs.push(`${m.prenom} : ${erreur}`);
    else { partis++; await requete('update equipe_envoi set email_parti = true where jeton = $1', [jeton]); }
  }
  revalider(resto);
  if (coupes) return { ok: `${membres.length} lien(s) créé(s). Les e-mails ne partent pas tant que le restaurant n’est pas actif : copiez les liens dans le suivi ci-dessous.` };
  if (erreurs.length) return { erreur: `${partis} e-mail(s) envoyé(s). ${erreurs[0]}` };
  return { ok: `${partis} e-mail${partis > 1 ? 's' : ''} envoyé${partis > 1 ? 's' : ''}.` };
}

export async function supprimerEnvoi(resto: string, jeton: string): Promise<Retour> {
  await exigerAcces(resto);
  await requete('delete from equipe_envoi where restaurant_id = $1 and jeton = $2', [resto, jeton]);
  revalider(resto);
  return { ok: 'Lien supprimé : il ne s’ouvre plus.' };
}
