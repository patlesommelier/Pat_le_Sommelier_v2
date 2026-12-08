// Adresse ouverte quand on approche un téléphone d'une bouteille dont le tag pointe vers Quid Vinum (/t/<tag>).
// Le super-admin connecté voit la fiche du tag (base de l'appairage tag–vin) ; tout autre visiteur est envoyé vers l'app
// du restaurant où se trouve la bouteille, ou vers l'accueil du site si le tag n'est relié à aucun restaurant.
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { utilisateurReel } from '@/lib/admin/auth';
import { requete } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tag — Quid Vinum', robots: { index: false } };

const ETAT: Record<string, string> = { IN: 'Présent sur une plaque', OUT: 'Sorti', NEW: 'Nouveau (jamais vu sur une plaque)', DELETED: 'Supprimé', ERROR: 'En erreur' };
const quand = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export default async function Tag({ params }: { params: Promise<{ uid: string }> }) {
  const uid = decodeURIComponent((await params).uid).slice(0, 128);
  const [t] = await requete<{ etat: string | null; plaque_sn: string | null; dernier_mouvement: string | null; vin: string | null; millesime: number | null;
    frigo: string | null; restaurant: string | null; restaurant_id: string | null }>(
    `select t.etat, t.plaque_sn, t.dernier_mouvement::text, coalesce(dv.libelle, fb.nom) as vin, coalesce(t.millesime, fb.millesime) as millesime,
            f.nom as frigo, r.nom as restaurant, r.id as restaurant_id
       from (select $1::text as uid) x
       left join centiloc_tag t on t.uid = x.uid
       left join frigo_bouteille fb on fb.id = x.uid
       left join distributeur_vin dv on dv.id = coalesce(t.distributeur_vin_id, fb.distributeur_vin_id)
       left join centiloc_plaque p on p.sn = t.plaque_sn
       left join frigo f on f.id = coalesce(fb.frigo_id, p.frigo_id)
       left join restaurant r on r.id = f.restaurant_id`, [uid]);
  const u = await utilisateurReel();
  // Visiteur (client à table, restaurateur) : l'app du restaurant, comme pour le QR code du frigo.
  if (!u?.admin) redirect(t?.restaurant_id ? `/${t.restaurant_id}` : '/');
  const ligne = (libelle: string, valeur: string) => (<p style={{ margin: 0, display: 'flex', justifyContent: 'space-between', gap: 16, borderBottom: '1px solid #E4DEDA', padding: '10px 0' }}><span style={{ color: '#6B6461' }}>{libelle}</span><b style={{ textAlign: 'right' }}>{valeur}</b></p>);
  return (
    <main style={{ maxWidth: 520, margin: '0 auto', padding: '32px 20px', fontFamily: 'Outfit, sans-serif', color: '#241F20', background: '#EFEBE9', minHeight: '100vh' }}>
      <p style={{ margin: 0, color: '#EB4A1F', fontWeight: 700 }}>Tag scanné</p>
      <h1 style={{ fontSize: 28, margin: '4px 0 20px' }}>{t?.vin ? `${t.vin}${t.millesime ? ` ${t.millesime}` : ''}` : 'Tag sans vin'}</h1>
      {ligne('Tag', uid)}
      {ligne('État chez Centiloc', t?.etat ? ETAT[t.etat] ?? t.etat : 'Inconnu du dernier relevé')}
      {ligne('Dernier mouvement', quand(t?.dernier_mouvement ?? null))}
      {ligne('Frigo', t?.frigo ? `${t.restaurant} · ${t.frigo}` : '—')}
      <p style={{ marginTop: 24, lineHeight: 1.5 }}>Le scan avec l’iPhone fonctionne : Quid Vinum a reconnu ce tag. Le choix du vin se fera sur cette page.</p>
      <p><Link href="/admin/super/centiloc" style={{ color: '#680021', fontWeight: 700 }}>Contrôle Centiloc</Link></p>
    </main>
  );
}
