// Super-admin — Envois : LVQNEP envoie des bouteilles en stock dans son entrepôt à un restaurant (cases ou scan des balises,
// capteur de température), elles passent « En transit » ; le Pi d'un frigo du restaurant qui entend une balise la reçoit
// (« Au restaurant »). Plus bas, les envois des producteurs vers l'entrepôt.
import Link from 'next/link';
import '../../../club/boutique.css';
import '../../../producteurs/producteurs.css';
import { Entete } from '@/components/admin/Ui';
import { PreparerEnvoi } from '@/components/producteurs/PreparerEnvoi';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { lvqnep } from '@/lib/lvqnep/donnees';
import { bouteillesEnStock, envoisVersRestaurants, type EnvoiProducteur } from '@/lib/lvqnep/envois';

export const dynamic = 'force-dynamic';

const date = (iso: string) => new Date(iso).toLocaleString('fr-BE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });

export default async function EnvoisLvqnep() {
  await exigerAdmin();
  const d = await lvqnep();
  if (!d) return <p className="discret">Distributeur LVQNEP introuvable.</p>;
  const [stock, envois, restaurants, venant] = await Promise.all([
    bouteillesEnStock(requete, d.id),
    envoisVersRestaurants(requete, d.id),
    requete<{ id: string; nom: string }>('select distinct r.id, r.nom from restaurant r join frigo f on f.restaurant_id = r.id order by r.nom'),
    requete<{ id: string; producteur: string; envoye_le: string; total: number; recues: number }>(
      `select e.id, p.nom as producteur, e.envoye_le::text, count(eb.*)::int as total, count(eb.recue_le)::int as recues
         from envoi e join producteur p on p.id = e.producteur_id left join envoi_bouteille eb on eb.envoi_id = e.id
        where e.distributeur_id = $1 and e.restaurant_id is null and e.recu_le is null group by e.id, p.nom order by e.envoye_le desc`, [d.id]),
  ]);
  return (
    <>
      <Entete titre="Envois"
        texte="Envoyez des bouteilles en stock à l’entrepôt vers un restaurant. Elles passent « En transit », puis « Au restaurant » dès que le Pi d’un de ses frigos capte leur balise : chaque bouteille entre dans le frigo qui l’entend.">
        <Link href="/admin/super/frigos-ble" className="btn sec">Balises</Link>
      </Entete>
      <div className="lvqnep"><div className="bo pe-admin">
        <section className="pe-section">
          <header><span className="pe-numero">1</span><div><h2 className="lv-bellota">Préparez l’envoi</h2>
            <p>Choisissez les bouteilles, scannez le capteur de température et collez-le dans une des caisses, puis activez la passerelle en la branchant sur la batterie.</p></div></header>
          <PreparerEnvoi restaurants={restaurants} bouteilles={stock} />
        </section>
        <section className="pe-section">
          <header><span className="pe-numero">2</span><div><h2 className="lv-bellota">Suivez les envois</h2>
            <p>Chaque bouteille passe « au restaurant » dès qu’un frigo du restaurant capte sa balise.</p></div></header>
          <ListeEnvois envois={envois} />
        </section>
        {venant.length > 0 && (
          <section className="pe-section">
            <header><span className="pe-numero">↓</span><div><h2 className="lv-bellota">Attendus à l’entrepôt</h2>
              <p>Envois des producteurs en route vers l’entrepôt : chaque bouteille passe « en stock » dès que le boîtier de l’entrepôt capte sa balise.</p></div></header>
            <ul className="pe-envois">{venant.map((e) => (
              <li key={e.id}><div className="pe-envoi-ligne">
                <span className="pe-envoi-date">{date(e.envoye_le)}<small>de {e.producteur}</small></span>
                <span className="pe-statut pe-route">En transit</span>
                <span className="pe-envoi-n">{e.recues}/{e.total} reçue{e.recues > 1 ? 's' : ''}</span>
              </div></li>))}
            </ul>
          </section>)}
      </div></div>
    </>
  );
}

function ListeEnvois({ envois }: { envois: EnvoiProducteur[] }) {
  if (!envois.length) return <p className="pp-vide">Aucun envoi vers un restaurant pour l’instant.</p>;
  return (
    <ul className="pe-envois">{envois.map((e) => {
      const pct = e.total ? Math.round((e.recues / e.total) * 100) : 0;
      return (
        <li key={e.id}>
          <details>
            <summary>
              <span className="pe-envoi-date">{date(e.envoye_le)}<small>vers {e.destination}</small></span>
              <span className={`pe-statut ${e.recu_le ? 'pe-recu' : 'pe-route'}`}>{e.recu_le ? 'Au restaurant' : 'En transit'}</span>
              <span className="pe-progression" aria-label={`${e.recues} bouteilles arrivées sur ${e.total}`}><i style={{ width: `${pct}%` }} /></span>
              <span className="pe-envoi-n">{e.recues}/{e.total} arrivée{e.recues > 1 ? 's' : ''}{e.recu_le && <> · le {date(e.recu_le)}</>}</span>
            </summary>
            <div className="pe-envoi-detail">
              {e.capteur && <p>Capteur de température <b>{e.capteur}</b></p>}
              <ul>{e.bouteilles.map((b) => (
                <li key={b.mac}><span>{b.libelle}{b.millesime && ` ${b.millesime}`}</span>
                  <span className={b.recue_le ? 'pe-recu' : 'pe-route'}>{b.recue_le ? `✓ au restaurant le ${date(b.recue_le)}` : 'en transit'}</span></li>))}
              </ul>
            </div>
          </details>
        </li>);
    })}</ul>);
}
