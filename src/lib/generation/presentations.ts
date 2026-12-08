/**
 * Présentation de chaque vin pour la carte des vins imprimée : 3 phrases, 3 à 4 lignes en A4.
 * Génération par Claude couleur par couleur (le modèle voit les autres vins de la couleur et varie),
 * contrôle automatique, puis régénération des textes refusés. Côté serveur uniquement.
 * Pas d'import « server-only » : utilisé aussi par le script `npm run presentations`.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { MOTS_INTERDITS as INTERDITS_ACCORDS } from './controle';

export const LONGUEUR_MIN = 230; // caractères : 3 lignes en A4
export const LONGUEUR_MAX = 380; // caractères : 4 lignes en A4
/** Vins du frigo (vins d'exception) : un texte plus long, avec un mot sur le millésime. */
export const LONGUEUR_MIN_FRIGO = 520;
export const LONGUEUR_MAX_FRIGO = 900;

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, ' ');

/** Mots interdits des commentaires d'accord (avec leurs variantes), plus ce qui trahirait la cuisine interne. */
export const MOTS_INTERDITS: [string, RegExp][] = [...INTERDITS_ACCORDS, ['ranking', /\branking\w*/], ['score', /\bscores?\b/], ['note', /\bnote \d|\d\s*\/\s*5\b/],
  // Contenant : les contenances et leurs prix sont affichés à part.
  ['bouteille, demi-bouteille, magnum, au verre, centilitres', /\b(demi.bouteilles?|bouteilles?|magnums?|au verre|\d+(,\d+)? ?cl)\b/]];

export interface VinPresentation {
  id: string; nom: string; producteur: string | null; millesime: string | null; couleur: string; region: string | null;
  cepages: string | null; descriptif: string | null; commentaires: string | null;
  plats?: string[] | null; // plats du menu du restaurant avec lesquels ce vin s'accorde le mieux (noms seulement)
}

// Champs transmis au modèle : jamais de ranking, de note ni de score.
const ficheVin = (v: VinPresentation) => ({
  id: v.id, nom: v.nom, producteur: v.producteur, millesime: v.millesime, couleur: v.couleur, region: v.region, cepages: v.cepages,
  descriptif: v.descriptif?.replace(/\s+/g, ' ').slice(0, 1200) ?? null,
  commentaires: v.commentaires?.replace(/\s+/g, ' ').slice(0, 800) ?? null,
  plats_du_restaurant: v.plats?.length ? v.plats : null,
  // Rien dans la base de Pat sur ce vin : à chercher sur le web (site du producteur d'abord).
  ...(aChercher(v) ? { a_chercher_sur_le_web: true } : {}),
});

/** Vin sans descriptif ni commentaire dans la base de Pat : sa présentation s'appuie sur une recherche web. */
export const aChercher = (v: VinPresentation) => !v.descriptif?.trim() && !v.commentaires?.trim();

export function construirePrompt(vins: VinPresentation[], nomRestaurant: string, dejaEcrits: string[] = [], frigo = false) {
  const plan = frigo
    ? `Ce sont les vins d'exception du restaurant : chacun mérite un texte plus développé.
Pour chaque vin, 5 à 7 phrases en français, de 90 à 140 mots, entre ${LONGUEUR_MIN_FRIGO} et ${LONGUEUR_MAX_FRIGO} caractères :
1. le lieu et le vigneron (terroir, sol, altitude, histoire du domaine) ;
2. le style du vin, expliqué par sa cause (pourquoi il est frais, souple, tendu), avec ses arômes ;
3. le millésime indiqué dans « millesime » : le caractère de cette année dans la région (météo, maturité, style des vins) et où en
   est le vin aujourd'hui (à boire, à carafer, encore sur la réserve). Cherche ce millésime avec web_search (consortium ou
   interprofession de l'appellation, producteur, critiques reconnus) et n'écris que ce que tu y lis. Si « millesime » est vide, ou
   si tu ne trouves rien de fiable sur cette année, ne dis rien du millésime plutôt que d'inventer ;
4. ce avec quoi il brille à table :`
    : `Pour chaque vin, 3 phrases en français, de 40 à 60 mots, entre ${LONGUEUR_MIN} et ${LONGUEUR_MAX} caractères :
1. le lieu ou le vigneron (terroir, sol, altitude, histoire du domaine) ;
2. le style du vin, expliqué par sa cause (pourquoi il est frais, souple, tendu), avec ses arômes ;
3. ce avec quoi il brille à table :`;
  return `Tu es Pat le sommelier. Rédige la présentation de chaque vin pour la carte des vins ${frigo ? '' : 'imprimée '}du restaurant ${nomRestaurant}.

${plan} cite un ou deux plats du restaurant pris dans « plats_du_restaurant » (sous un nom simple,
   « le bar rôti », « les ris de veau ») ; si ce champ est vide, une association précise et propre à ce vin.
Règles :
- la phrase de table ne se répète jamais d'un vin à l'autre : jamais la même liste générique (« poissons, crustacés et fromages
  de chèvre », « poissons, fruits de mer et fromages de chèvre »…), jamais les mêmes plats pour deux vins quand d'autres sont possibles ;
- varie aussi la construction des phrases : pas toujours « signe ce… », « À table, il… », « Il s'invite… » ;
- appuie-toi uniquement sur les champs fournis (descriptif, commentaires, cépages)${frigo ? ' et sur ce que tu lis en cherchant le millésime' : ''} ; n'invente aucun fait,
  aucune date, aucun classement officiel absent des données ; si un champ manque, reste général ;
- pour un vin marqué « a_chercher_sur_le_web » (rien dans la base de Pat), cherche d'abord sa fiche avec web_search,
  de préférence sur le site du producteur, puis chez un caviste ou un importateur ; appuie-toi sur ce que tu y lis
  (terroir, vinification, cépages), sans rien inventer ; si tu ne trouves rien de fiable, reste général ;
- reformule le descriptif dans la voix de Pat, ne le recopie jamais mot pour mot ;
- toujours positif : dis ce que le vin a de beau, jamais ce qui lui manque ;
- aucune note, aucun classement de Pat, aucun score${frigo ? ' (pas de note de millésime non plus)' : ''}, aucune comparaison de prix ;
- ne parle jamais du contenant (bouteille, demi-bouteille, magnum, verre) : les contenances sont indiquées à part ;
- pas de clichés de dégustation (« bouche ample », « belle longueur », « nez complexe ») ;
- deux vins de la même couleur ne commencent pas par les mêmes mots.
Mots interdits, sous toutes leurs formes : ${MOTS_INTERDITS.map(([m]) => m).join(', ')}.
${dejaEcrits.length ? `\nPrésentations déjà écrites pour cette couleur (ne pas les répéter ni commencer de la même façon) :\n${dejaEcrits.map((m) => `- ${m}`).join('\n')}\n` : ''}
Réponds uniquement en JSON, sans texte autour : [{"id": "...", "texte": "..."}]

Vins :
${JSON.stringify(vins.map(ficheVin), null, 1)}`;
}

/** Problèmes d'une présentation (vide si elle est valide). */
export function verifierPresentation(texte: string | null | undefined, frigo = false): string[] {
  const t = (texte ?? '').trim();
  if (!t) return ['vide'];
  const problemes: string[] = [];
  if (t.length < (frigo ? LONGUEUR_MIN_FRIGO : LONGUEUR_MIN)) problemes.push(`trop courte (${t.length} caractères)`);
  if (t.length > (frigo ? LONGUEUR_MAX_FRIGO : LONGUEUR_MAX)) problemes.push(`trop longue (${t.length} caractères)`);
  const bas = sansAccents(t);
  for (const [m, re] of MOTS_INTERDITS) if (re.test(bas)) problemes.push(`mot interdit : ${m}`);
  return problemes;
}

const TOURNURES = new Set(['table', 'avec', 'brille', 'accompagne', 'accorde', 'invite', 'volontiers', 'valeur', 'bonheur', 'aussi', 'plats', 'plat', 'tous', 'toutes']);

/** Dernière phrase d'une présentation : celle des accords à table. */
const phraseTable = (t: string) => t.trim().replace(/[.!…]+$/, '').split(/[.!?…]\s+/).pop() ?? '';

/** Paires de présentations trop proches (même début, vocabulaire très semblable, ou même phrase de table). */
export function trouverDoublons(textes: { id: string; texte: string }[]) {
  const norm = (s: string) => sansAccents(s).replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  const proches = (a: string[], b: string[], seuil: number) => a.filter((w) => b.includes(w)).length / (new Set([...a, ...b]).size || 1) > seuil;
  const doublons: [string, string][] = [];
  for (let i = 0; i < textes.length; i++) {
    for (let j = i + 1; j < textes.length; j++) {
      const a = norm(textes[i].texte), b = norm(textes[j].texte);
      const memeDebut = a.slice(0, 4).join(' ') === b.slice(0, 4).join(' ');
      // Phrase de table : les mêmes associations (« poissons, crustacés et fromages de chèvre ») d'un vin à l'autre.
      // Mots de la phrase de table hors tournures (« à table, il met en valeur… ») : trois mêmes mets ou plus, c'est une redite.
      const mets = (t: string) => [...new Set(norm(phraseTable(t)).filter((w) => !TOURNURES.has(w)))];
      const ma = mets(textes[i].texte), mb = mets(textes[j].texte);
      const memes = ma.filter((w) => mb.includes(w)).length;
      const table = memes >= 3 && memes / (Math.min(ma.length, mb.length) || 1) >= 0.5;
      if (memeDebut || proches(a, b, 0.5) || table) doublons.push([textes[i].id, textes[j].id]);
    }
  }
  return doublons;
}

function lireJson(texte: string): { id: string; texte: string }[] {
  const debut = texte.indexOf('['), fin = texte.lastIndexOf(']');
  if (debut < 0 || fin < debut) throw new Error('réponse sans tableau JSON');
  return (JSON.parse(texte.slice(debut, fin + 1)) as unknown[]).flatMap((x) => {
    const o = x as Record<string, unknown>;
    return typeof o?.id === 'string' && typeof o?.texte === 'string' ? [{ id: o.id, texte: o.texte.trim() }] : [];
  });
}

/**
 * Génère les présentations couleur par couleur ; renvoie { idVin: présentation } pour les textes valides.
 * Les vins absents du résultat restent à relire (ou à écrire) par le restaurant.
 * Les vins déjà corrigés par le restaurant ne doivent pas être passés ici.
 * existants : présentations déjà sur la carte, montrées au modèle pour qu'il ne les répète pas.
 */
export async function genererPresentations(vins: VinPresentation[], nomRestaurant: string, client: Anthropic, modele: string,
  { essaisMax = 2, existants = [], frigo = false }: { essaisMax?: number; existants?: { couleur: string; texte: string }[]; /** Vins du frigo : texte long, avec le millésime. */ frigo?: boolean } = {}) {
  const resultat: Record<string, string> = {};
  for (const couleur of [...new Set(vins.map((v) => v.couleur))]) {
    const deCetteCouleur = vins.filter((v) => v.couleur === couleur);
    let aFaire = deCetteCouleur;
    for (let essai = 0; essai <= essaisMax && aFaire.length; essai++) {
      // Déjà écrits : ceux de ce passage et ceux déjà sur la carte (pour ne pas les répéter).
      const dejaEcrits = [...existants.filter((e) => e.couleur === couleur).map((e) => e.texte), ...deCetteCouleur.filter((v) => resultat[v.id]).map((v) => resultat[v.id])];
      // Des vins inconnus de la base de Pat : recherche web autorisée (outil côté serveur, tours en pause repris).
      // Vins du frigo : recherche toujours autorisée, pour le millésime.
      const recherches = frigo ? 3 * aFaire.length : 3 * aFaire.filter(aChercher).length;
      const outils = recherches ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: Math.min(recherches, 12) }] : undefined;
      const messages: Anthropic.MessageParam[] = [{ role: 'user', content: construirePrompt(aFaire, nomRestaurant, dejaEcrits, frigo) }];
      let texte = '';
      for (let tour = 0; tour < (frigo ? 6 : 4); tour++) {
        const m = await client.messages.stream({ model: modele, max_tokens: 32000, messages, ...(outils ? { tools: outils } : {}) } as unknown as Anthropic.MessageStreamParams).finalMessage();
        texte = m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
        if ((m.stop_reason as string) !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: m.content as unknown as Anthropic.ContentBlockParam[] });
      }
      const ids = new Set(aFaire.map((v) => v.id));
      for (const x of lireJson(texte)) {
        if (ids.has(x.id) && !verifierPresentation(x.texte, frigo).length) resultat[x.id] = x.texte;
      }
      // Quasi-doublons dans la couleur : le second de chaque paire est refait.
      const ecrits = deCetteCouleur.filter((v) => resultat[v.id]).map((v) => ({ id: v.id, texte: resultat[v.id] }));
      for (const [, id2] of trouverDoublons(ecrits)) delete resultat[id2];
      aFaire = deCetteCouleur.filter((v) => !resultat[v.id]);
    }
  }
  return resultat;
}

/** Vins à présenter (champs descriptifs seulement, jamais de ranking). Filtre SQL ajouté après les conditions de base. */
export const SQL_VINS_A_PRESENTER = `select v.id, v.libelle as nom, coalesce(p.nom, v.producteur_texte) as producteur, nullif(v.millesime, 'NM') as millesime,
          v.couleur::text as couleur, v.section as region, v.cepages, v.descriptif,
          nullif(concat_ws(' ', v.presentation, p.avis_pat, (select k.description from cuvee k where k.id = v.cuvee_id)), '') as commentaires,
          -- Plats du menu avec lesquels ce vin s'accorde le mieux : leurs noms seulement (jamais les notes).
          (select array_agg(x.nom) from (select coalesce(pl.nom_court, pl.nom) as nom from accord a join plat pl on pl.id = a.plat_id and pl.actif
             where a.vin_id = v.id and a.note >= 4 and a.statut <> 'refuse' order by a.note desc, a.rang nulls last limit 3) x) as plats
     from vin_carte v left join producteur p on p.id = v.producteur_id
    where v.restaurant_id = $1 and v.disponible and v.presentation_carte_perso is null`;
