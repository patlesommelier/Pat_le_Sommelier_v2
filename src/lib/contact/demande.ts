'use server';
// Formulaire de contact de la page d'accueil (quidvinum.com) : nom du contact, nom du restaurant, e-mail, téléphone.
// Le site de LVQNEP (lvqnep.com) envoie le même formulaire avec origine=lvqnep et le profil (vigneron ou restaurant).
// La demande est enregistrée (table demande_contact) puis signalée par e-mail à l'adresse CONTACT_EMAIL
// (par défaut pat@lvqnep.com : pas encore de boîte quidvinum.com). Sans envoi d'e-mails configuré, elle reste en base.
import { headers } from 'next/headers';
import { requete } from '@/lib/db';
import { envoyerEmail } from '@/lib/email';

/** Les valeurs saisies reviennent avec l'erreur : le formulaire se vide après chaque envoi, on le remplit à nouveau. */
export interface EtatContact { envoye: boolean; erreur: string | null; valeurs?: { contact: string; restaurant: string; email: string; telephone: string; profil?: string }; }

const PROFILS: Record<string, string> = { vigneron: 'Vigneron', restaurant: 'Restaurant' };

const destinataire = () => process.env.CONTACT_EMAIL?.trim() || 'pat@lvqnep.com';
const propre = (v: FormDataEntryValue | null, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Au plus quelques demandes par heure et par connexion : un formulaire public attire les robots. */
const recentes = new Map<string, number[]>();
function tropDeDemandes(cle: string) {
  const maintenant = Date.now();
  const liste = (recentes.get(cle) ?? []).filter((t) => maintenant - t < 3600_000);
  liste.push(maintenant);
  recentes.set(cle, liste);
  return liste.length > 5;
}

export async function demanderContact(_avant: EtatContact, formulaire: FormData): Promise<EtatContact> {
  // Champ piège invisible : seul un robot le remplit. On répond comme si tout allait bien.
  if (propre(formulaire.get('site'), 200)) return { envoye: true, erreur: null };

  const contact = propre(formulaire.get('contact'), 120);
  const restaurant = propre(formulaire.get('restaurant'), 160);
  const email = propre(formulaire.get('email'), 200).toLowerCase();
  const telephone = propre(formulaire.get('telephone'), 40);
  const lvqnep = formulaire.get('origine') === 'lvqnep';
  const profil = lvqnep ? propre(formulaire.get('profil'), 20) : '';
  const valeurs = { contact, restaurant, email, telephone, profil };
  const refuser = (erreur: string): EtatContact => ({ envoye: false, erreur, valeurs });
  if (lvqnep && !PROFILS[profil]) return refuser('Dites-nous si vous êtes vigneron ou restaurateur.');
  if (!contact || !restaurant || !email || !telephone) return refuser(lvqnep ? 'Merci de remplir tous les champs.' : 'Merci de remplir les quatre champs.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return refuser('Cette adresse e-mail ne semble pas correcte.');
  if ((telephone.match(/\d/g) ?? []).length < 8) return refuser('Ce numéro de téléphone ne semble pas complet.');

  const h = await headers();
  const connexion = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'inconnue';
  if (tropDeDemandes(connexion)) return refuser('Trop de demandes envoyées. Merci de réessayer plus tard.');

  let id: number;
  try {
    const [ligne] = await requete<{ id: number }>(
      'insert into demande_contact (contact, restaurant, email, telephone, origine, profil) values ($1, $2, $3, $4, $5, $6) returning id',
      [contact, restaurant, email, telephone, lvqnep ? 'lvqnep' : 'quidvinum', profil || null],
    );
    id = ligne.id;
  } catch (err) {
    console.error('[contact] enregistrement impossible', (err as Error).message);
    return refuser('Votre demande n’a pas pu être enregistrée. Merci de réessayer dans un instant.');
  }

  const refus = await envoyerEmail({
    a: destinataire(), repondreA: email,
    sujet: lvqnep ? `LVQNEP : demande de contact de ${restaurant} (${PROFILS[profil].toLowerCase()})` : `Quid Vinum : demande de contact de ${restaurant}`,
    texte: lvqnep
      ? `Nouvelle demande de contact depuis lvqnep.com\n\nProfil : ${PROFILS[profil]}\nContact : ${contact}\n${profil === 'vigneron' ? 'Domaine' : 'Restaurant'} : ${restaurant}\nE-mail : ${email}\nTéléphone : ${telephone}\n`
      : `Nouvelle demande de contact depuis quidvinum.com\n\nContact : ${contact}\nRestaurant : ${restaurant}\nE-mail : ${email}\nTéléphone : ${telephone}\n`,
  });
  if (refus) console.error('[contact] e-mail non envoyé', refus);
  else await requete('update demande_contact set email_envoye = true where id = $1', [id]).catch(() => undefined);
  return { envoye: true, erreur: null };
}
