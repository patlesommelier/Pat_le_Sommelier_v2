// Séance d'appairage : le vin choisi par le super-admin, gardé dans un cookie le temps de scanner ses bouteilles.
import 'server-only';
import { cookies } from 'next/headers';

export const COOKIE_APPAIRAGE = 'qv_appairage';
export interface Seance { vin: string; millesime: number | null; depuis: string }

export async function lireSeance(): Promise<Seance | null> {
  const brut = (await cookies()).get(COOKIE_APPAIRAGE)?.value;
  if (!brut) return null;
  try {
    const s = JSON.parse(brut) as Seance;
    return typeof s.vin === 'string' && typeof s.depuis === 'string' && !Number.isNaN(Date.parse(s.depuis)) ? { vin: s.vin, millesime: typeof s.millesime === 'number' ? s.millesime : null, depuis: s.depuis } : null;
  } catch { return null; }
}
