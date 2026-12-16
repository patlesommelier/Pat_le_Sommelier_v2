// Portail des producteurs — la consommation : bouteilles bues par mois (12 mois) et les 20 dernières, avec le restaurant.
import { CadrePortail, portail, type ParamsPortail } from '../cadre';
import { BarresMois } from '@/components/producteurs/Graphiques';
import { consommationParMois, consommationsProducteur } from '@/lib/lvqnep/portail';

const date = (d: string) => new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' });

export default async function Consommation({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const [conso, mois] = await Promise.all([consommationsProducteur(p.producteur.id, 20), consommationParMois(p.producteur.id)]);
  return (
    <CadrePortail actif="consommation" email={p.compte.email} producteurs={p.producteurs} producteur={p.producteur} sp={sp}
      titre="La consommation" sousTitre="Les bouteilles sorties des frigos des restaurants, mois par mois.">
      <BarresMois mois={mois} />
      {!conso.length ? <p className="pp-vide">Aucune bouteille consommée pour l’instant.</p> : (
        <div className="pile" style={{ gap: 8 }}>
          <h2 className="pp-sous-titre">{conso.length > 1 ? `Les ${conso.length} dernières bouteilles` : 'La dernière bouteille'}</h2>
          <ul className="pp-conso">{conso.map((c, i) => (
            <li key={i}><span className="pp-conso-date">{date(c.sortie_le)}</span><span><b>{c.libelle}{c.millesime && ` ${c.millesime}`}</b></span>
              <span className="discret">{c.restaurant}{c.ville && ` · ${c.ville}`}</span></li>))}</ul>
        </div>)}
    </CadrePortail>
  );
}
