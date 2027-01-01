// Portail des producteurs — association : placer une balise sous chaque bouteille et la scanner ; la bouteille passe
// alors au statut « Au chai », jusqu'à son envoi (rubrique « Envois », où mène le bouton du bas).
import Link from 'next/link';
import { CadrePortail, portail, type ParamsPortail } from '../cadre';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';
import { vinsAAssocier } from '@/lib/lvqnep/envois';
import { AssocierBalises } from '@/components/producteurs/AssocierBalises';

export default async function Association({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const d = await lvqnep();
  const vins = d ? await vinsAAssocier(requete, d.id, p.producteur.id) : [];
  const lienEnvois = `/producteurs/envois${sp.p ? `?p=${encodeURIComponent(String(sp.p))}` : ''}`;
  return (
    <CadrePortail actif="association" email={p.compte.email} producteurs={p.producteurs} producteur={p.producteur} sp={sp}
      titre="Associez vos bouteilles">
      <section className="pe-section">
        <header><span className="pe-numero">1</span><div><h2 className="lv-bellota">Associez les bouteilles</h2>
          <p>Placez une balise sous chaque bouteille.</p></div></header>
        <AssocierBalises producteurId={p.producteur.id} vins={vins} />
      </section>

      <Link href={lienEnvois} className="pe-bouton pe-bouton-lien">Envoyez les bouteilles</Link>
    </CadrePortail>
  );
}
