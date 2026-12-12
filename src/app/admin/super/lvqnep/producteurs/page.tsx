// Super-admin — LVQNEP, producteurs : le bloc « Producteurs et base Quid Vinum » de la fiche du distributeur LVQNEP, seul.
import FicheDistributeur from '../../distributeurs/[id]/page';
import { Entete, Message } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { lvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

export default async function ProducteursLvqnep({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string; prod?: string }> }) {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return <><Entete titre="LVQNEP — producteurs" /><Message erreur="Le distributeur LVQNEP est introuvable dans les Distributeurs." /></>;
  const sp = await searchParams;
  return <FicheDistributeur params={Promise.resolve({ id: d.id })} searchParams={Promise.resolve({ ...sp, vue: 'producteurs' })} />;
}
