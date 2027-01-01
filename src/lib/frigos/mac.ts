// Adresses MAC des balises (sans dépendance serveur : utilisable aussi dans le navigateur, pour le scan des QR codes).

/** Adresse MAC telle qu'on la garde : 12 chiffres hexadécimaux en majuscules, sans séparateur. null : illisible. */
export function normaliserMac(brut: string): string | null {
  const mac = String(brut ?? '').trim().replace(/[\s:.\-_]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(mac) ? mac : null;
}

/** Adresse MAC lisible : « 78:50:05:05:AC:6D ». */
export const macLisible = (mac: string) => (mac.match(/../g) ?? []).join(':');

/**
 * Adresse MAC lue dans un QR code ou une étiquette de beacon : le texte entier (« 78500505AC6D »), une adresse avec séparateurs,
 * ou une adresse au milieu d'un texte plus long (lien, champs « MAC: … »). null : aucune adresse trouvée.
 */
export function macDuQr(texte: string): string | null {
  const t = String(texte ?? '').trim();
  const direct = normaliserMac(t);
  if (direct) return direct;
  const avecSeparateurs = t.match(/\b([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}\b/);
  if (avecSeparateurs) return normaliserMac(avecSeparateurs[0]);
  const colle = t.match(/(?:^|[^0-9A-Fa-f])([0-9A-Fa-f]{12})(?![0-9A-Fa-f])/);
  return colle ? normaliserMac(colle[1]) : null;
}
