/**
 * Commentaire (présentation) des vins du frigo : un vin qui arrive dans le frigo entre sur la carte sans passer par la préparation
 * de la carte, où Pat écrit d'habitude ses textes. Ici, Pat écrit celui de chaque vin du frigo affiché qui n'en a pas encore.
 * Un texte existant, ou écrit par le restaurant, n'est jamais touché.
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
    const sansTexte = await requete<VinPresentation>(`${SQL_VINS_A_PRESENTER} and v.frigo and v.presentation_carte is null and v.presentation is null order by v.ordre`, [resto]);
    const choisis = aEcrire(sansTexte.map((v) => v.id), Date.now(), (id) => essais.get(id));
    if (!choisis.length) return 0;
    for (const id of choisis) essais.set(id, Date.now());
    const vins = sansTexte.filter((v) => choisis.includes(v.id));
    const [r] = await requete<{ nom: string }>('select nom from restaurant where id = $1', [resto]);
    // Les textes déjà sur la carte sont montrés à Pat : il ne les répète pas.
    const existants = await requete<{ couleur: string; texte: string }>(
      `select couleur::text as couleur, coalesce(presentation_carte_perso, presentation_carte) as texte from vin_carte
        where restaurant_id = $1 and disponible and coalesce(presentation_carte_perso, presentation_carte) is not null`, [resto]);
    const textes = await genererPresentations(vins, r?.nom ?? resto, clientClaude({ maxRetries: 2, suivi: { poste: 'présentations', restaurant: resto } }), modeleAccords(), { existants });
    for (const [id, texte] of Object.entries(textes)) {
      await requete('update vin_carte set presentation_carte = $3 where restaurant_id = $1 and id = $2 and presentation_carte is null', [resto, id, texte]);
    }
    console.log(`[frigos] présentations ${resto} : ${Object.keys(textes).length}/${vins.length}`);
    return Object.keys(textes).length;
  } finally { enCours.delete(resto); }
}
