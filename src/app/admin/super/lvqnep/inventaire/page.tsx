// Super-admin — LVQNEP, inventaire : le seul endroit où le stock de LVQNEP se change, comme l'inventaire d'un restaurant.
import Link from 'next/link';
import { enregistrerInventaireLvqnep } from '../../lvqnep-actions';
import { ChampStock } from '@/components/admin/Inventaire';
import { Entete, Vignette } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { ilYA } from '@/lib/admin/inventaire';
import { lvqnep, vinsLvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

const COULEURS: [string, string][] = [['bulles', 'Bulles'], ['blanc', 'Blancs'], ['rose', 'Rosés'], ['orange', 'Orange'], ['rouge', 'Rouges'], ['doux', 'Doux'], ['sans_alcool', 'Sans alcool']];

export default async function InventaireLvqnep() {
  await exigerAdmin();
  const d = await lvqnep();
  const vins = d ? await vinsLvqnep(d.id) : [];
  const connues = new Set(COULEURS.map(([k]) => k));
  const groupes = [...COULEURS.map(([k, l]) => ({ titre: l, vins: vins.filter((v) => v.couleur === k) })),
    { titre: 'Autres', vins: vins.filter((v) => !v.couleur || !connues.has(v.couleur)) }].filter((g) => g.vins.length);
  return (
    <>
      <Entete titre="LVQNEP — inventaire">
        <Link href="/admin/super/lvqnep" className="btn fantome">← Stock et prix</Link>
      </Entete>
      <p className="petit" style={{ margin: 0 }}>{d?.inventaire_le ? <>Dernier inventaire : <b>{ilYA(d.inventaire_le)}</b>.</> : <b>Aucun inventaire pour l’instant.</b>}
        {' '}Comptez les bouteilles qui sont chez vous : celles en consignation dans les frigos des restaurants ne sont pas à compter.</p>
      <form action={enregistrerInventaireLvqnep} className="pile" style={{ gap: 14 }}>
        {!vins.length && <p className="discret">Aucun vin proposé par LVQNEP pour l’instant.</p>}
        {groupes.length > 0 && (
          <div className="tableau" style={{ maxWidth: 820 }}>
            <table className="table-stocks table-inventaire">
              <thead><tr><th>Vin</th><th className="droite">Nombre de bouteilles</th></tr></thead>
              {groupes.map((g) => (
                <tbody key={g.titre}>
                  <tr className="rubrique"><td colSpan={2}><b className="rubrique-carte">{g.titre}</b></td></tr>
                  {g.vins.map((v) => (
                    <tr key={v.id}>
                      <td><div className="vin-cell"><Vignette url={v.etiquette_url} taille={64} />
                        <div><div className="nom">{v.libelle}{v.millesime ? ` ${v.millesime}` : ''}</div>
                          <div className="petit">{[v.producteur, v.contenance].filter(Boolean).join(' · ')}</div>
                          {v.en_frigo > 0 && <div className="petit discret">{v.en_frigo} en consignation dans les frigos (à ne pas compter)</div>}</div></div></td>
                      <td className="droite"><ChampStock id={v.id} stock={v.stock} libelle={v.libelle} /></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
        {vins.length > 0 && <span><button className="btn">Enregistrer l’inventaire</button></span>}
      </form>
    </>
  );
}
