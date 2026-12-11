// Gestion des frigos (super-admin ; avant : « Contrôle Centiloc ») : pour chaque frigo, ce que la plaque Centiloc voyait au dernier relevé (toutes les minutes :
// tag présent ou sorti, dernier mouvement) à côté de ce que Quid Vinum a retenu de WineMS, puis le journal des écarts.
// Lecture seule : rien n'est modifié chez Centiloc ni dans les ventes.
import Link from 'next/link';
import { Entete } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { centilocConfigure } from '@/lib/centiloc/client';
import type { Ecart } from '@/lib/centiloc/controle';
import { lireControle } from '@/lib/centiloc/releve';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { CYCLES_FRIGO, winemsConfigure } from '@/lib/frigos/winems';
import { changerEtatFrigo, changerSourceFrigo, lierTagAQuidVinum, remettreLienTag } from '../frigos-actions';
import { lienVersQuidVinum } from '@/lib/centiloc/lien';

export const dynamic = 'force-dynamic';

const quand = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const ETAT_TAG: Record<string, string> = { IN: 'Présent', OUT: 'Sorti', NEW: 'Nouveau (jamais vu)', DELETED: 'Supprimé', ERROR: 'En erreur' };
const ETAT_PLAQUE: Record<string, [string, string]> = { CONNECTED: ['Connectée', '#2E9E5B'], DISCONNECTED: ['Déconnectée', '#B3261E'], ON_ERROR: ['En erreur', '#B3261E'] };
const CYCLE: Record<number, string> = { 0: 'En service', 1: 'Au dépôt', 2: 'En maintenance' };
const ECART: Record<NonNullable<Ecart>, string> = {
  'presente-ici-sortie-centiloc': 'Sortie pour Centiloc, encore présente dans Quid Vinum',
  'absente-ici-presente-centiloc': 'Présente pour Centiloc, notée absente dans Quid Vinum',
  'inconnue-ici': 'Présente pour Centiloc, inconnue de Quid Vinum',
  'inconnue-centiloc': 'Inconnue de Centiloc',
};

/** Au-delà de ce délai, un écart n'est plus un simple décalage entre deux lectures. */
const SEUIL_MINUTES = 10;
const duree = (m: number) => (m < 1 ? 'moins d’une minute' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${Math.floor(m / 1440)} j ${Math.floor((m % 1440) / 60)} h`);
const requeteControle = () => lireControle(requete);
const domaine = (lien: string) => { try { return new URL(lien).host; } catch { return lien.slice(0, 30); } };

export default async function ControleCentiloc() {
  await exigerAdmin();
  const titre = <Entete titre="Gestion des frigos" texte="Ce que les plaques Centiloc voient, relevé toutes les minutes, à côté de ce que Quid Vinum a retenu de WineMS. Les écarts sont en tête de chaque frigo, leur historique en bas de page. Lecture seule." />;
  if (!centilocConfigure()) {
    return (<>{titre}<section className="carte-bo pile"><p style={{ margin: 0 }}><b>L’accès à Centiloc n’est pas encore réglé.</b></p>
      <p className="petit" style={{ margin: 0 }}>Ajoutez dans Coolify les variables CENTILOC_URL, CENTILOC_PORT, CENTILOC_AUTH_URL, CENTILOC_USERNAME et CENTILOC_PASSWORD (les mêmes valeurs que dans WineMS), puis redéployez.</p></section></>);
  }
  const { releve, blocs, journal, tagsPresents, bouteillesPresentes } = await requeteControle();
  if (!releve?.reussi_le) {
    return (<>{titre}<section className="carte-bo pile"><p style={{ margin: 0 }}><b>{releve?.erreur ? 'Centiloc n’a pas pu être lu.' : 'Le premier relevé n’a pas encore eu lieu.'}</b></p>
      <p className="petit" style={{ margin: 0 }}>{releve?.erreur ?? 'Il a lieu dans les deux minutes qui suivent un déploiement. Rechargez la page.'}</p></section></>);
  }
  const frigos = await requete<{ id: string; nom: string; restaurant: string; restaurant_id: string; cycle: number | null; presentes: number; source: string }>(
    `select f.id, f.nom, r.nom as restaurant, r.id as restaurant_id, f.cycle, f.source, (select count(*)::int from frigo_bouteille fb where fb.frigo_id = f.id and fb.absente_depuis is null) as presentes
       from frigo f join restaurant r on r.id = f.restaurant_id order by r.nom, f.nom`);
  const ecarts = blocs.reduce((n, b) => n + b.ecarts, 0);
  const ouverts = journal.filter((e) => !e.fin);
  const fermes = journal.filter((e) => e.fin);
  return (
    <>
      {titre}
      <section className="stats">
        <div className="stat"><span className="chiffre">{ecarts}</span><span>{ecarts > 1 ? 'écarts en cours' : 'écart en cours'}</span></div>
        <div className="stat"><span className="chiffre">{tagsPresents}</span><span>tags présents pour Centiloc</span></div>
        <div className="stat"><span className="chiffre">{bouteillesPresentes}</span><span>bouteilles présentes dans Quid Vinum</span></div>
      </section>
      <p className="petit discret">Dernier relevé réussi le {quand(releve.reussi_le)}. Rechargez la page pour voir le suivant.</p>
      {releve.erreur && <p className="petit" style={{ color: '#B3261E' }}>Le dernier essai du {quand(releve.tente_le)} a échoué : {releve.erreur}</p>}
      {frigos.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 8 }}>
          <h2 style={{ margin: 0 }}>État des frigos</h2>
          <p className="petit" style={{ margin: 0 }}>L’état est enregistré dans WineMS (ou ici, pour un frigo suivi par Quid Vinum). Seul un frigo « en service » est surveillé. <b>Remis en service, un frigo voit ses bouteilles sorties retirées au relevé suivant, puis comptées comme vendues après 15 minutes.</b></p>
          {!winemsConfigure() && <p className="petit" style={{ margin: 0, color: '#B3261E' }}>L’accès à WineMS n’est pas réglé : l’état ne peut pas être changé d’ici.</p>}
          <div className="tableau"><table>
            <thead><tr><th>Restaurant</th><th>Frigo</th><th>Bouteilles présentes</th><th>État</th><th>Suivi et ventes</th></tr></thead>
            <tbody>{frigos.map((f) => (
              <tr key={f.id}>
                <td>{f.restaurant}<div className="petit"><Link href={`/admin/super/restaurants/${encodeURIComponent(f.restaurant_id)}#frigo`}>Prix des vins du frigo</Link></div></td><td>{f.nom}</td><td>{f.presentes}</td>
                <td>
                  <FormulaireAdmin action={changerEtatFrigo.bind(null, f.id)} className="ligne-actions" style={{ alignItems: 'center' }}>
                    <select name="cycle" defaultValue={f.cycle ?? ''} aria-label={`État du frigo ${f.nom}`}>
                      {f.cycle == null && <option value="" disabled>Inconnu</option>}
                      {CYCLES_FRIGO.map(([c, libelle]) => <option key={c} value={c}>{libelle}</option>)}
                    </select>
                    <button className="btn fantome petit">Enregistrer</button>
                  </FormulaireAdmin>
                </td>
                <td>
                  <FormulaireAdmin action={changerSourceFrigo.bind(null, f.id)} className="ligne-actions" style={{ alignItems: 'center' }}>
                    <select name="source" defaultValue={f.source} aria-label={`Suivi et ventes du frigo ${f.nom}`}>
                      <option value="winems">WineMS</option>
                      <option value="quidvinum">Quid Vinum</option>
                    </select>
                    <button className="btn fantome petit">Enregistrer</button>
                  </FormulaireAdmin>
                </td>
              </tr>))}</tbody>
          </table></div>
          <p className="petit" style={{ margin: 0 }}><b>Suivi et ventes :</b> avec « Quid Vinum », les bouteilles du frigo viennent du relevé Centiloc et des tags associés ici, et WineMS n’est plus lu pour ce frigo. Le passage est refusé tant qu’une bouteille présente n’est pas vue par Centiloc avec un vin associé. On peut revenir à WineMS.</p>
        </section>)}
      {!blocs.length && <p className="discret">Aucun frigo relié et aucun tag présent chez Centiloc.</p>}
      {blocs.map((b) => {
        const [etat, couleur] = b.plaque ? ETAT_PLAQUE[b.plaque.etat] ?? [b.plaque.etat, '#9C9491'] : ['Plaque introuvable chez Centiloc', '#9C9491'];
        return (
          <section key={b.frigoId ?? b.plaqueSn} className="carte-bo pile" style={{ gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>{b.restaurant ? `${b.restaurant} · ${b.frigo}` : `${b.frigo} (inconnue de Quid Vinum)`}</h2>
              <b style={{ color: b.ecarts ? '#B3261E' : '#2E9E5B' }}>{b.ecarts ? `${b.ecarts} ${b.ecarts > 1 ? 'écarts' : 'écart'}` : 'Aucun écart'}</b>
            </div>
            <p className="petit" style={{ margin: 0 }}>
              Plaque {b.plaqueSn ?? '—'} : <b style={{ color: couleur }}>{etat}</b>
              {b.plaque && <> · dernier mouvement {quand(b.plaque.dernierEvenement)} · dernière connexion {quand(b.plaque.derniereConnexion)}</>}
              {b.frigoId && <> · dans WineMS : <b>{b.cycle == null ? 'cycle inconnu' : CYCLE[b.cycle] ?? `cycle ${b.cycle}`}</b></>}
            </p>
            {b.frigoId && b.cycle != null && b.cycle !== 0 && (
              <p className="petit" style={{ margin: 0, color: '#B3261E' }}>Ce frigo n’est pas « en service » : Quid Vinum ne retire aucune bouteille sortie tant que ce statut n’est pas corrigé.</p>)}
            <div className="tableau"><table>
              <thead><tr><th>Vin</th><th>Lien au scan</th><th>Tag</th><th>Centiloc</th><th>Dernier mouvement</th><th>Quid Vinum</th><th>Écart</th></tr></thead>
              <tbody>{b.lignes.map((l) => (
                <tr key={l.tag} style={l.ecart ? { background: '#FBEBEB' } : undefined}>
                  <td>{l.vin ? `${l.vin}${l.millesime ? ` ${l.millesime}` : ''}` : <span className="discret">Inconnu</span>}</td>
                  {/* En deuxième colonne : visible sans faire défiler le tableau, même sur téléphone. */}
                  <td className="petit">
                    {lienVersQuidVinum(l.lien, l.tag)
                      ? <FormulaireAdmin action={remettreLienTag.bind(null, l.tag)} className="ligne-actions" style={{ alignItems: 'center' }}><b style={{ color: '#2E9E5B' }}>Quid Vinum</b><button className="btn fantome petit">Remettre l’ancien</button></FormulaireAdmin>
                      : <FormulaireAdmin action={lierTagAQuidVinum.bind(null, l.tag)} className="ligne-actions" style={{ alignItems: 'center' }}><span className="discret" title={l.lien ?? ''}>{l.lien ? domaine(l.lien) : 'Aucun'}</span><button className="btn fantome petit">Lier à Quid Vinum</button></FormulaireAdmin>}
                  </td>
                  <td className="petit discret">{l.tag}</td>
                  <td>{l.centiloc ? ETAT_TAG[l.centiloc] ?? l.centiloc : '—'}</td>
                  <td className="petit">{quand(l.dernierMouvement)}</td>
                  <td>{l.ici === 'presente' ? 'Présente' : l.ici === 'absente' ? `Absente depuis ${quand(l.absenteDepuis)}` : '—'}</td>
                  <td className="petit">{l.ecart ? <b>{ECART[l.ecart]}</b> : ''}</td>
                </tr>))}</tbody>
            </table></div>
          </section>);
      })}
      <section className="carte-bo pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>Journal des écarts</h2>
        <p className="petit" style={{ margin: 0 }}>Les écarts en cours, puis ceux des 14 derniers jours. Un écart de quelques minutes est normal : WineMS est relu toutes les 3 minutes, Centiloc toutes les minutes. Un écart de plus de {SEUIL_MINUTES} minutes est à expliquer.</p>
        {!journal.length && <p className="discret" style={{ margin: 0 }}>Aucun écart enregistré.</p>}
        {journal.length > 0 && (
          <div className="tableau"><table>
            <thead><tr><th>Bouteille</th><th>Écart</th><th>Début</th><th>Fin</th><th>Durée</th></tr></thead>
            <tbody>{[...ouverts, ...fermes].map((e) => (
              <tr key={e.id} style={!e.fin ? { background: '#FBEBEB' } : undefined}>
                <td>{e.libelle || <span className="discret">{e.tag}</span>}</td>
                <td className="petit">{ECART[e.nature as NonNullable<Ecart>] ?? e.nature}</td>
                <td className="petit">{quand(e.debut)}</td>
                <td className="petit">{e.fin ? quand(e.fin) : <b>En cours</b>}</td>
                <td className="petit">{e.minutes >= SEUIL_MINUTES ? <b style={{ color: '#B3261E' }}>{duree(e.minutes)}</b> : duree(e.minutes)}</td>
              </tr>))}</tbody>
          </table></div>)}
      </section>
    </>
  );
}
