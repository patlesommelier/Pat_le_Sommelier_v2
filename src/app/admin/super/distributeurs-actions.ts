'use server';
// Super-admin — distributeurs de Quid Vinum : coordonnées, remises, tarif (PDF lu par Claude), vins et prix.
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { enregistrerCoordonneesQv } from '@/lib/distributeurs/donnees';
import { lireTarif, TYPE_DOCX } from '@/lib/distributeurs/lecture';
import { completerVinsDistributeur, recadrerPhotosDistributeur } from '@/lib/distributeurs/completer';
import { ajouterCuveesManquantes, ajouterProducteurBase, completerDepuisLesCartes, relierProducteur } from '@/lib/distributeurs/rattachement';
import { getProducteursDistributeur } from '@/lib/distributeurs/donnees';
import { cleVin, contenanceTarif, prixRemise } from '@/lib/distributeurs/tarif';
import { typeReel } from '@/lib/inscription/fichiers';
import { deposerImage } from '@/lib/admin/fichiers';
import { passerEnDistributeurQv } from '@/lib/distributeurs/non-signes';
import { vinsDuFrigoDansLaCave } from '@/lib/frigos/winems';

type Retour = { ok?: string; erreur?: string };
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
/** Nombre (virgule ou point) ; vide : null ; illisible : undefined. */
const nombre = (f: FormData, k: string): number | null | undefined => {
  const v = txt(f, k);
  if (v === null) return null;
  const n = Number(v.replace(/\s|€|%/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : undefined;
};
const page = (id: string) => `/admin/super/distributeurs/${id}`;
// (les deux dernières pages montrent des blocs de la fiche de LVQNEP)
const rafraichir = (id?: string) => { revalidatePath('/admin/super/distributeurs'); if (id) revalidatePath(page(id)); revalidatePath('/admin/super/lvqnep/producteurs'); revalidatePath('/admin/super/lvqnep/societe'); revalidatePath('/admin/super/winems'); };
const TARIF_MAX = 20 * 1024 * 1024;

export async function creerDistributeur(f: FormData) {
  await exigerAdmin();
  const nom = txt(f, 'nom')?.slice(0, 120);
  if (!nom) redirect('/admin/super/distributeurs?erreur=Indiquez%20le%20nom%20du%20distributeur.');
  const [existant] = await requete<{ id: string }>('select id from distributeur where lower(nom) = lower($1)', [nom]);
  const id = existant?.id ?? randomUUID();
  if (!existant) await requete('insert into distributeur (id, nom) values ($1, $2)', [id, nom]);
  rafraichir();
  redirect(page(id));
}

/**
 * Logo dans un format et un poids acceptés par le stockage des images (PNG, JPG, WebP ou SVG, 5 Mo au plus) :
 * un autre format (GIF, AVIF, TIFF…) ou une image trop lourde est converti en PNG, réduit à 800 pixels au plus.
 */
async function logoAccepte(f: File): Promise<File> {
  if (['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(f.type) && f.size <= 4 * 1024 * 1024) return f;
  try {
    const png = await sharp(Buffer.from(await f.arrayBuffer())).rotate().resize(800, 800, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    return new File([new Uint8Array(png)], 'logo.png', { type: 'image/png' });
  } catch {
    throw new Error('image illisible ; envoyez-la en PNG ou en JPG.');
  }
}

export async function enregistrerDistributeur(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const nom = txt(f, 'nom')?.slice(0, 120);
  if (!nom) return { erreur: 'Le nom ne peut pas être vide.' };
  // LVQNEP (« Données société ») : coordonnées et logo seulement. Son tarif vient de sa cave et ses remises se règlent par
  // restaurant : remises, calcul des prix QV, source et modèle de lecture ne sont ni demandés ni modifiés.
  const [actuel] = await requete<{ nom: string }>('select nom from distributeur where id = $1', [id]);
  if (/lvqnep/i.test(actuel?.nom ?? '')) {
    if (!/lvqnep/i.test(nom)) return { erreur: 'Le nom doit garder « LVQNEP » : c’est à lui que Quid Vinum reconnaît votre distributeur.' };
    const mail = txt(f, 'email');
    if (mail && !/^\S+@\S+\.\S+$/.test(mail)) return { erreur: 'L’adresse e-mail ne semble pas valide.' };
    const image = f.get('logo');
    let logoLv: string | null | undefined;
    if (image instanceof File && image.size) {
      try { logoLv = await deposerImage(await logoAccepte(image), 'distributeurs'); } catch (e) { return { erreur: `Logo non enregistré : ${(e as Error).message}` }; }
    } else if (f.get('retirer_logo') === 'on') logoLv = null;
    try {
      await requete(`update distributeur set nom = $2, adresse = $3, tva = $4, contact = $5, telephone = $6, email = $7, site = $8, notes = $9, actif = $10,
                     logo_url = case when $11 then $12 else logo_url end, presentation = $13 where id = $1`,
        [id, nom, txt(f, 'adresse'), txt(f, 'tva'), txt(f, 'contact'), txt(f, 'telephone'), mail, txt(f, 'site'), txt(f, 'notes'), f.get('actif') === 'on',
          logoLv !== undefined, logoLv ?? null, txt(f, 'presentation')?.slice(0, 400) ?? null]);
    } catch {
      return { erreur: `Un autre distributeur s’appelle déjà « ${nom} ».` };
    }
    rafraichir(id);
    return { ok: 'Données société enregistrées.' };
  }
  const remise = nombre(f, 'remise_qv');
  if (remise === undefined || (remise != null && remise > 100)) return { erreur: 'La remise QV doit être un pourcentage, par exemple 20.' };
  if (txt(f, 'calcul_qv') === 'remise' && remise == null) return { erreur: 'Indiquez la remise QV (%) pour calculer les prix QV, par exemple 10.' };
  const remiseResto = nombre(f, 'remise_restaurant');
  if (remiseResto === undefined || (remiseResto != null && remiseResto >= 100)) return { erreur: 'La remise des restaurants doit être un pourcentage, par exemple 8.' };
  // Remise QV d'avant : les prix publics qu'elle avait servi à retrouver sont recalculés avec la nouvelle.
  const [avant] = await requete<{ remise_qv: number | null }>('select remise_qv::float8 as remise_qv from distributeur where id = $1', [id]);
  const email = txt(f, 'email');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { erreur: 'L’adresse e-mail ne semble pas valide.' };
  const modele = ['sonnet', 'haiku', 'opus'].includes(txt(f, 'modele_lecture') ?? '') ? txt(f, 'modele_lecture') : 'sonnet';
  const source = txt(f, 'source') === 'api' ? 'api' : 'fichier';
  // Logo : nouvelle image déposée (stockage des images), ou retiré.
  const fichierLogo = f.get('logo');
  let logo: string | null | undefined;
  if (fichierLogo instanceof File && fichierLogo.size) {
    try { logo = await deposerImage(await logoAccepte(fichierLogo), 'distributeurs'); } catch (e) { return { erreur: `Logo non enregistré : ${(e as Error).message}` }; }
  } else if (f.get('retirer_logo') === 'on') logo = null;
  try {
    await requete(`update distributeur set nom = $2, adresse = $3, tva = $4, contact = $5, telephone = $6, email = $7, site = $8, remise_qv = $9,
                   notes = $10, actif = $11, modele_lecture = $12, source = $13, logo_url = case when $14 then $15 else logo_url end, remise_restaurant = $16 where id = $1`,
      [id, nom, txt(f, 'adresse'), txt(f, 'tva'), txt(f, 'contact'), txt(f, 'telephone'), email, txt(f, 'site'), remise, txt(f, 'notes'), f.get('actif') === 'on',
        modele, source, logo !== undefined, logo ?? null, remiseResto ?? 0]);
  } catch {
    return { erreur: `Un autre distributeur s’appelle déjà « ${nom} ».` };
  }
  // Prix QV calculés : recalculés depuis le prix public avec la nouvelle remise (le prix lu devient le prix public s'il n'y en avait pas).
  const calcul = txt(f, 'calcul_qv') === 'remise' ? 'remise' : 'liste';
  await requete('update distributeur set calcul_qv = $2, presentation = $3 where id = $1', [id, calcul, txt(f, 'presentation')?.slice(0, 400) ?? null]);
  if (calcul === 'remise' && remise != null) {
    await requete(`update distributeur_vin set prix_catalogue = coalesce(prix_catalogue, prix_qv),
                     prix_qv = round(coalesce(prix_catalogue, prix_qv) * (1 - $2::numeric / 100), 2), maj_le = now()
                    where distributeur_id = $1 and coalesce(prix_catalogue, prix_qv) is not null
                      and prix_qv is distinct from round(coalesce(prix_catalogue, prix_qv) * (1 - $2::numeric / 100), 2)`, [id, remise]);
  }
  // Prix QV lus dans la liste, sans prix public : le prix public est retrouvé avec la remise QV (prix QV ÷ (1 − remise)) ;
  // ceux retrouvés avec l'ancienne remise suivent la nouvelle (un prix public lu sur le tarif ne change pas).
  if (calcul === 'liste' && remise != null && remise > 0 && remise < 100) {
    await requete(`update distributeur_vin set prix_catalogue = round(prix_qv / (1 - $2::numeric / 100), 2), maj_le = now()
                    where distributeur_id = $1 and prix_qv is not null
                      and (prix_catalogue is null or ($3::numeric > 0 and $3::numeric < 100 and prix_catalogue = round(prix_qv / (1 - $3::numeric / 100), 2)))
                      and prix_catalogue is distinct from round(prix_qv / (1 - $2::numeric / 100), 2)`, [id, remise, avant?.remise_qv ?? null]);
  }
  // Le nom suit chez les restaurants qui l'ont choisi.
  await requete('update fournisseur set nom = $2 where distributeur_id = $1', [id, nom]);
  rafraichir(id);
  return { ok: 'Distributeur enregistré.' };
}

/** Distributeur des restaurants → distributeur Quid Vinum (nouveau ou existant), chez tous ses restaurants ; on ouvre sa fiche. */
export async function passerEnQv(f: FormData) {
  await exigerAdmin();
  const cle = txt(f, 'cle');
  const cible = txt(f, 'cible');
  const r = cle ? await passerEnDistributeurQv(cle, cible && cible !== 'nouveau' ? cible : null) : null;
  if (!r) redirect(`/admin/super/distributeurs?${new URLSearchParams({ erreur: 'Distributeur introuvable : rechargez la page.' })}#non-signes`);
  revalidatePath('/admin', 'layout');
  redirect(`${page(r.id)}?${new URLSearchParams({ ok: `« ${r.nom} » est maintenant distributeur Quid Vinum chez ${r.restaurants} restaurant${r.restaurants > 1 ? 's' : ''}, prévenu${r.restaurants > 1 ? 's' : ''} dans leur espace.`
    + (r.ignores ? ` ${r.ignores} restaurant${r.ignores > 1 ? 's' : ''} verrouillé${r.ignores > 1 ? 's' : ''} sur un autre distributeur QV : inchangé${r.ignores > 1 ? 's' : ''}.` : '')
    + ' Indiquez ses remises et chargez son tarif.' })}`);
}

export async function supprimerDistributeur(id: string) {
  await exigerAdmin();
  await requete('delete from distributeur where id = $1', [id]); // vins et tarifs en cascade ; les fournisseurs des restaurants restent, sans lien
  rafraichir();
  redirect('/admin/super/distributeurs?ok=Distributeur%20supprim%C3%A9.');
}

/** Lance la lecture du tarif (dernier fichier, ou API) en arrière-plan : la page suit l'avancement. */
async function lancerLecture(id: string, depuis: 'fichier' | 'api' = 'fichier') {
  await requete(`update distributeur set lecture_statut = 'en_cours', lecture_message = 'Lecture du tarif…', lecture_le = now() where id = $1`, [id]);
  void lireTarif(requete, id, depuis);
}

/** Type d'un tarif déposé : PDF, Excel (.xlsx), Word (.docx) ou CSV, d'après son contenu et son nom ; null sinon. */
function typeTarif(octets: Uint8Array, nom: string) {
  if (typeReel(octets) === 'application/pdf') return 'application/pdf';
  if (octets[0] === 0x50 && octets[1] === 0x4b && /\.xlsx$/i.test(nom)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (octets[0] === 0x50 && octets[1] === 0x4b && /\.docx$/i.test(nom)) return TYPE_DOCX;
  if (/\.(csv|txt)$/i.test(nom) && !octets.subarray(0, 2000).includes(0)) return 'text/csv';
  return null;
}

/** Nouveau tarif (PDF, Excel, Word ou CSV) : gardé, puis lu ; « ajout » : ses vins s'ajoutent à la liste, aucun n'est retiré. */
export async function deposerTarif(id: string, f: FormData) {
  await exigerAdmin();
  const fichier = f.get('tarif');
  const retour = (m: Record<string, string>) => redirect(`${page(id)}?${new URLSearchParams(m)}`);
  if (!(fichier instanceof File) || !fichier.size) retour({ erreur: 'Choisissez le fichier du tarif (PDF).' });
  const octets = new Uint8Array(await (fichier as File).arrayBuffer());
  if (octets.length > TARIF_MAX) retour({ erreur: 'Fichier trop lourd (20 Mo au maximum).' });
  const nom = (fichier as File).name.slice(0, 160) || 'tarif';
  const type = typeTarif(octets, nom);
  if (!type) retour({ erreur: 'Le tarif doit être un PDF, un fichier Excel (.xlsx), Word (.docx) ou CSV.' });
  await requete('insert into distributeur_tarif (id, distributeur_id, nom, media_type, octets, ajout) values ($1, $2, $3, $4, $5, $6)',
    [randomUUID(), id, nom, type, Buffer.from(octets), f.get('ajout') === 'on']);
  await requete(`update distributeur set source = 'fichier' where id = $1`, [id]);
  await lancerLecture(id);
  rafraichir(id);
  retour({ ok: 'Tarif enregistré : il est en cours de lecture.' });
}

/** Tarif collé depuis le site du distributeur : le texte (lu par Claude) et la version « page web » (pour les étiquettes). */
export async function collerTarif(id: string, f: FormData) {
  await exigerAdmin();
  const texte = String(f.get('texte') ?? '').trim();
  const html = String(f.get('html') ?? '').trim();
  const retour = (m: Record<string, string>) => redirect(`${page(id)}?${new URLSearchParams(m)}`);
  if (texte.length < 40) retour({ erreur: 'Collez d’abord la liste des vins copiée depuis le site du distributeur.' });
  if (texte.length > 2_000_000 || html.length > 15_000_000) retour({ erreur: 'Collage trop long : collez la liste en plusieurs fois.' });
  const date = new Date().toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Brussels' });
  await requete('insert into distributeur_tarif (id, distributeur_id, nom, media_type, octets, html, ajout) values ($1, $2, $3, $4, $5, $6, $7)',
    [randomUUID(), id, `Collage du ${date}`, 'text/plain', Buffer.from(texte, 'utf8'), html || null, f.get('ajout') === 'on']);
  await requete(`update distributeur set source = 'fichier' where id = $1`, [id]);
  await lancerLecture(id);
  rafraichir(id);
  retour({ ok: 'Texte enregistré : il est en cours de lecture.' });
}

export async function relireTarif(id: string): Promise<Retour> {
  await exigerAdmin();
  await lancerLecture(id, 'fichier');
  rafraichir(id);
  return { ok: 'Lecture relancée.' };
}

/**
 * API du distributeur : adresse (https), nom de l'en-tête d'accès et clé. Une clé laissée vide garde celle enregistrée ;
 * « effacer » la retire. La clé n'est jamais renvoyée à la page.
 */
export async function enregistrerApi(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const url = txt(f, 'api_url');
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) return { erreur: 'L’adresse de l’API doit commencer par https://' };
  const entete = txt(f, 'api_entete');
  if (entete && !/^[A-Za-z0-9-]{1,60}$/.test(entete)) return { erreur: 'Nom d’en-tête invalide (ex. Authorization ou X-API-Key).' };
  const cle = txt(f, 'api_cle');
  await requete(`update distributeur set api_url = $2, api_entete = $3, api_cle = case when $5 then null when $4::text is not null then $4 else api_cle end,
                 source = case when $2::text is null then 'fichier' else 'api' end where id = $1`,
    [id, url, entete, cle, f.get('effacer_cle') === 'on']);
  rafraichir(id);
  return { ok: url ? 'API enregistrée : « Lire le tarif depuis l’API » pour l’essayer.' : 'API retirée : le tarif vient des fichiers déposés.' };
}

export async function synchroniserApi(id: string): Promise<Retour> {
  await exigerAdmin();
  const [d] = await requete<{ api_url: string | null }>('select api_url from distributeur where id = $1', [id]);
  if (!d?.api_url) return { erreur: 'Enregistrez d’abord l’adresse de l’API.' };
  await lancerLecture(id, 'api');
  rafraichir(id);
  return { ok: 'Lecture depuis l’API lancée.' };
}

/**
 * Tableau des vins : prix QV (prix_<id>), prix imposé aux restaurants (impose_<id>, vide : prix QV + marge),
 * vin de la base de Pat (cuvee_<id> : une cuvée du producteur, vide : aucune), proposé ou non (actif_<id>).
 */
export async function enregistrerVins(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const ids = [...f.keys()].filter((k) => k.startsWith('prix_')).map((k) => k.slice(5));
  if (!ids.length) return { ok: 'Rien à enregistrer.' };
  const [d] = await requete<{ calcul_qv: string; remise_qv: number | null; nom: string }>('select calcul_qv, remise_qv::float8 as remise_qv, nom from distributeur where id = $1', [id]);
  // LVQNEP : ses prix et ce qui est proposé aux restaurants se règlent dans sa cave ; ici, rien de cela n'est modifié.
  const prixAilleurs = /lvqnep/i.test(d?.nom ?? '');
  const publies = ids.map((v) => (f.has(`publie_${v}`) ? nombre(f, `publie_${v}`) : null));
  // Remise en % : le prix QV suit le prix public ; sinon il est saisi.
  const prix = ids.map((v, i) => (d?.calcul_qv === 'remise' && d.remise_qv != null && publies[i] != null ? prixRemise(publies[i]!, d.remise_qv) : nombre(f, `prix_${v}`)));
  const lisibles = (i: number) => prix[i] !== undefined && publies[i] !== undefined;
  const illisibles = ids.filter((_, i) => !lisibles(i)).length;
  await requete(
    `update distributeur_vin v set prix_qv = case when $6 then v.prix_qv else x.prix end,
            prix_catalogue = case when $6 then v.prix_catalogue else x.publie end,
            actif = case when $6 then v.actif else x.actif end,
            hors_vente_restaurant = case when $6 then v.hors_vente_restaurant else not x.actif end, maj_le = now()
       from unnest($2::text[], $3::numeric[], $4::bool[], $5::numeric[]) as x(id, prix, actif, publie)
      where v.distributeur_id = $1 and v.id = x.id`,
    [id, ids.filter((_, i) => lisibles(i)), prix.filter((_, i) => lisibles(i)),
      ids.filter((_, i) => lisibles(i)).map((v) => f.get(`actif_${v}`) === 'on'), publies.filter((_, i) => lisibles(i)), prixAilleurs]);
  // Vin de la base choisi à la main : seulement ceux qui ont changé, et seulement une cuvée du producteur relié.
  const actuels = new Map((await requete<{ id: string; cuvee_id: string | null }>(
    'select id, cuvee_id from distributeur_vin where distributeur_id = $1 and id = any($2)', [id, ids])).map((r) => [r.id, r.cuvee_id ?? '']));
  const changes = ids.filter((v) => f.has(`cuvee_${v}`) && (txt(f, `cuvee_${v}`) ?? '') !== actuels.get(v));
  for (const v of changes) {
    await requete(`update distributeur_vin d set cuvee_id = $3, cuvee_manuel = true
                    where d.distributeur_id = $1 and d.id = $2 and ($3::text is null or exists (select 1 from cuvee c where c.id = $3 and c.producteur_id = d.producteur_id))`,
      [id, v, txt(f, `cuvee_${v}`)]);
  }
  // Vin de la base choisi : sa photo (base, carte d'un restaurant) suit tout de suite.
  if (changes.length) await completerDepuisLesCartes(requete, id).catch((e) => console.error('[distributeur] photos', e));
  rafraichir(id);
  return illisibles ? { erreur: `Enregistré, sauf ${illisibles} prix illisible${illisibles > 1 ? 's' : ''} (écrivez par exemple 12,50).` } : { ok: 'Vins enregistrés.' };
}

// ───────── Lien avec la base de Pat ─────────
/** Producteur du tarif (nom écrit) relié à un producteur de la base : par son identifiant (proposition), ou son nom exact (liste). */
export async function associerProducteur(id: string, nomTarif: string, producteurId: string | null, f: FormData): Promise<Retour> {
  await exigerAdmin();
  let cible = producteurId;
  if (!cible) {
    const nom = txt(f, 'nom_base');
    if (!nom) return { erreur: 'Choisissez un producteur de la liste.' };
    const [p] = await requete<{ id: string }>(`select id from producteur where lower(nom) = lower($1) and statut <> 'retire' order by statut = 'valide' desc limit 1`, [nom]);
    if (!p) return { erreur: `« ${nom} » n’est pas dans la base : choisissez un nom de la liste, ou ajoutez le producteur.` };
    cible = p.id;
  }
  await relierProducteur(requete, id, nomTarif, cible);
  rafraichir(id);
  return { ok: 'Producteur relié : ses vins sont rattachés à la base.' };
}

export async function retirerLienProducteur(id: string, nomTarif: string): Promise<Retour> {
  await exigerAdmin();
  await relierProducteur(requete, id, nomTarif, null);
  rafraichir(id);
  return { ok: 'Lien retiré.' };
}

export async function ajouterProducteur(id: string, nomTarif: string): Promise<Retour> {
  await exigerAdmin();
  if (!nomTarif) return { erreur: 'Ce vin n’indique pas de producteur.' };
  await ajouterProducteurBase(requete, id, nomTarif);
  rafraichir(id);
  revalidatePath('/admin/super/producteurs');
  return { ok: `« ${nomTarif} » est ajouté à la base, à valider dans Producteurs.` };
}

/** Producteurs sans lien et sans proposition : tous ajoutés à la base, à valider. */
export async function ajouterProducteursSansProposition(id: string): Promise<Retour> {
  await exigerAdmin();
  const aAjouter = (await getProducteursDistributeur(id)).filter((p) => p.nom && !p.producteur_id && !p.suggestions.length);
  for (const p of aAjouter) await ajouterProducteurBase(requete, id, p.nom);
  rafraichir(id);
  revalidatePath('/admin/super/producteurs');
  return { ok: aAjouter.length ? `${aAjouter.length} producteur${aAjouter.length > 1 ? 's' : ''} ajouté${aAjouter.length > 1 ? 's' : ''} à la base, à valider dans Producteurs.` : 'Aucun producteur à ajouter.' };
}

/** Cépages et appellations des vins à valider de ce distributeur, cherchés sur son site public (en arrière-plan). */
export async function completerVins(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const aussiDejaCherches = f.get('aussi_deja') === 'on';
  await requete(`update distributeur set completion_statut = 'en_cours', completion_message = 'Recherche des cépages et appellations…', completion_le = now() where id = $1`, [id]);
  void completerVinsDistributeur(requete, id, { aussiDejaCherches });
  rafraichir(id);
  return { ok: 'Recherche lancée : la page se met à jour pendant la recherche.' };
}

/** Photos des vins de ce distributeur recadrées sur l'étiquette (en arrière-plan). */
export async function recadrerPhotos(id: string): Promise<Retour> {
  await exigerAdmin();
  await requete(`update distributeur set completion_statut = 'en_cours', completion_message = 'Recadrage des photos sur l’étiquette…', completion_le = now() where id = $1`, [id]);
  void recadrerPhotosDistributeur(requete, id);
  rafraichir(id);
  return { ok: 'Recadrage lancé : la page se met à jour pendant le travail.' };
}

/** Vins des producteurs reliés, absents de la base : ajoutés comme vins à valider (Vins de la base). */
export async function ajouterVinsBase(id: string): Promise<Retour> {
  await exigerAdmin();
  const n = await ajouterCuveesManquantes(requete, id);
  rafraichir(id);
  revalidatePath('/admin/super/vins');
  return { ok: n ? `${n} vin${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} à la base, à valider dans Vins de la base.` : 'Tous les vins des producteurs reliés sont déjà dans la base.' };
}

export async function ajouterVinDistributeur(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const libelle = txt(f, 'libelle')?.slice(0, 200);
  if (!libelle) return { erreur: 'Indiquez le nom du vin (appellation, cuvée).' };
  const publie = nombre(f, 'publie');
  const [d] = await requete<{ calcul_qv: string; remise_qv: number | null }>('select calcul_qv, remise_qv::float8 as remise_qv from distributeur where id = $1', [id]);
  const prix = d?.calcul_qv === 'remise' && d.remise_qv != null && publie != null ? prixRemise(publie, d.remise_qv) : nombre(f, 'prix');
  if (prix === undefined || publie === undefined) return { erreur: 'Prix illisible : écrivez par exemple 12,50.' };
  const millesime = txt(f, 'millesime');
  const v = { producteur: txt(f, 'producteur'), libelle, millesime: millesime && /^\d{4}$/.test(millesime) ? millesime : null, contenance: contenanceTarif(txt(f, 'contenance')) };
  const [{ ordre }] = await requete<{ ordre: number }>('select coalesce(max(ordre), 0) + 1 as ordre from distributeur_vin where distributeur_id = $1', [id]);
  const r = await requete(`insert into distributeur_vin (id, distributeur_id, cle, producteur_texte, libelle, millesime, contenance, couleur, prix_qv, ordre, prix_catalogue)
                           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) on conflict (distributeur_id, cle) do nothing returning id`,
    [randomUUID(), id, cleVin(v), v.producteur, v.libelle, v.millesime, v.contenance, txt(f, 'couleur'), prix, ordre, publie]);
  if (!r.length) return { erreur: 'Ce vin est déjà dans la liste.' };
  rafraichir(id);
  return { ok: 'Vin ajouté.' };
}

/** Remise (%) de chaque restaurant chez ce distributeur, sur son prix public ; vide : la remise par défaut du distributeur. */
export async function enregistrerRemises(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const ids = [...f.keys()].filter((k) => k.startsWith('remise_')).map((k) => k.slice(7));
  const remises = ids.map((r) => nombre(f, `remise_${r}`));
  if (remises.some((m) => m === undefined || (m != null && m >= 100))) return { erreur: 'Chaque remise doit être un pourcentage, par exemple 8 (ou vide : celle du distributeur).' };
  await requete(`update fournisseur f set remise = x.remise from unnest($2::text[], $3::numeric[]) as x(id, remise) where f.distributeur_id = $1 and f.id = x.id`,
    [id, ids, remises]);
  rafraichir(id);
  return { ok: 'Remises des restaurants enregistrées.' };
}

/** Coordonnées de Quid Vinum : destinataire des commandes des restaurants (distributeurs de la base). */
export async function enregistrerQv(f: FormData): Promise<Retour> {
  await exigerAdmin();
  const email = txt(f, 'qv_email');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { erreur: 'L’adresse e-mail ne semble pas valide.' };
  await enregistrerCoordonneesQv({ qv_nom: txt(f, 'qv_nom'), qv_email: email, qv_adresse: txt(f, 'qv_adresse'), qv_tva: txt(f, 'qv_tva'), qv_telephone: txt(f, 'qv_telephone') });
  rafraichir();
  return { ok: 'Coordonnées de Quid Vinum enregistrées.' };
}

/**
 * Frigo connecté (LVQNEP) : pour chaque vin, le vin WineMS lié (les bouteilles du frigo de ce vin s'y rattachent) et les prix
 * propres à chaque restaurant relié à WineMS (prix d'achat convenu, prix de vente de départ sur sa carte). Vide : retiré.
 */
export async function enregistrerFrigoDistributeur(id: string, f: FormData): Promise<Retour> {
  await exigerAdmin();
  const lignes = await requete<{ id: string; cle: string; winems_vin_id: string | null }>('select id, cle, winems_vin_id from distributeur_vin where distributeur_id = $1', [id]);
  const restos = await requete<{ id: string }>('select id from restaurant where winems_client_id is not null');
  const choix = new Map<string, string | null>();
  for (const l of lignes) if (f.has(`winems_${l.id}`)) choix.set(l.id, (txt(f, `winems_${l.id}`) ?? '').trim() || null);
  // Un vin WineMS choisi sur une nouvelle ligne la quitte l'ancienne : le choix qui vient de changer l'emporte.
  const fusions = new Map<string, string>(); // vin gardé → doublon fondu dedans
  const autres = new Map<string, string>(); // doublon → son numéro WineMS, à retenir sur le vin gardé qui a déjà le sien
  for (const l of lignes) {
    const w = choix.get(l.id);
    if (!w || w === l.winems_vin_id) continue;
    for (const k of lignes) {
      if (k.id === l.id || (choix.get(k.id) ?? k.winems_vin_id) !== w) continue;
      choix.set(k.id, null);
      // L'autre ligne est un vin ajouté pour le frigo (doublon d'un vin que LVQNEP avait déjà) : fondu dans celle-ci.
      if (k.cle.startsWith('frigo|')) fusions.set(l.id, k.id);
    }
  }
  // « C'est le même vin que… » choisi sur un vin ajouté depuis WineMS : fondu dans ce vin du catalogue, qui reprend son lien WineMS.
  for (const k of lignes) {
    const garde = txt(f, `fondre_${k.id}`);
    if (!garde || garde === k.id || !k.winems_vin_id || !lignes.some((l) => l.id === garde) || [...fusions.values()].includes(k.id)) continue;
    // Le vin gardé a déjà son vin WineMS (WineMS porte deux fiches du même vin) : il le garde, et retient le numéro du doublon
    // à côté. Sans cela, l'un des deux numéros se retrouvait sans ligne et son doublon revenait à la synchronisation suivante.
    const dejaLie = choix.has(garde) ? choix.get(garde) : lignes.find((l) => l.id === garde)?.winems_vin_id;
    if (dejaLie && dejaLie !== k.winems_vin_id) autres.set(k.id, k.winems_vin_id); else choix.set(garde, k.winems_vin_id);
    choix.set(k.id, null);
    fusions.set(garde, k.id);
  }
  // Case « Frigo » : le vin peut aller dans le frigo (proposé dans « Tags et bouteilles »). Seulement les lignes affichées.
  const affichees = lignes.filter((l) => f.has(`frigo_vu_${l.id}`)).map((l) => l.id);
  if (affichees.length) await requete(`update distributeur_vin v set frigo = x.frigo from unnest($1::text[], $2::bool[]) as x(id, frigo) where v.id = x.id and v.frigo is distinct from x.frigo`,
    [affichees, affichees.map((l) => f.get(`frigo_${l}`) === 'on')]);
  const vus = new Set<string>();
  for (const w of choix.values()) { if (w && vus.has(w)) return { erreur: 'Un même vin WineMS est choisi sur deux lignes : gardez-le sur une seule.' }; if (w) vus.add(w); }
  for (const [l] of choix) await requete('update distributeur_vin set winems_vin_id = null where id = $1', [l]);
  for (const [l, w] of choix) if (w) await requete('update distributeur_vin set winems_vin_id = $2 where id = $1', [l, w]);
  for (const [garde, doublon] of fusions) {
    await requete(`insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente)
                   select $1, restaurant_id, prix, prix_vente from distributeur_vin_prix_restaurant where distributeur_vin_id = $2
                   on conflict (distributeur_vin_id, restaurant_id) do nothing`, [garde, doublon]);
    await requete('update frigo_bouteille set distributeur_vin_id = $1 where distributeur_vin_id = $2', [garde, doublon]);
    // Les tags associés au doublon suivent le vin gardé (sinon ils perdraient leur vin), avec ses millésimes connus et sa case « Frigo ».
    await requete('update centiloc_tag set distributeur_vin_id = $1 where distributeur_vin_id = $2', [garde, doublon]);
    await requete(`update distributeur_vin g set frigo = g.frigo or d.frigo, millesimes_frigo = array(select distinct m from unnest(g.millesimes_frigo || d.millesimes_frigo) as m order by m)
                     from distributeur_vin d where g.id = $1 and d.id = $2`, [garde, doublon]);
    await requete('update commande_ligne set distributeur_vin_id = $1 where distributeur_vin_id = $2', [garde, doublon]);
    await requete(`update distributeur_vin g set winems_vins_lies = array(select distinct n from unnest(g.winems_vins_lies || d.winems_vins_lies || $3::text[]) as n
                                                                            where n is distinct from g.winems_vin_id order by n)
                     from distributeur_vin d where g.id = $1 and d.id = $2`, [garde, doublon, autres.has(doublon) ? [autres.get(doublon)] : []]);
    await requete('delete from vin_carte where distributeur_vin_id = $1 and frigo', [doublon]);
    await requete('delete from distributeur_vin where id = $1', [doublon]);
  }
  const fondus = new Set(fusions.values());
  // Producteur de chaque vin : changé, le vin quitte son ancien producteur (et son vin de la base).
  for (const l of lignes) {
    if (fondus.has(l.id) || !f.has(`producteur_${l.id}`)) continue;
    const nom = txt(f, `producteur_${l.id}`)?.slice(0, 200) ?? null;
    await requete(`update distributeur_vin set producteur_texte = $2, producteur_id = null, producteur_manuel = false, cuvee_id = null, cuvee_manuel = false
                    where id = $1 and coalesce(producteur_texte, '') <> coalesce($2, '')`, [l.id, nom]);
  }
  // Chaque producteur pas encore relié : celui de la base qui porte ce nom, sinon ajouté à la base (à valider) ;
  // ses vins entrent alors dans les Vins de la base (à valider).
  const aRelier = await requete<{ nom: string }>(
    `select distinct producteur_texte as nom from distributeur_vin where distributeur_id = $1 and actif and producteur_texte is not null and producteur_id is null`, [id]);
  for (const { nom } of aRelier) {
    const [p] = await requete<{ id: string }>(`select id from producteur where lower(nom) = lower($1) and statut <> 'retire' order by statut = 'valide' desc limit 1`, [nom]);
    if (p) await relierProducteur(requete, id, nom, p.id); else await ajouterProducteurBase(requete, id, nom);
  }
  await ajouterCuveesManquantes(requete, id);
  revalidatePath('/admin/super/vins');
  for (const l of lignes) for (const r of restos) {
    if (fondus.has(l.id) || !f.has(`prix_${l.id}_${r.id}`)) continue;
    // Vin qui vient de recevoir un doublon : ses prix laissés vides prennent ceux du doublon.
    const d = fusions.get(l.id);
    const source = d && !txt(f, `prix_${l.id}_${r.id}`) && !txt(f, `vente_${l.id}_${r.id}`) ? d : l.id;
    const prix = nombre(f, `prix_${source}_${r.id}`), vente = nombre(f, `vente_${source}_${r.id}`);
    if (prix === undefined || vente === undefined) return { erreur: 'Prix illisible : écrivez par exemple 12,50.' };
    if (prix == null && vente == null) await requete('delete from distributeur_vin_prix_restaurant where distributeur_vin_id = $1 and restaurant_id = $2', [l.id, r.id]);
    else await requete(`insert into distributeur_vin_prix_restaurant (distributeur_vin_id, restaurant_id, prix, prix_vente) values ($1, $2, $3, $4)
                        on conflict (distributeur_vin_id, restaurant_id) do update set prix = excluded.prix, prix_vente = excluded.prix_vente`, [l.id, r.id, prix, vente]);
  }
  // Vins ajoutés depuis le frigo, validés : proposés (ils entrent dans la cave et sur la carte des restaurants).
  for (const l of lignes) if (f.get(`valider_${l.id}`) === 'on') await requete('update distributeur_vin set actif = true where id = $1', [l.id]);
  // Les bouteilles du frigo suivent tout de suite les liens changés.
  for (const r of restos) await vinsDuFrigoDansLaCave(r.id).catch((e) => console.error('[frigos]', (e as Error).message));
  rafraichir(id);
  return { ok: 'Vins du frigo enregistrés.' };
}
