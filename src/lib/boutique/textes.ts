import 'server-only';
// Textes du catalogue de la boutique des particuliers. Pour chaque vin sans texte (ou dont le millésime a changé) :
// 1. reprendre le texte long déjà écrit pour ce vin et ce millésime dans le frigo d'un restaurant ;
// 2. sinon, Pat l'écrit (même rédaction longue que pour les vins du frigo : lieu, style, millésime, table).
// Un texte corrigé à la main (presentation_boutique_auto = false) n'est jamais touché.
import { requete } from '@/lib/db';
import { clientClaude, modeleBoutique } from '@/lib/claude';
import { genererPresentations, type VinPresentation } from '@/lib/generation/presentations';
import { aEcrire } from '@/lib/frigos/reprise';

const essais = new Map<string, number>();
let enCours = false;

const A_FAIRE = `v.vente_particuliers and v.prix_public is not null and v.archive_le is null and v.presentation_boutique_auto
  and (v.presentation_boutique is null or v.presentation_boutique_pour is distinct from coalesce(nullif(v.millesime, 'NM'), ''))`;

/** Bilan d'un passage : textes repris, écrits, vins essayés, et ce qui manque pour écrire (clé absente…). */
export interface BilanTextes { repris: number; ecrits: number; essayes: number; restants: number; manque?: string }

/** `maintenant` : bouton du super-admin, sans attendre le délai de six heures entre deux essais d'un même vin. */
export async function ecrireTextesBoutique({ maintenant = false } = {}): Promise<BilanTextes> {
  if (enCours) return { repris: 0, ecrits: 0, essayes: 0, restants: 0, manque: 'une écriture est déjà en cours, réessayez dans une minute' };
  enCours = true;
  try {
    // 1. Textes déjà écrits pour le frigo d'un restaurant : même vin de LVQNEP, même millésime.
    const repris = await requete(
      `update distributeur_vin v set presentation_boutique = x.texte, presentation_boutique_pour = x.pour, maj_le = now()
         from distributeur d,
              (select distinct on (c.distributeur_vin_id, c.presentation_frigo_pour) c.distributeur_vin_id, c.presentation_frigo_pour as pour,
                      coalesce(c.presentation_carte_perso, c.presentation_carte) as texte
                 from vin_carte c
                where c.distributeur_vin_id is not null and c.presentation_frigo_pour is not null and coalesce(c.presentation_carte_perso, c.presentation_carte) is not null
                order by c.distributeur_vin_id, c.presentation_frigo_pour, c.presentation_carte_perso is null) x
        where d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%' and x.distributeur_vin_id = v.id
          and x.pour = coalesce(nullif(v.millesime, 'NM'), '') and ${A_FAIRE}
          -- Texte du restaurant déjà porté par un autre millésime du même vin (texte commun à la cuvée) : pas repris, Pat écrit
          -- un texte propre à ce millésime.
          and not exists (select 1 from distributeur_vin y where y.distributeur_id = v.distributeur_id and y.id <> v.id
                           and coalesce(y.cuvee_id, y.libelle) = coalesce(v.cuvee_id, v.libelle) and y.presentation_boutique = x.texte)
        returning v.id`);
    if (!process.env.ANTHROPIC_API_KEY) return { repris: repris.length, ecrits: 0, essayes: 0, restants: -1, manque: 'la clé ANTHROPIC_API_KEY n’est pas lue par le serveur' };
    // 2. Les autres : Pat les écrit, quatre au plus par passage ; un vin resté sans texte n'est repris qu'après six heures.
    const sans = await requete<VinPresentation>(
      `select v.id, coalesce(case when c.statut::text <> 'retire' then c.nom end, v.libelle) as nom, coalesce(p.nom, v.producteur_texte) as producteur, nullif(v.millesime, 'NM') as millesime,
              coalesce(v.couleur, c.couleur::text, 'rouge') as couleur, coalesce(t.sous_region, t.region) as region, c.cepages, t.nom as descriptif,
              nullif(concat_ws(' ', c.description, p.avis_pat), '') as commentaires
         from distributeur_vin v join distributeur d on d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%'
         left join producteur p on p.id = v.producteur_id left join cuvee c on c.id = v.cuvee_id left join terroir t on t.id = c.appellation_id
        where ${A_FAIRE} order by v.cave_ordre nulls last, 2`);
    const cle = (v: VinPresentation) => `${v.id}|${v.millesime ?? ''}`;
    const choisis = aEcrire(sans.map(cle), Date.now(), (id) => (maintenant ? undefined : essais.get(id)));
    if (!choisis.length) return { repris: repris.length, ecrits: 0, essayes: 0, restants: sans.length };
    for (const id of choisis) essais.set(id, Date.now());
    const vins = sans.filter((v) => choisis.includes(cle(v)));
    // Les textes déjà au catalogue sont montrés à Pat : il ne se répète pas.
    const existants = await requete<{ couleur: string; texte: string }>(
      `select coalesce(v.couleur, 'rouge') as couleur, v.presentation_boutique as texte from distributeur_vin v join distributeur d on d.id = v.distributeur_id
        where lower(d.nom) like '%lvqnep%' and v.vente_particuliers and v.presentation_boutique is not null and not (v.id = any($1))`, [vins.map((v) => v.id)]);
    const textes = await genererPresentations(vins, 'LVQNEP (cave en ligne, vente aux particuliers)',
      clientClaude({ maxRetries: 2, suivi: { poste: 'présentations' } }), modeleBoutique(), { existants, frigo: true });
    for (const v of vins) {
      if (!textes[v.id]) continue;
      await requete(`update distributeur_vin set presentation_boutique = $2, presentation_boutique_pour = $3, maj_le = now() where id = $1 and presentation_boutique_auto`,
        [v.id, textes[v.id], v.millesime ?? '']);
    }
    console.log(`[boutique] textes : ${repris.length} repris, ${Object.keys(textes).length}/${vins.length} écrits`);
    return { repris: repris.length, ecrits: Object.keys(textes).length, essayes: vins.length, restants: sans.length - Object.keys(textes).length };
  } finally { enCours = false; }
}

/**
 * À appeler sans attendre : les textes arrivent en arrière-plan, la page ne les attend pas. Les passages s'enchaînent
 * (quatre vins chacun) jusqu'à ce que tous les vins aient leur texte, ou qu'un passage n'en écrive plus aucun.
 */
export function lancerTextesBoutique({ maintenant = false } = {}) {
  void (async () => {
    for (let n = 0; n < 50; n++) {
      const b = await ecrireTextesBoutique({ maintenant });
      if (b.manque || b.restants <= 0 || !(b.ecrits + b.repris)) break;
    }
  })().catch((e) => console.error('[boutique] textes', (e as Error).message));
}

/** Tous les textes automatiques sont effacés, pour être réécrits (les textes corrigés à la main restent). */
export async function effacerTextesAutomatiques(): Promise<number> {
  const r = await requete(`update distributeur_vin set presentation_boutique = null, presentation_boutique_pour = null
                            where presentation_boutique_auto and presentation_boutique is not null returning id`);
  essais.clear();
  return r.length;
}
