// Facture mensuelle des bouteilles vendues d'un frigo connecté, en PDF.
import { exigerAcces } from '@/lib/admin/auth';
import { documentFrigo } from '@/lib/frigos/document';
import { genererDocumentFrigo } from '@/lib/frigos/pdf';

export async function GET(_: Request, { params }: { params: Promise<{ resto: string; id: string }> }) {
  const { resto, id } = await params;
  await exigerAcces(resto);
  const doc = await documentFrigo(resto, 'facture', id);
  if (!doc) return new Response('Document introuvable', { status: 404 });
  const nom = { livraison: 'bon-de-consignation', achat: 'bon-d-achat', facture: 'facture' }[doc.type];
  return new Response(Buffer.from(genererDocumentFrigo(doc)), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${nom}-${doc.numero}.pdf"`, 'cache-control': 'no-store' },
  });
}
