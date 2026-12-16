// Super-admin — portail des producteurs de LVQNEP : chaque producteur de la cave, ses bouteilles, et les personnes invitées à
// suivre ses bouteilles sur lvqnep.com/producteurs.
import Link from 'next/link';
import { inviterProducteur, renvoyerInvitationProducteur, retirerAccesProducteur } from '../../portail-producteurs-actions';
import { BoutonSupprimer } from '@/components/admin/BoutonSupprimer';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

const date = (d: string | null) => d ? new Date(d).toLocaleDateString('fr-BE', { dateStyle: 'medium', timeZone: 'Europe/Brussels' }) : null;

export default async function PortailProducteurs() {
  await exigerAdmin();
  const d = await lvqnep();
  const producteurs = d ? await requete<{ id: string; nom: string; region: string | null; vins: number; stock: number; en_frigo: number }>(
    `select p.id, p.nom, p.region, count(*)::int as vins, coalesce(sum(v.stock), 0)::int as stock,
            (select count(*)::int from frigo_bouteille fb join distributeur_vin w on w.id = fb.distributeur_vin_id
              where w.producteur_id = p.id and fb.absente_depuis is null) as en_frigo
       from distributeur_vin v join producteur p on p.id = v.producteur_id
      where v.distributeur_id = $1 and v.archive_le is null and (v.actif or v.hors_vente_restaurant)
      group by p.id order by p.nom`, [d.id]) : [];
  const acces = await requete<{ compte_id: string; producteur_id: string; email: string; cree_le: string; derniere_connexion: string | null; a_mdp: boolean }>(
    `select a.compte_id, a.producteur_id, c.email, a.cree_le::text, c.derniere_connexion::text, c.mot_de_passe is not null as a_mdp
       from acces_producteur a join compte c on c.id = a.compte_id order by a.cree_le`);
  return (
    <>
      <Entete titre="LVQNEP — portail des producteurs"
        texte="Invitez un producteur de la cave : il reçoit un lien pour choisir son mot de passe, puis il voit sur lvqnep.com/producteurs où sont ses bouteilles (stock LVQNEP, frigos des restaurants), ce qui s’en consomme et les températures des frigos. Aucun prix n’y est montré.">
        <Link href="/producteurs" className="btn sec" target="_blank">Voir le portail</Link>
      </Entete>
      {!producteurs.length && <p className="discret">Aucun vin de la cave n’est relié à un producteur de la base. Reliez-les dans la <Link href="/admin/super/lvqnep#base">cave</Link>.</p>}
      <div className="pile" style={{ gap: 12 }}>
        {producteurs.map((p) => {
          const siens = acces.filter((a) => a.producteur_id === p.id);
          return (
            <section key={p.id} className="carte-bo pile" style={{ gap: 10 }} id={`producteur-${p.id}`}>
              <div className="ligne-actions" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                <h2 style={{ margin: 0, fontSize: 17 }}>{p.nom}{p.region && <span className="discret" style={{ fontWeight: 400 }}> · {p.region}</span>}</h2>
                <span className="petit discret">{p.vins} vin{p.vins > 1 ? 's' : ''} · {p.stock} en stock · {p.en_frigo} en frigo</span>
              </div>
              {siens.length > 0 && (
                <div className="tableau"><table><tbody>
                  {siens.map((a) => (
                    <tr key={a.compte_id}>
                      <td>{a.email}</td>
                      <td className="petit discret">{a.derniere_connexion ? `Dernière connexion le ${date(a.derniere_connexion)}` : a.a_mdp ? 'Jamais connecté au portail' : `Invité le ${date(a.cree_le)}, mot de passe pas encore choisi`}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <FormulaireAdmin action={renvoyerInvitationProducteur.bind(null, a.compte_id, p.id)} style={{ display: 'inline' }}>
                          <button className="btn fantome petit">Renvoyer le lien</button></FormulaireAdmin>{' '}
                        <BoutonSupprimer action={retirerAccesProducteur.bind(null, a.compte_id, p.id)} libelle="Retirer" className="btn fantome petit"
                          question={`Retirer l’accès de ${a.email} aux bouteilles ${p.nom} ?`} enCoursLibelle="Retrait…" />
                      </td>
                    </tr>))}
                </tbody></table></div>)}
              <FormulaireAdmin action={inviterProducteur.bind(null, p.id)} className="ligne-actions" style={{ alignItems: 'center' }}>
                <input name="email" type="email" required placeholder="E-mail du producteur" aria-label={`E-mail à inviter pour ${p.nom}`} style={{ minWidth: 260 }} />
                <button className="btn">Inviter</button>
              </FormulaireAdmin>
            </section>);
        })}
      </div>
    </>
  );
}
