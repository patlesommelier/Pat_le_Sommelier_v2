// Transmission à l'équipe — Tester l'équipe : les membres de l'équipe, l'envoi de la formation ou de l'examen par e-mail,
// et le suivi (ouvert, suivi jusqu'au bout, note de l'examen et réponses).
import Link from 'next/link';
import { exigerAcces } from '@/lib/admin/auth';
import { emailsCoupes } from '@/lib/admin/stocks';
import { lienEquipe, lireEnvois, lireMembres, lireSupport } from '@/lib/equipe/donnees';
import { corriger } from '@/lib/equipe/contenu';
import { Entete, Etat } from '@/components/admin/Ui';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { CopierLien } from '@/components/admin/CopierLien';
import { Corrections } from '@/components/equipe/Corrections';
import { ajouterMembre, envoyerAEquipe, supprimerEnvoi, supprimerMembre } from '../actions';

const jour = (d: string) => new Date(d).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const champ = { minHeight: 40, borderRadius: 8, border: '1.5px solid var(--ligne)', padding: '0 10px', font: 'inherit' } as const;

export default async function TesterEquipe({ params }: { params: Promise<{ resto: string }> }) {
  const { resto } = await params;
  await exigerAcces(resto);
  const [membres, envois, formation, examen, coupes] = await Promise.all([lireMembres(resto), lireEnvois(resto), lireSupport(resto, 'formation'), lireSupport(resto, 'examen'), emailsCoupes(resto)]);
  const liens = new Map(await Promise.all(envois.map(async (e) => [e.jeton, await lienEquipe(e.jeton)] as const)));
  return (
    <>
      <Entete titre="Tester l’équipe" texte="Ajoutez les personnes de votre équipe, puis envoyez-leur par e-mail le lien de la formation ou de l’examen. Chacun reçoit son lien personnel ; vous suivez ici qui l’a ouvert et la note de chacun." />

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Votre équipe</h2>
        {membres.length ? (
          <table className="tableau">
            <thead><tr><th>Prénom et nom</th><th>E-mail</th><th>Rôle</th><th /></tr></thead>
            <tbody>{membres.map((m) => (
              <tr key={m.id}>
                <td><b>{m.prenom}</b> {m.nom}</td><td>{m.email}</td><td>{m.role}</td>
                <td style={{ textAlign: 'right' }}><FormulaireAdmin action={supprimerMembre.bind(null, resto, m.id)}><button className="btn sec petit">Retirer</button></FormulaireAdmin></td>
              </tr>))}</tbody>
          </table>
        ) : <p className="sous" style={{ margin: 0 }}>Personne pour l’instant : ajoutez les membres de votre équipe de salle.</p>}
        <FormulaireAdmin action={ajouterMembre.bind(null, resto)} className="ligne-actions" style={{ alignItems: 'flex-end' }}>
          <label className="pile" style={{ gap: 4 }}><span className="petit">Prénom</span><input name="prenom" required style={champ} /></label>
          <label className="pile" style={{ gap: 4 }}><span className="petit">Nom</span><input name="nom" style={champ} /></label>
          <label className="pile" style={{ gap: 4 }}><span className="petit">E-mail</span><input name="email" type="email" required style={{ ...champ, minWidth: 240 }} /></label>
          <label className="pile" style={{ gap: 4 }}><span className="petit">Rôle (facultatif)</span><input name="role" placeholder="Serveur, chef de rang…" style={champ} /></label>
          <button className="btn petit">Ajouter</button>
        </FormulaireAdmin>
      </section>

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Envoyer</h2>
        {!membres.length ? <p className="sous" style={{ margin: 0 }}>Ajoutez d’abord votre équipe ci-dessus.</p> : (
          <FormulaireAdmin action={envoyerAEquipe.bind(null, resto)} className="pile">
            <div className="ligne-actions">
              <label className="ligne-actions" style={{ gap: 6 }}><input type="radio" name="type" value="formation" defaultChecked disabled={!formation} />
                <span>La formation {!formation && <span className="petit discret">(<Link href={`/admin/${resto}/equipe/formation`}>à créer d’abord</Link>)</span>}</span></label>
              <label className="ligne-actions" style={{ gap: 6 }}><input type="radio" name="type" value="examen" defaultChecked={!formation && Boolean(examen)} disabled={!examen} />
                <span>L’examen {!examen && <span className="petit discret">(<Link href={`/admin/${resto}/equipe/examen`}>à créer d’abord</Link>)</span>}</span></label>
            </div>
            <div className="ligne-actions">
              {membres.map((m) => <label key={m.id} className="ligne-actions" style={{ gap: 6 }}><input type="checkbox" name="membre" value={m.id} defaultChecked />{m.prenom} {m.nom}</label>)}
            </div>
            <div className="ligne-actions" style={{ alignItems: 'center' }}>
              <button className="btn" disabled={!formation && !examen}>Envoyer par e-mail</button>
              {coupes && <span className="petit discret">Votre restaurant n’est pas encore actif : aucun e-mail ne part, les liens à copier apparaissent dans le suivi.</span>}
            </div>
          </FormulaireAdmin>
        )}
      </section>

      {envois.length > 0 && (
        <section className="carte-bo pile">
          <h2 style={{ margin: 0 }}>Suivi</h2>
          <div style={{ overflowX: 'auto' }}><table className="tableau">
            <thead><tr><th>Envoyé</th><th>Personne</th><th>Quoi</th><th>État</th><th /></tr></thead>
            <tbody>{envois.map((e) => {
              const res = e.type === 'examen' && e.contenu && e.reponses ? corriger(e.contenu, e.reponses) : null;
              return (
                <tr key={e.jeton}>
                  <td className="petit" style={{ minWidth: 110 }}>{jour(e.envoye_le)}{!e.email_parti && <><br /><span className="discret">e-mail non envoyé</span></>}</td>
                  <td><b>{e.prenom}</b> {e.nom}<br /><span className="petit discret">{e.email}</span></td>
                  <td>{e.type === 'formation' ? 'Formation' : 'Examen'}</td>
                  <td>
                    {e.termine_le ? (e.type === 'formation' ? <Etat type="ok">Suivie jusqu’au bout</Etat>
                      : <Etat type={res && res.score / res.total >= 0.8 ? 'ok' : 'propose'}>{e.score} / {e.total}</Etat>)
                      : e.ouvert_le ? <Etat type="propose">Ouvert le {jour(e.ouvert_le)}</Etat> : <Etat>Pas encore ouvert</Etat>}
                    {res && <details style={{ marginTop: 6 }}><summary className="petit" style={{ cursor: 'pointer' }}>Voir ses réponses</summary><div style={{ marginTop: 8 }}><Corrections corrections={res.corrections} /></div></details>}
                  </td>
                  <td style={{ minWidth: 220 }}>
                    <CopierLien url={liens.get(e.jeton) ?? ''} titre="Son lien" />
                    <FormulaireAdmin action={supprimerEnvoi.bind(null, resto, e.jeton)}><button className="btn sec petit" style={{ marginTop: 6 }}>Supprimer</button></FormulaireAdmin>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}
