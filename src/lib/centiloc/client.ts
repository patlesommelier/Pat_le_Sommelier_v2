// Accès direct à l'API de Centiloc (les plaques NFC des frigos) : état de chaque tag (présent ou sorti, dernier mouvement)
// et de chaque plaque (connectée ou non). Lecture seule. Sert d'abord au contrôle (comparer avec WineMS et Quid Vinum) ;
// construit à part pour pouvoir devenir un jour la source des présences à la place de WineMS.
// Réglages (mêmes noms que dans WineMS) : CENTILOC_URL, CENTILOC_PORT, CENTILOC_AUTH_URL, CENTILOC_USERNAME, CENTILOC_PASSWORD.
// Sans « server-only » : testé seul. Ne décrit que les messages lus ici (services Item et Board, appel GetAll).
import { credentials, loadPackageDefinition, Metadata, type ChannelCredentials, type ServiceError } from '@grpc/grpc-js';
import { fromJSON } from '@grpc/proto-loader';

/** États d'un tag chez Centiloc. */
export type EtatTag = 'NEW' | 'IN' | 'OUT' | 'DELETED' | 'ERROR';
/** États d'une plaque chez Centiloc. */
export type EtatPlaque = 'CONNECTED' | 'DISCONNECTED' | 'ON_ERROR';
/** « lien » : l'adresse que le tag ouvre quand on en approche un téléphone (vide : aucune). */
export interface TagCentiloc { uid: string; etat: EtatTag; plaque: string | null; dernierMouvement: string | null; etiquettes: string[]; lien?: string | null }
export interface PlaqueCentiloc { sn: string; etat: EtatPlaque; derniereConnexion: string | null; derniereDeconnexion: string | null; dernierEvenement: string | null; derniereErreur: string | null }

const champ = (type: string, id: number, rule?: 'repeated') => ({ type, id, ...(rule ? { rule } : {}) });
const DESCRIPTION = {
  nested: {
    google: { nested: { protobuf: { nested: { Timestamp: { fields: { seconds: champ('int64', 1), nanos: champ('int32', 2) } } } } } },
    apigeogrpc: {
      nested: {
        ItemStatus: { values: { NEW: 0, IN: 1, OUT: 2, DELETED: 3, ERROR: 4 } },
        BoardStatus: { values: { CONNECTED: 0, DISCONNECTED: 1, ON_ERROR: 2 } },
        ItemData: { fields: { uid: champ('string', 1), status: champ('ItemStatus', 2), boardSn: champ('string', 4), lastMomentum: champ('google.protobuf.Timestamp', 5), url: champ('string', 14), labels: champ('string', 21, 'repeated') } },
        ItemAttr: { values: { MOMENTUM: 0, UID: 1, ITEMSTATUS: 2, BOARDSN: 3, LABEL_EXPRESSION: 4 } },
        ItemFilter: { fields: { type: champ('ItemAttr', 1), text: champ('string', 11) } },
        URLFilters: { fields: { selectedItems: champ('ItemFilter', 1, 'repeated'), url: champ('string', 2) } },
        Progress: { fields: { progressPercentage: champ('int32', 1) } },
        Pagination: { fields: { size: champ('uint32', 2), page: champ('uint32', 5) } },
        Filters: { fields: { page: champ('Pagination', 2) } },
        ItemsData: { fields: { items: champ('ItemData', 1, 'repeated'), count: champ('uint64', 2), nbPages: champ('uint32', 3) } },
        BoardData: { fields: { sn: champ('string', 1), status: champ('BoardStatus', 3), lastConnection: champ('google.protobuf.Timestamp', 4),
          lastDisconnection: champ('google.protobuf.Timestamp', 5), lastEvent: champ('google.protobuf.Timestamp', 6), lastErrorDate: champ('google.protobuf.Timestamp', 13) } },
        BoardsData: { fields: { boards: champ('BoardData', 1, 'repeated'), count: champ('uint64', 2), nbPages: champ('uint32', 3) } },
        Item: { methods: { GetAll: { requestType: 'Filters', responseType: 'ItemsData' }, SetURL: { requestType: 'URLFilters', responseType: 'Progress', responseStream: true } } },
        Board: { methods: { GetAll: { requestType: 'Filters', responseType: 'BoardsData' } } },
      },
    },
  },
};

export interface ReglagesCentiloc { adresse: string; authUrl: string; utilisateur: string; motDePasse: string }
/** Réglages lus dans l'environnement ; null tant qu'il en manque un. */
export function reglagesCentiloc(env: NodeJS.ProcessEnv = process.env): ReglagesCentiloc | null {
  const l = (k: string) => env[k]?.trim() ?? '';
  const hote = l('CENTILOC_URL').replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!hote || !l('CENTILOC_AUTH_URL') || !l('CENTILOC_USERNAME') || !l('CENTILOC_PASSWORD')) return null;
  return { adresse: /:\d+$/.test(hote) ? hote : `${hote}:${l('CENTILOC_PORT') || '443'}`, authUrl: l('CENTILOC_AUTH_URL'), utilisateur: l('CENTILOC_USERNAME'), motDePasse: l('CENTILOC_PASSWORD') };
}
export const centilocConfigure = () => reglagesCentiloc() !== null;

/** Jeton d'accès (gardé jusqu'à peu avant son expiration). */
let jeton: { valeur: string; fin: number; pour: string } | null = null;
async function lireJeton(r: ReglagesCentiloc, lire: typeof fetch): Promise<string> {
  if (jeton && jeton.pour === r.authUrl + r.utilisateur && jeton.fin > Date.now()) return jeton.valeur;
  const rep = await lire(r.authUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: 'pub', username: r.utilisateur, password: r.motDePasse, grant_type: 'password' }), signal: AbortSignal.timeout(15_000) });
  if (rep.status === 401 || rep.status === 400) throw new Error('Centiloc refuse l’identifiant ou le mot de passe (CENTILOC_USERNAME, CENTILOC_PASSWORD).');
  if (!rep.ok) throw new Error(`Centiloc (connexion) a répondu ${rep.status}.`);
  const d = await rep.json() as { access_token?: string; expires_in?: number };
  if (!d.access_token) throw new Error('Centiloc (connexion) : réponse sans jeton.');
  jeton = { valeur: d.access_token, fin: Date.now() + Math.max(30, (d.expires_in ?? 60) - 30) * 1000, pour: r.authUrl + r.utilisateur };
  return d.access_token;
}

type Horodatage = { seconds?: string | number; nanos?: number } | null | undefined;
const date = (h: Horodatage): string | null => { const s = Number(h?.seconds ?? 0); return s > 0 ? new Date(s * 1000).toISOString() : null; };

type Appel = (demande: unknown, meta: Metadata, options: { deadline: Date }, suite: (err: ServiceError | null, rep: Record<string, unknown>) => void) => void;
const PAGE = 200, PAGES_AU_PLUS = 200;

/** Toutes les pages d'un GetAll (service Item ou Board). */
async function toutLire<T>(r: ReglagesCentiloc, service: 'Item' | 'Board', cle: 'items' | 'boards', options: { lire?: typeof fetch; canal?: ChannelCredentials }): Promise<T[]> {
  const paquet = loadPackageDefinition(fromJSON(DESCRIPTION as unknown as Parameters<typeof fromJSON>[0], { keepCase: false, longs: String, enums: String, defaults: true })) as unknown as
    { apigeogrpc: Record<string, new (adresse: string, canal: ChannelCredentials) => { GetAll: Appel; close(): void }> };
  const client = new paquet.apigeogrpc[service](r.adresse, options.canal ?? credentials.createSsl());
  try {
    const meta = new Metadata();
    meta.set('authorization', `Bearer ${await lireJeton(r, options.lire ?? fetch)}`);
    const page = (n: number) => new Promise<Record<string, unknown>>((ok, ko) => client.GetAll({ page: { page: n, size: PAGE } }, meta, { deadline: new Date(Date.now() + 20_000) },
      (err, rep) => (err ? ko(new Error(`Centiloc (${service}) : ${err.details || err.message}`)) : ok(rep))));
    const premiere = await page(1);
    const tout = [...(premiere[cle] as T[] ?? [])];
    const pages = Math.min(Number(premiere.nbPages ?? 1), PAGES_AU_PLUS);
    for (let n = 2; n <= pages; n++) tout.push(...((await page(n))[cle] as T[] ?? []));
    return tout;
  } finally { client.close(); }
}

/** Tous les tags connus de Centiloc, avec leur état et leur dernière plaque. */
export async function lireTags(r: ReglagesCentiloc, options: { lire?: typeof fetch; canal?: ChannelCredentials } = {}): Promise<TagCentiloc[]> {
  const items = await toutLire<{ uid: string; status: EtatTag; boardSn?: string; lastMomentum?: Horodatage; labels?: string[]; url?: string }>(r, 'Item', 'items', options);
  return items.map((i) => ({ uid: i.uid, etat: i.status, plaque: i.boardSn || null, dernierMouvement: date(i.lastMomentum), etiquettes: i.labels ?? [], lien: i.url || null }));
}

/** Toutes les plaques (une par frigo), avec leur état de connexion. */
export async function lirePlaques(r: ReglagesCentiloc, options: { lire?: typeof fetch; canal?: ChannelCredentials } = {}): Promise<PlaqueCentiloc[]> {
  const plaques = await toutLire<{ sn: string; status: EtatPlaque; lastConnection?: Horodatage; lastDisconnection?: Horodatage; lastEvent?: Horodatage; lastErrorDate?: Horodatage }>(r, 'Board', 'boards', options);
  return plaques.map((b) => ({ sn: b.sn, etat: b.status, derniereConnexion: date(b.lastConnection), derniereDeconnexion: date(b.lastDisconnection),
    dernierEvenement: date(b.lastEvent), derniereErreur: date(b.lastErrorDate) }));
}

/**
 * Pose le lien qu'un tag ouvre quand on en approche un téléphone. C'est la seule écriture de Quid Vinum chez Centiloc :
 * elle ne touche qu'au tag nommé. Rejette si Centiloc refuse.
 */
export async function poserLienTag(r: ReglagesCentiloc, uid: string, lien: string, options: { lire?: typeof fetch; canal?: ChannelCredentials } = {}): Promise<void> {
  if (!uid.trim()) throw new Error('Tag sans identifiant.');
  const paquet = loadPackageDefinition(fromJSON(DESCRIPTION as unknown as Parameters<typeof fromJSON>[0], { keepCase: false, longs: String, enums: String, defaults: true })) as unknown as
    { apigeogrpc: { Item: new (adresse: string, canal: ChannelCredentials) => { SetURL(demande: unknown, meta: Metadata, o: { deadline: Date }): NodeJS.EventEmitter; close(): void } } };
  const client = new paquet.apigeogrpc.Item(r.adresse, options.canal ?? credentials.createSsl());
  try {
    const meta = new Metadata();
    meta.set('authorization', `Bearer ${await lireJeton(r, options.lire ?? fetch)}`);
    await new Promise<void>((ok, ko) => {
      const flux = client.SetURL({ selectedItems: [{ type: 'UID', text: uid }], url: lien }, meta, { deadline: new Date(Date.now() + 20_000) });
      flux.on('data', () => undefined);
      flux.on('error', (err: ServiceError) => ko(new Error(`Centiloc (lien du tag) : ${err.details || err.message}`)));
      flux.on('end', () => ok());
    });
  } finally { client.close(); }
}
