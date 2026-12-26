import 'server-only';
// Transmission à l'équipe : la formation (une dizaine de diapositives) et l'examen (un questionnaire) d'un restaurant, créés
// depuis sa carte des vins, son menu et les vins que Pat propose en premier avec chaque plat (mêmes règles que l'app).
// Ni note d'accord, ni score, ni classement : seulement ce que l'équipe dit aux clients.
import { requete } from '@/lib/db';
import { getCarte, getPropositions } from '@/lib/donnees';
import { titreCarte } from '@/lib/admin/intitule';
import type { Couleur, Vin } from '@/lib/types';

export interface PointDiapo { titre: string; detail?: string; note?: string }
export interface AccordDiapo { plat: string; vin: string; autres?: string; pourquoi?: string }
export interface Diapo {
  surtitre?: string; titre: string; texte?: string;
  chiffres?: { n: string; libelle: string }[]; points?: PointDiapo[]; accords?: AccordDiapo[]; conseils?: string[];
}
export interface Formation { cree_le: string; diapos: Diapo[] }
export interface Question { id: string; texte: string; choix: string[]; bonne: number; explication?: string }
export interface Examen { cree_le: string; questions: Question[] }

const COULEURS: Record<Couleur, string> = { bulles: 'Bulles', blanc: 'Blanc', rose: 'Rosé', rouge: 'Rouge', orange: 'Orange', doux: 'Doux', sans_alcool: 'Sans alcool' };
const CATEGORIES: [string[], string][] = [[['suggestion', 'entree'], 'Accords : les entrées'], [['plat'], 'Accords : les plats'], [['dessert', 'fromage'], 'Accords : desserts et fromages']];
const PAR_DIAPO_VINS = 8;
const PAR_DIAPO_ACCORDS = 5;

const euros = (n: number) => new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const court = (t: string | null | undefined, max = 200) => {
  const s = (t ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const coupe = s.slice(0, max);
  const fin = Math.max(coupe.lastIndexOf('. '), coupe.lastIndexOf(' ; '));
  return fin > max * 0.5 ? coupe.slice(0, fin + 1) : `${coupe.slice(0, coupe.lastIndexOf(' '))}…`;
};
const melanger = <T,>(t: T[]) => { const c = [...t]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
const paquets = <T,>(t: T[], n: number) => Array.from({ length: Math.ceil(t.length / n) }, (_, i) => t.slice(i * n, i * n + n));

interface VinEquipe { id: string; couleur: Couleur; titre: string; producteur: string; detail: string; cepages: string; prix: number | null;
  prix_verre: number | null; coup_de_coeur: boolean; resume: string; ordre: number }
interface PlatEquipe { id: string; nom: string; categorie: string; vins: { id: string; titre: string; pourquoi: string }[] }

/** Carte (une ligne par vin, toutes contenances réunies), menu et les trois vins que Pat propose en premier avec chaque plat. */
async function lireDonnees(resto: string) {
  const [carte, plats, textes] = await Promise.all([getCarte(resto),
    requete<{ id: string; nom: string; nom_court: string | null; categorie: string }>(
      'select id, nom, nom_court, categorie::text as categorie from plat where restaurant_id = $1 and actif order by ordre', [resto]),
    // Commentaire d'accord tel qu'écrit (celui du restaurant, sinon celui de Pat), sans la petite phrase que l'app ajoute pour les clients.
    requete<{ plat_id: string; vin_id: string; texte: string | null }>(
      'select plat_id, vin_id, coalesce(commentaire_sommelier, explication) as texte from accord where restaurant_id = $1', [resto])]);
  const texteAccord = new Map(textes.map((t) => [`${t.plat_id}|${t.vin_id}`, t.texte]));
  const vins = new Map<string, VinEquipe>();
  const parLigne = new Map<string, VinEquipe>();
  for (const v of carte as Vin[]) {
    const t = titreCarte({ ...v, producteur: v.producteur_nom ?? v.producteur_texte }, { cepages: false });
    const cle = `${v.couleur}|${t.titre}|${t.sousTitre}`;
    const deja = vins.get(cle);
    if (deja) {
      if (v.format === 'bouteille' || deja.prix == null) deja.prix = v.prix ?? deja.prix;
      deja.prix_verre ??= v.prix_verre;
      parLigne.set(v.id, deja);
      continue;
    }
    const e: VinEquipe = { id: v.id, couleur: v.couleur, titre: t.titre, producteur: t.sousTitre.split(' · ')[0] ?? '', detail: t.sousTitre,
      cepages: (v.cepages ?? '').replace(/\s*\(.*?\)/g, '').trim(), prix: v.prix, prix_verre: v.prix_verre, coup_de_coeur: v.coup_de_coeur,
      resume: court(v.resume_court ?? v.presentation, 160), ordre: v.ordre };
    vins.set(cle, e);
    parLigne.set(v.id, e);
  }
  const avecVins: PlatEquipe[] = await Promise.all(plats.map(async (p) => {
    const props = (await getPropositions(resto, p.id)).propositions.slice(0, 3);
    return { id: p.id, nom: p.nom_court ?? p.nom, categorie: p.categorie,
      vins: props.map(({ vin, accord }) => ({ id: parLigne.get(vin.id)?.id ?? vin.id, titre: parLigne.get(vin.id)?.titre ?? vin.libelle,
        pourquoi: court(texteAccord.get(`${p.id}|${vin.id}`) ?? accord.commentaire_sommelier ?? accord.explication, 220) })) };
  }));
  return { vins: [...vins.values()], plats: avecVins.filter((p) => p.vins.length) };
}

/** Nom d'un vin tel que l'équipe le dit : son titre et, s'il y en a un, son producteur. */
const nomVin = (v: VinEquipe) => (v.producteur && !v.titre.includes(v.producteur) ? `${v.titre} — ${v.producteur}` : v.titre);

/** La formation : une dizaine de diapositives sur la carte, les vins au verre et les accords principaux. */
export async function creerFormation(resto: string): Promise<Formation> {
  const [[r], { vins, plats }] = await Promise.all([requete<{ nom: string }>('select nom from restaurant where id = $1', [resto]), lireDonnees(resto)]);
  if (!vins.length || !plats.length) throw new Error('Il faut une carte des vins, un menu et des accords pour créer la formation.');
  const diapos: Diapo[] = [];
  const date = new Date().toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels', month: 'long', year: 'numeric' });
  diapos.push({ surtitre: r?.nom, titre: 'Notre carte des vins et nos accords',
    texte: `Formation de l’équipe de salle · ${date}. Dix minutes pour connaître la carte, les vins au verre et le vin à proposer avec chaque plat.` });

  // Combien de fois chaque vin est proposé parmi les trois premiers : les vins à connaître en priorité.
  const frequence = new Map<string, number>();
  for (const p of plats) for (const v of p.vins) frequence.set(v.id, (frequence.get(v.id) ?? 0) + 1);
  const prioritaires = (t: VinEquipe[]) => [...t].sort((a, b) => (frequence.get(b.id) ?? 0) - (frequence.get(a.id) ?? 0) || a.ordre - b.ordre);

  const prix = vins.map((v) => v.prix).filter((x): x is number => x != null);
  const auVerre = vins.filter((v) => v.prix_verre != null);
  const parCouleur = (Object.keys(COULEURS) as Couleur[]).map((c) => [c, vins.filter((v) => v.couleur === c).length] as const).filter(([, n]) => n);
  diapos.push({ titre: 'La carte en un coup d’œil',
    chiffres: [{ n: String(vins.length), libelle: vins.length > 1 ? 'vins à la carte' : 'vin à la carte' },
      ...(auVerre.length ? [{ n: String(auVerre.length), libelle: 'au verre' }] : []),
      ...parCouleur.map(([c, n]) => ({ n: String(n), libelle: COULEURS[c].toLowerCase() })),
      { n: String(plats.length), libelle: plats.length > 1 ? 'plats avec leurs accords' : 'plat avec ses accords' }],
    texte: prix.length ? `Bouteilles de ${euros(Math.min(...prix))} à ${euros(Math.max(...prix))}.` : undefined });

  if (auVerre.length) diapos.push({ titre: 'Les vins au verre', texte: 'Les premiers à proposer à un client qui hésite ou qui veut changer de vin entre deux plats.',
    points: prioritaires(auVerre).slice(0, PAR_DIAPO_VINS).map((v) => ({ titre: nomVin(v), detail: [COULEURS[v.couleur], v.cepages].filter(Boolean).join(' · '), note: euros(v.prix_verre!) })) });

  const coups = vins.filter((v) => v.coup_de_coeur);
  if (coups.length) diapos.push({ titre: 'Nos coups de cœur', texte: 'Les vins que la maison aime faire découvrir.',
    points: prioritaires(coups).slice(0, 6).map((v) => ({ titre: nomVin(v), detail: v.resume || v.detail, note: v.prix != null ? euros(v.prix) : undefined })) });

  const familles: [Couleur[], string][] = [[['bulles', 'blanc'], 'Les bulles et les blancs'], [['rose', 'orange'], 'Les rosés et les orange'], [['rouge'], 'Les rouges'], [['doux', 'sans_alcool'], 'Les vins doux et sans alcool']];
  for (const [couleurs, titre] of familles) {
    const liste = prioritaires(vins.filter((v) => couleurs.includes(v.couleur)));
    if (!liste.length) continue;
    const montres = liste.slice(0, PAR_DIAPO_VINS);
    diapos.push({ titre, texte: liste.length > montres.length ? `Les ${montres.length} plus souvent proposés avec les plats, sur ${liste.length}.` : undefined,
      points: montres.map((v) => ({ titre: nomVin(v), detail: [v.cepages, v.resume].filter(Boolean).join(' — ') || v.detail, note: v.prix != null ? euros(v.prix) : undefined })) });
  }

  for (const [categories, titre] of CATEGORIES) {
    const liste = plats.filter((p) => categories.includes(p.categorie));
    paquets(liste, PAR_DIAPO_ACCORDS).forEach((lot, i, tous) => diapos.push({ titre: tous.length > 1 ? `${titre} (${i + 1}/${tous.length})` : titre,
      accords: lot.map((p) => ({ plat: p.nom, vin: p.vins[0].titre, autres: p.vins.slice(1).map((v) => v.titre).join(' · ') || undefined, pourquoi: p.vins[0].pourquoi || undefined })) }));
  }

  // Vins proposés avec le plus de plats : ceux qui vont avec presque tout (utile pour une table aux plats différents).
  const passePartout = prioritaires(vins).filter((v) => (frequence.get(v.id) ?? 0) >= 2).slice(0, 5);
  if (passePartout.length) diapos.push({ titre: 'Les vins qui vont avec presque tout', texte: 'Pratiques pour une table qui a commandé des plats différents.',
    points: passePartout.map((v) => {
      const avec = plats.filter((p) => p.vins.some((x) => x.id === v.id)).map((p) => p.nom);
      return { titre: nomVin(v), detail: `Proposé avec ${avec.length} plats : ${avec.slice(0, 4).join(', ')}${avec.length > 4 ? '…' : ''}` };
    }) });

  diapos.push({ titre: 'Conseiller un client', conseils: [
    'Demandez d’abord ce que le client aime : la couleur, un vin léger ou plus corsé, son budget.',
    'Proposez deux vins : celui de la formation pour son plat, et une autre idée à un autre prix.',
    'Expliquez l’accord en une phrase : c’est ce qui donne confiance.',
    'Un client hésite encore ? Montrez-lui l’app de Pat le sommelier avec le QR code de la table.',
  ], texte: 'Prochaine étape : l’examen, une douzaine de questions sur la carte et les accords.' });
  return { cree_le: new Date().toISOString(), diapos };
}

/** L'examen : une douzaine de questions à choix, sur les accords surtout, puis le verre, les cépages et les prix. */
export async function creerExamen(resto: string): Promise<Examen> {
  const { vins, plats } = await lireDonnees(resto);
  if (vins.length < 4 || !plats.length) throw new Error('Il faut au moins 4 vins à la carte, un menu et des accords pour créer l’examen.');
  const parId = new Map(vins.map((v) => [v.id, v]));
  const questions: Omit<Question, 'id'>[] = [];
  const avecChoix = (texte: string, bonne: string, autres: string[], explication?: string) => {
    const faux = melanger([...new Set(autres.filter((x) => x && x !== bonne))]).slice(0, 3);
    if (faux.length < 2) return;
    const choix = melanger([bonne, ...faux]);
    questions.push({ texte, choix, bonne: choix.indexOf(bonne), explication });
  };

  // 1. Le vin à proposer en premier avec un plat (le cœur de la formation).
  const platsMelanges = melanger(plats);
  for (const p of platsMelanges.slice(0, 6)) {
    const premier = parId.get(p.vins[0].id);
    if (!premier) continue;
    const exclus = new Set(p.vins.map((v) => v.id));
    avecChoix(`Avec « ${p.nom} », quel vin proposez-vous en premier ?`, nomVin(premier),
      vins.filter((v) => !exclus.has(v.id)).map(nomVin), p.vins[0].pourquoi || undefined);
  }
  // 2. Dans l'autre sens : avec quel plat ce vin est-il proposé en premier ?
  for (const p of platsMelanges.slice(6, 8)) {
    const premier = parId.get(p.vins[0].id);
    if (!premier) continue;
    avecChoix(`Avec quel plat proposez-vous en premier « ${nomVin(premier)} » ?`, p.nom,
      plats.filter((x) => !x.vins.some((v) => v.id === premier.id)).map((x) => x.nom), p.vins[0].pourquoi || undefined);
  }
  // 3. Le verre.
  const auVerre = vins.filter((v) => v.prix_verre != null);
  if (auVerre.length) {
    const v = melanger(auVerre)[0];
    avecChoix('Lequel de ces vins est servi au verre ?', nomVin(v), vins.filter((x) => x.prix_verre == null).map(nomVin));
    if (auVerre.length >= 2 || v.prix_verre! > 3) {
      const bon = euros(v.prix_verre!);
      const autres = [...auVerre.map((x) => euros(x.prix_verre!)), ...[-3, -2, -1, 1, 2, 3].map((d) => v.prix_verre! + d).filter((x) => x > 2).map(euros)];
      avecChoix(`Quel est le prix au verre de « ${nomVin(v)} » ?`, bon, autres);
    }
  }
  // 4. Les cépages (absents du nom du vin dans la question).
  // Un cépage dont un mot est déjà dans le nom du vin (« Moscato d'Asti », moscato bianco) donnerait la réponse : écarté.
  const dansLeNom = (v: VinEquipe) => v.cepages.toLowerCase().split(/[^a-zà-ÿ]+/).some((m) => m.length > 3 && v.titre.toLowerCase().includes(m));
  const avecCepages = melanger(vins.filter((v) => v.cepages && !dansLeNom(v)));
  for (const v of avecCepages.slice(0, 2)) {
    avecChoix(`Quel cépage (ou assemblage) trouve-t-on dans « ${nomVin(v)} » ?`, v.cepages, vins.filter((x) => x.cepages && x.couleur === v.couleur).map((x) => x.cepages)
      .concat(vins.map((x) => x.cepages)));
  }
  // 5. Encore des accords si la douzaine n'est pas atteinte.
  for (const p of platsMelanges.slice(8)) {
    if (questions.length >= 12) break;
    const premier = parId.get(p.vins[0].id);
    if (!premier) continue;
    const exclus = new Set(p.vins.map((v) => v.id));
    avecChoix(`Avec « ${p.nom} », quel vin proposez-vous en premier ?`, nomVin(premier), vins.filter((v) => !exclus.has(v.id)).map(nomVin), p.vins[0].pourquoi || undefined);
  }
  if (questions.length < 3) throw new Error('Pas assez de vins et d’accords différents pour un examen : ajoutez des vins ou des plats.');
  return { cree_le: new Date().toISOString(), questions: questions.slice(0, 12).map((q, i) => ({ id: `q${i + 1}`, ...q })) };
}

/** Questions envoyées au navigateur du membre de l'équipe : sans la bonne réponse ni l'explication. */
export const questionsSansReponses = (e: Examen) => e.questions.map(({ id, texte, choix }) => ({ id, texte, choix }));

/** Note de l'examen : une bonne réponse par question ; les corrections montrées ensuite. */
export function corriger(e: Examen, reponses: Record<string, number>) {
  const corrections = e.questions.map((q) => ({ id: q.id, texte: q.texte, choix: q.choix, bonne: q.bonne, donnee: (reponses[q.id] ?? null) as number | null, explication: q.explication ?? null }));
  return { score: corrections.filter((c) => c.donnee === c.bonne).length, total: e.questions.length, corrections };
}
export type Correction = ReturnType<typeof corriger>['corrections'][number];
