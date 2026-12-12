// Super-admin — Tech, « Frigo connecté (WineMS) » : le bloc du même nom de la fiche du distributeur LVQNEP, seul
// (vins de LVQNEP reliés aux vins de WineMS, vins ajoutés depuis WineMS à valider ou à fondre).
import FicheDistributeur from '../distributeurs/[id]/page';
import { Entete, Message } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { lvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

export default async function FrigoWineMS({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return <><Entete titre="Frigo connecté (WineMS)" /><Message erreur="Le distributeur LVQNEP est introuvable dans les Distributeurs." /></>;
  const sp = await searchParams;
  return <FicheDistributeur params={Promise.resolve({ id: d.id })} searchParams={Promise.resolve({ ...sp, vue: 'winems' })} />;
}
