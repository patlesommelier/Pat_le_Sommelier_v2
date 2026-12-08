/**
 * Commentaire (présentation) des vins du frigo : un vin qui arrive dans le frigo entre sur la carte sans passer par la préparation
 * de la carte, où Pat écrit d'habitude ses textes. Ici, Pat écrit celui de chaque vin du frigo affiché : un texte plus long que pour les autres vins, avec un mot sur le millésime
 * (refait si le millésime change). Un texte écrit par le restaurant n'est jamais touché.
 */
import { requete } from '@/lib/db';
import { clientClaude, modeleAccords } from '@/lib/claude';
import { aEcrire } from './reprise';
import { genererPresentations, SQL_VINS_A_PRESENTER, type VinPresentation } from '@/lib/generation/presentations';

const essais = new Map<string, number>();
const enCours = new Set<string>();

export async function presenterVinsDuFrigo(resto: string): Promise<number> {
  if (!process.env.ANTHROPIC_API_KEY || enCours.has(resto)) return 0;
  enCours.add(resto);
  try {
    // Texte long pas encore écrit pour ce vin, ou écrit pour un autre millésime. Le texte du restaurant n'est jamais remplacé.
    const aFaire = await requete<VinPresentation>(
      `${SQL_VINS_A_PRESENTER} and v.frigo and v.presentation_frigo_pour is distinct from coalesce(nullif(v.millesime, 'NM'), '') order by v.ordre`, [resto]);
    const cle = (v: VinPresentation) => `${v.id}|${v.millesime ?? ''}`;
    const choisis = aEcrire(aFaire.map(cle), Date.now(), (id) => essais.get(id));
    if (!choisis.length) return 0;
    for (const id of choisis) essais.set(id, Date.now());
    const vins = aFaire.filter((v) => choisis.includes(cle(v)));
    const [r] = await requete<{ nom: string }>('select nom from restaurant where id = $1', [resto]);
    // Les textes déjà sur la carte sont montrés à Pat : il ne les répète pas (sauf ceux qu'il réécrit ici).
    const existants = await requete<{ couleur: string; texte: string }>(
      `select couleur::text as couleur, coalesce(presentation_carte_perso, presentation_carte) as texte from vin_carte
        where restaurant_id = $1 and disponible and coalesce(presentation_carte_perso, presentation_carte) is not null and not (id = any($2))`, [resto, vins.map((v) => v.id)]);
    const textes = await genererPresentations(vins, r?.nom ?? resto, clientClaude({ maxRetries: 2, suivi: { poste: 'présentations', restaurant: resto } }), modeleAccords(), { existants, frigo: true });
    for (const v of vins) {
      if (!textes[v.id]) continue;
      await requete(`update vin_carte set presentation_carte = $3, presentation_frigo_pour = $4 where restaurant_id = $1 and id = $2 and presentation_carte_perso is null`,
        [resto, v.id, textes[v.id], v.millesime ?? '']);
    }
    console.log(`[frigos] présentations ${resto} : ${Object.keys(textes).length}/${vins.length}`);
    return Object.keys(textes).length;
  } finally { enCours.delete(resto); }
}
