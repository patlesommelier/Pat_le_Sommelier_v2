// Ancienne page « Factures » des frigos connectés : les factures mensuelles sont maintenant dans « Bons et factures ».
import { redirect } from 'next/navigation';

export default async function FacturesFrigo({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  redirect(`/admin/${resto}/bons-frigo`);
}
