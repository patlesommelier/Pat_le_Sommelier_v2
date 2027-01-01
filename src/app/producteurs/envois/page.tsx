// Portail des producteurs — envois : 1. associer une balise à chaque bouteille, 2. envoyer les bouteilles associées à l'entrepôt
// de LVQNEP (avec le capteur de température du carton), 3. suivre les envois jusqu'à leur réception.
import { CadrePortail, portail, type ParamsPortail } from '../cadre';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';
import { bouteillesPretes, envoisProducteur, vinsAAssocier } from '@/lib/lvqnep/envois';
import { AssocierBalises } from '@/components/producteurs/AssocierBalises';
import { PreparerEnvoi } from '@/components/producteurs/PreparerEnvoi';

const date = (iso: string) => new Date(iso).toLocaleString('fr-BE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

export default async function Envois({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const d = await lvqnep();
  const [vins, pretes, envois] = d ? await Promise.all([
    vinsAAssocier(requete, d.id, p.producteur.id), bouteillesPretes(requete, p.producteur.id), envoisProducteur(requete, p.producteur.id),
  ]) : [[], [], []];
  return (
    <CadrePortail actif="envois" email={p.compte.email} producteurs={p.producteurs} producteur={p.producteur} sp={sp}
      titre="Associez et envoyez vos bouteilles">
      <section className="pe-section">
        <header><span className="pe-numero">1</span><div><h2 className="lv-bellota">Associez les bouteilles</h2>
          <p>Placez une balise sous chaque bouteille.</p></div></header>
        <AssocierBalises producteurId={p.producteur.id} vins={vins} />
      </section>

      <section className="pe-section">
        <header><span className="pe-numero">2</span><div><h2 className="lv-bellota">Préparez l’envoi</h2>
          <p>Scannez le capteur de température et collez-le dans une des caisses de l’envoi, puis activez la passerelle en la branchant sur la batterie.</p></div></header>
        <PreparerEnvoi producteurId={p.producteur.id} bouteilles={pretes} destination={d?.nom ?? 'LVQNEP'} />
      </section>

      <section className="pe-section">
        <header><span className="pe-numero">3</span><div><h2 className="lv-bellota">Suivez vos envois</h2>
          <p>Chaque bouteille passe « reçue » dès que l’entrepôt capte sa balise.</p></div></header>
        {!envois.length ? <p className="pp-vide">Aucun envoi pour l’instant.</p> : (
          <ul className="pe-envois">{envois.map((e) => {
            const pct = e.total ? Math.round((e.recues / e.total) * 100) : 0;
            return (
              <li key={e.id}>
                <details>
                  <summary>
                    <span className="pe-envoi-date">{date(e.envoye_le)}<small>vers l’entrepôt de {e.destination}</small></span>
                    <span className={`pe-statut ${e.recu_le ? 'pe-recu' : 'pe-route'}`}>{e.recu_le ? 'Reçu' : 'En route'}</span>
                    <span className="pe-progression" aria-label={`${e.recues} bouteilles reçues sur ${e.total}`}><i style={{ width: `${pct}%` }} /></span>
                    <span className="pe-envoi-n">{e.recues}/{e.total} reçue{e.recues > 1 ? 's' : ''}{e.recu_le && <> · le {date(e.recu_le)}</>}</span>
                  </summary>
                  <div className="pe-envoi-detail">
                    {e.capteur && <p>Capteur de température <b>{e.capteur}</b></p>}
                    <ul>{e.bouteilles.map((b) => (
                      <li key={b.mac}><span>{b.libelle}{b.millesime && ` ${b.millesime}`}</span>
                        <span className={b.recue_le ? 'pe-recu' : 'pe-route'}>{b.recue_le ? `✓ reçue le ${date(b.recue_le)}` : 'en route'}</span></li>))}
                    </ul>
                  </div>
                </details>
              </li>);
          })}</ul>)}
      </section>
    </CadrePortail>
  );
}
