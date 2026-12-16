// Portail des producteurs — vos vins : par vin, les bouteilles chez LVQNEP, en restaurant, et consommées.
import { CadrePortail, portail, type ParamsPortail } from '../cadre';
import { vinsProducteur } from '@/lib/lvqnep/portail';

export default async function Vins({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const vins = await vinsProducteur(p.producteur.id);
  return (
    <CadrePortail actif="vins" email={p.compte.email} producteurs={p.producteurs} producteur={p.producteur} sp={sp}
      titre="Vos vins" sousTitre="Vos bouteilles chez LVQNEP, dans les restaurants, et celles qui ont été bues.">
      {!vins.length ? <p className="pp-vide">Aucun de vos vins n’est encore chez LVQNEP.</p> : (
        <div className="pp-tableau pp-vins"><table>
          <thead><tr><th>Vin</th><th className="n">Chez LVQNEP</th><th className="n">En restaurant</th><th className="n">Consommées<br /><span>30 jours</span></th><th className="n">Consommées<br /><span>au total</span></th></tr></thead>
          <tbody>{vins.map((v) => (
            <tr key={v.id}>
              <td><span className="pp-vin">
                <span className="pp-etiquette pp-etiquette-grande">{v.etiquette_url && <img src={v.etiquette_url} alt="" loading="lazy" />}</span>
                <span><b>{v.libelle}</b>{v.millesime && <> {v.millesime}</>}{v.contenance && <span className="discret"> · {v.contenance}</span>}</span>
              </span></td>
              <td className="n" data-titre="Chez LVQNEP">{v.stock}</td><td className="n" data-titre="En restaurant">{v.en_frigo}</td>
              <td className="n" data-titre="Consommées · 30 j">{v.conso_30j}</td><td className="n" data-titre="Au total">{v.conso_total}</td>
            </tr>))}</tbody>
        </table></div>)}
    </CadrePortail>
  );
}
