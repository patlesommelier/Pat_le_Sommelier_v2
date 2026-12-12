// Super-admin — LVQNEP, données société : coordonnées et logo (le bloc « Coordonnées, logo et remises » de la fiche du
// distributeur, sans ce qui touche au tarif et aux remises).
import FicheDistributeur from '../../distributeurs/[id]/page';
import { Entete, Message } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { lvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

export default async function SocieteLvqnep({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return <><Entete titre="LVQNEP — données société" /><Message erreur="Le distributeur LVQNEP est introuvable dans les Distributeurs." /></>;
  const sp = await searchParams;
  return <FicheDistributeur params={Promise.resolve({ id: d.id })} searchParams={Promise.resolve({ ...sp, vue: 'societe' })} />;
}
