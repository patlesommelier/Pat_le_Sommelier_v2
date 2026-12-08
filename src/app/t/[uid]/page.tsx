// Adresse ouverte quand on approche un téléphone d'une bouteille dont le tag pointe vers Quid Vinum (/t/<tag>).
// Le super-admin connecté voit la fiche du tag (base de l'appairage tag–vin) ; tout autre visiteur est envoyé vers l'app
// du restaurant où se trouve la bouteille, ou vers l'accueil du site si le tag n'est relié à aucun restaurant.
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { utilisateurReel } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { associerTag, normaliserUid, tagsDeLaSeance } from '@/lib/centiloc/appairage';
import { lireSeance } from '@/lib/centiloc/seance';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tag — Quid Vinum', robots: { index: false } };

const ETAT: Record<string, string> = { IN: 'Présent sur une plaque', OUT: 'Sorti', NEW: 'Nouveau (jamais vu sur une plaque)', DELETED: 'Supprimé', ERROR: 'En erreur' };
const quand = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export default async function Tag({ params, searchParams }: { params: Promise<{ uid: string }>; searchParams: Promise<{ remplacer?: string }> }) {
  const brut = decodeURIComponent((await params).uid).slice(0, 128);
  const uid = normaliserUid(brut) ?? brut;
  const u0 = await utilisateurReel();
  // Super-admin avec un vin choisi (page Tags et bouteilles) : scanner la bouteille l'associe à ce vin.
  const seance = u0?.admin ? await lireSeance() : null;
  if (u0?.admin && seance) {
    const r = await associerTag(requete, uid, seance.vin, seance.millesime, u0.email, (await searchParams).remplacer === '1');
    const n = (await tagsDeLaSeance(requete, u0.email, seance.depuis)).length;
    const cadre = (couleur: string, surtitre: string, titre: string, texte: React.ReactNode) => (
      <main style={{ maxWidth: 520, margin: '0 auto', padding: '32px 20px', fontFamily: 'Outfit, sans-serif', color: '#241F20', background: '#EFEBE9', minHeight: '100vh' }}>
        <p style={{ margin: 0, color: couleur, fontWeight: 700 }}>{surtitre}</p>
        <h1 style={{ fontSize: 28, margin: '4px 0 12px' }}>{titre}</h1>
        <div style={{ lineHeight: 1.5 }}>{texte}</div>
        <p style={{ marginTop: 24 }}><Link href="/admin/tags" style={{ color: '#680021', fontWeight: 700 }}>Tags et bouteilles</Link></p>
      </main>);
    if (r.statut === 'associe' || r.statut === 'deja') return cadre('#2E9E5B', r.statut === 'deja' ? 'Déjà associée' : 'Bouteille associée', r.vin,
      <><p style={{ margin: 0 }}>Tag <b style={{ fontFamily: 'ui-monospace, monospace' }}>{r.uid}</b></p><p><b>{n} {n > 1 ? 'bouteilles associées' : 'bouteille associée'}</b> pendant cette séance. Scannez la suivante.</p></>);
    if (r.statut === 'autre-vin') return cadre('#B3261E', 'Tag déjà associé', r.ancien,
      <><p style={{ margin: 0 }}>Le tag <b style={{ fontFamily: 'ui-monospace, monospace' }}>{r.uid}</b> a déjà ce vin. Rien n’a été changé.</p>
        <p><Link href={`/t/${encodeURIComponent(r.uid)}?remplacer=1`} style={{ display: 'inline-block', padding: '12px 18px', borderRadius: 999, background: '#EB4A1F', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Remplacer par {r.vin}</Link></p></>);
    return cadre('#B3261E', 'Scan non pris en compte', r.statut === 'invalide' ? 'Tag illisible' : 'Vin introuvable',
      <p style={{ margin: 0 }}>{r.statut === 'invalide' ? `L’identifiant « ${brut} » n’est pas un UID de tag.` : 'Le vin choisi n’est plus dans les vins du frigo. Choisissez-en un autre.'}</p>);
  }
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
  const u = u0;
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
      <p style={{ marginTop: 24, lineHeight: 1.5 }}>Aucun vin n’est choisi pour l’appairage : ce scan n’a rien changé.</p>
      <p><Link href={`/admin/tags?tag=${encodeURIComponent(uid)}`} style={{ display: 'inline-block', padding: '12px 18px', borderRadius: 999, background: '#EB4A1F', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Choisir un vin</Link></p>
    </main>
  );
}
