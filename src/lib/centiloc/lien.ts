// L'adresse Quid Vinum d'un tag : celle que le tag ouvre quand on en approche un téléphone, une fois le lien posé chez
// Centiloc. Le super-admin connecté y trouve la fiche d'appairage du tag ; tout autre visiteur, l'app du restaurant.
export const cheminTag = (uid: string) => `/t/${encodeURIComponent(uid)}`;
/** Le lien d'un tag mène-t-il déjà à Quid Vinum ? (quel que soit le domaine : seul le chemin /t/<tag> compte) */
export function lienVersQuidVinum(lien: string | null | undefined, uid: string): boolean {
  if (!lien) return false;
  try { return new URL(lien).pathname === cheminTag(uid); } catch { return false; }
}
