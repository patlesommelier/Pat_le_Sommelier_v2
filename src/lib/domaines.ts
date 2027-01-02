// Plusieurs adresses pour un même site : l'espace des restaurateurs (URL_ADMIN, quidvinum.com : inscription, espace restaurant,
// super-admin), les apps des clients (URL_PUBLIQUE, patlesommelier.com : /<restaurant>, /pat, QR codes) et, si elle est
// réglée, le club LVQNEP et sa boutique (URL_CLUB, ancien nom URL_BOUTIQUE ; lvqnep.com : /club ; l'accueil y ouvre le club).
// Sans URL_ADMIN, tout reste sur une seule adresse ; sans URL_CLUB, la boutique reste sur l'adresse des restaurateurs.

export type Cote = 'admin' | 'client' | 'boutique' | 'commun';

/** Côté d'une page : « commun » pour ce qui sert aux deux (API, liens de connexion, conditions, fichiers). */
export function cote(chemin: string): Cote {
  // /t/<tag> (bouteille scannée) est côté restaurateurs : le super-admin y est connecté ; un visiteur est renvoyé vers l'app.
  // /club : le club LVQNEP (catalogue, compte, commandes) ; /boutique, son ancien nom, y renvoie (next.config) ;
  // /producteurs : le portail des producteurs de LVQNEP. Tous trois sur l'adresse du club (lvqnep.com).
  // /lvqnep : le site de LVQNEP, montré à l'accueil de lvqnep.com (voir redirectionDomaine).
  if (/^\/(club|boutique|producteurs|lvqnep)(\/|$)/.test(chemin)) return 'boutique';
  if (chemin === '/' || /^\/(admin|t)(\/|$)/.test(chemin)) return 'admin';
  if (/^\/(api|connexion|conditions|uploads|_next)(\/|$)/.test(chemin) || /^\/\./.test(chemin) || /\.[a-z0-9]+$/i.test(chemin)) return 'commun';
  return 'client'; // /pat et /<restaurant>
}

const hote = (url: string | undefined) => { try { return url ? new URL(url).host : null; } catch { return null; } };

const adresses = (env: Record<string, string | undefined>) => {
  const net = (v: string | undefined) => v?.trim().replace(/\/$/, '') || undefined;
  const admin = net(env.URL_ADMIN), client = net(env.URL_PUBLIQUE);
  // URL_CLUB (lvqnep.com, le club LVQNEP) ; URL_BOUTIQUE, son ancien nom, reste lu tant qu'il est réglé.
  return { admin, client, boutique: net(env.URL_CLUB) ?? net(env.URL_BOUTIQUE) ?? admin };
};

/**
 * Adresse vers laquelle renvoyer cette page, ou null si elle est déjà au bon endroit. Les adresses qui ne sont aucune
 * des trois (essai, développement) ne sont jamais renvoyées ; « www. » renvoie vers l'adresse sans « www. ».
 * Sur l'adresse de la boutique, l'accueil (« / ») montre le site de LVQNEP (réponse « …/#lvqnep », voir middleware).
 */
export function redirectionDomaine(host: string, chemin: string, env: Record<string, string | undefined> = process.env): string | null {
  const { admin, client, boutique } = adresses(env);
  const [ha, hc, hb] = [hote(admin), hote(client), hote(boutique)];
  if (!admin || !client || !boutique || !ha || !hc || !hb || ha === hc) return null;
  const h = host.toLowerCase().replace(/^www\./, '');
  if (h !== ha && h !== hc && h !== hb) return null;
  // Sur l'adresse de la boutique, l'accueil et toute page des apps clients (dont les anciens liens des cartes de membre,
  // ex. /pat04, qui menaient vers des pages Wix) ouvrent le club. Un tel lien vient d'un scan de carte : « #carte ».
  // L'accueil montre le site de LVQNEP (réponse « …/#lvqnep » : le middleware y affiche /lvqnep, l'adresse reste lvqnep.com).
  if (hb !== ha && h === hb && chemin === '/') return `${boutique}/#lvqnep`;
  if (hb !== ha && h === hb && cote(chemin) === 'client') return `${boutique}/club#carte`;
  const c = cote(chemin);
  const cible = c === 'admin' ? admin : c === 'client' ? client : c === 'boutique' ? boutique
    : h === ha ? admin : h === hb ? boutique : client;
  return host.toLowerCase() === hote(cible) ? null : cible;
}

/** Adresse du site pour une page donnée (liens envoyés par e-mail) : restaurateurs, clients ou boutique. */
export function adressePour(chemin: string, env: Record<string, string | undefined> = process.env): string | null {
  const { admin, client, boutique } = adresses(env);
  const c = cote(chemin);
  return (c === 'admin' ? admin || client : c === 'boutique' ? boutique || client : client) || null;
}
