// Envoi des notifications aux iPhone, directement par le service d'Apple (APNs), avec la clé .p8 du compte Apple Developer.
// Réglages (Coolify) : APNS_KEY (contenu du fichier .p8), APNS_KEY_ID, APNS_TEAM_ID ; APNS_TOPIC = identifiant de l'app.
// Sans réglages : rien n'est envoyé.
import { connect } from 'node:http2';
import { createPrivateKey, sign } from 'node:crypto';

export interface ReglagesApns { cle: string; cleId: string; equipe: string; sujet: string }

export function reglagesApns(env: Record<string, string | undefined> = process.env): ReglagesApns | null {
  const cle = cleP8(env.APNS_KEY);
  if (!cle || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return null;
  return { cle, cleId: env.APNS_KEY_ID.trim(), equipe: env.APNS_TEAM_ID.trim(), sujet: env.APNS_TOPIC?.trim() || 'com.lvqnep.quidvinum' };
}

/** La clé .p8 telle que collée dans Coolify (guillemets, « \\n », retours à la ligne perdus ou espaces) remise en forme PEM. */
export function cleP8(brut: string | undefined): string | null {
  const corps = (brut ?? '').replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/["'\s]/g, '');
  if (!corps) return null;
  return `-----BEGIN PRIVATE KEY-----\n${corps.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;
}

const b64 = (x: Buffer | string) => Buffer.from(x).toString('base64url');

/** Jeton d'authentification APNs (JWT ES256), valable une heure : on le refait toutes les 40 minutes. */
let jeton: { valeur: string; le: number; cleId: string } | null = null;
export function jetonApns(r: ReglagesApns, maintenant = Date.now()): string {
  if (jeton && jeton.cleId === r.cleId && maintenant - jeton.le < 40 * 60 * 1000) return jeton.valeur;
  const entete = b64(JSON.stringify({ alg: 'ES256', kid: r.cleId }));
  const corps = b64(JSON.stringify({ iss: r.equipe, iat: Math.floor(maintenant / 1000) }));
  const signature = sign('sha256', Buffer.from(`${entete}.${corps}`), { key: createPrivateKey(r.cle), dsaEncoding: 'ieee-p1363' });
  jeton = { valeur: `${entete}.${corps}.${b64(signature)}`, le: maintenant, cleId: r.cleId };
  return jeton.valeur;
}

export interface Notification { titre: string; texte: string; groupe?: string }
export type ResultatEnvoi = 'ok' | 'mauvais-environnement' | 'inconnu' | 'erreur';

const HOTES = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' } as const;

/** Envoie une notification à un iPhone. « mauvais-environnement » : le jeton est de l'autre serveur Apple (app de test ou App Store). */
export function envoyerApns(r: ReglagesApns, token: string, env: keyof typeof HOTES, n: Notification): Promise<{ resultat: ResultatEnvoi; detail?: string }> {
  let auth: string;
  try { auth = jetonApns(r); } catch (e) { return Promise.resolve({ resultat: 'erreur', detail: `clé APNS_KEY illisible (${(e as Error).message})` }); }
  return new Promise((ok) => {
    const client = connect(HOTES[env]);
    const fin = (resultat: ResultatEnvoi, detail?: string) => { client.close(); ok({ resultat, detail }); };
    client.on('error', (e) => fin('erreur', e.message));
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${token}`,
      authorization: `bearer ${auth}`, 'apns-topic': r.sujet, 'apns-push-type': 'alert', 'apns-priority': '10',
      'content-type': 'application/json',
    });
    let statut = 0, reponse = '';
    req.setTimeout(15000, () => { req.close(); fin('erreur', 'délai dépassé'); });
    req.on('response', (h) => { statut = Number(h[':status']); });
    req.on('data', (d) => { reponse += d; });
    req.on('end', () => {
      if (statut === 200) return fin('ok');
      const raison = (() => { try { return (JSON.parse(reponse) as { reason?: string }).reason ?? ''; } catch { return reponse; } })();
      if (raison === 'BadDeviceToken' || raison === 'BadEnvironmentKeyInToken') return fin('mauvais-environnement', raison);
      if (statut === 410 || raison === 'Unregistered') return fin('inconnu', raison);
      fin('erreur', `${statut} ${raison}`);
    });
    req.on('error', (e) => fin('erreur', e.message));
    req.end(JSON.stringify({ aps: { alert: { title: n.titre, body: n.texte }, sound: 'default', ...(n.groupe ? { 'thread-id': n.groupe } : {}) } }));
  });
}
