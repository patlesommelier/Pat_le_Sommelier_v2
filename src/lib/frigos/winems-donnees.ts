// Lecture de l'accès réservé de WineMS (GET /quidvinum/frigos, clé dans l'en-tête x-api-key). Sans « server-only » : testé seul.

export interface BouteilleWineMS {
  id: string | number; emplacement: string | null; entreeLe: string | null; millesime: number | null;
  vin: { id: string | number; nom: string; producteur: string | null; appellation: string | null; couleur: string | null; cepages: string | null; pays: string | null;
    /** Photo de l'étiquette (adresse complète) ; absente avec une ancienne version de WineMS. */
    image?: string | null } | null;
  prixClient: number | null; prixFinal: number | null;
}
export interface FrigoWineMS {
  id: string | number; nom: string; emplacement: string | null; capacite: number | null; statut: number | null; statutDepuis: string | null;
  /** 0 en service, 1 au dépôt, 2 en maintenance ; absent avec une ancienne version de WineMS. */
  cycle?: number | null;
  temperature: number | null; temperatureLe: string | null; bouteilles: BouteilleWineMS[];
}
export interface ClientWineMS { id: string | number; nom: string; delaiFacturationMinutes: number | null; frigos: FrigoWineMS[] }

/** Clients WineMS, leurs frigos et les bouteilles présentes ; erreur explicite si WineMS refuse ou ne répond pas. */
export async function lireFrigosWineMS(url: string, cle: string, lire: typeof fetch = fetch): Promise<ClientWineMS[]> {
  const r = await lire(`${url.replace(/\/$/, '')}/quidvinum/frigos`, { headers: { 'x-api-key': cle, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (r.status === 401) throw new Error('WineMS refuse la clé WINEMS_API_KEY (différente de QUIDVINUM_API_KEY dans WineMS).');
  if (r.status === 503) throw new Error('WineMS : l’accès Quid Vinum n’est pas configuré (QUIDVINUM_API_KEY manque dans WineMS).');
  if (!r.ok) throw new Error(`WineMS a répondu ${r.status}.`);
  const d = await r.json() as { clients?: ClientWineMS[] };
  if (!Array.isArray(d?.clients)) throw new Error('Réponse de WineMS illisible.');
  return d.clients.map((c) => ({ ...c, frigos: (c.frigos ?? []).map((f) => ({ ...f, bouteilles: f.bouteilles ?? [] })) }));
}

/**
 * Nom comparable d'un vin (catalogue LVQNEP / WineMS) : sans accents, ponctuation, lettres doublées (« Mascallese » = « Mascalese »)
 * ni petits mots (« Rasteau Les Marnes Bleues » = « Rasteau Marnes bleues »).
 */
export const nomCommun = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').split(' ').filter((mot) => mot && !['le', 'la', 'les', 'l', 'du', 'de', 'des', 'd', 'di', 'del', 'della', 'il', 'el'].includes(mot)).join('')
  .replace(/(.)\1+/g, '$1');

/**
 * La ligne du catalogue d'un vin WineMS (numéro `w`, nom `nom`) : celle reliée à ce numéro, ou qui le garde parmi ses autres numéros
 * (WineMS porte parfois deux fiches du même vin) ; sinon une ligne proposée du même nom. `lien` dit quoi noter sur cette ligne :
 * « principal » si elle n'a pas encore de vin WineMS, « autre » si elle en a déjà un (ce numéro s'y ajoute, sans créer de doublon).
 */
export function ligneDuVinWineMS<L extends { libelle: string; winems_vin_id: string | null; winems_vins_lies: string[]; actif: boolean }>(
  catalogue: L[], w: string | null, nom: string): { ligne: L; lien: 'principal' | 'autre' | null } | undefined {
  const liee = w ? catalogue.find((c) => c.winems_vin_id === w) ?? catalogue.find((c) => c.winems_vins_lies.includes(w)) : undefined;
  if (liee) return { ligne: liee, lien: null };
  const memes = catalogue.filter((c) => c.actif && nomCommun(c.libelle) === nomCommun(nom));
  const ligne = memes.find((c) => !c.winems_vin_id) ?? memes[0];
  return ligne ? { ligne, lien: !w ? null : ligne.winems_vin_id ? 'autre' : 'principal' } : undefined;
}
