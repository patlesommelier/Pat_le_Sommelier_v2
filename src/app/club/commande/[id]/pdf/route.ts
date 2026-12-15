// Bon de commande (PDF) d'une commande de la boutique : pour le client à qui elle appartient, ou pour le super-admin.
import { utilisateurCourant } from '@/lib/admin/auth';
import { referenceCommande } from '@/lib/bon-commande';
import { bonBoutique, clientConnecte, demande } from '@/lib/boutique/donnees';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = (await utilisateurCourant())?.admin === true;
  const { compte } = await clientConnecte();
  if (!admin && !compte) return new Response('Connexion requise.', { status: 401 });
  const k = await demande(id, admin ? undefined : compte!.id);
  // Un bon pas encore approuvé n'est montré qu'à son client.
  if (!k || (k.statut === 'brouillon' && k.compte_id !== compte?.id)) return new Response('Bon de commande introuvable.', { status: 404 });
  const pdf = await bonBoutique(k);
  return new Response(Buffer.from(pdf), { headers: {
    'content-type': 'application/pdf', 'cache-control': 'private, no-store',
    'content-disposition': `inline; filename="bon-de-commande-${referenceCommande({ numero: k.numero, date: new Date(k.cree_le) })}.pdf"` } });
}
