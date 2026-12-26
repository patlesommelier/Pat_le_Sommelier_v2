import { redirect } from 'next/navigation';

/** « Transmission à l'équipe » : la première page est la formation. */
export default async function Equipe({ params }: { params: Promise<{ resto: string }> }) {
  redirect(`/admin/${(await params).resto}/equipe/formation`);
}
