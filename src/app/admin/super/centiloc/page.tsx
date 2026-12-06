// Contrôle Centiloc (super-admin) : pour chaque frigo, ce que la plaque Centiloc voit à l'instant (tag présent ou sorti,
// dernier mouvement) à côté de ce que Quid Vinum a retenu de WineMS. Lecture seule : rien n'est modifié, ni ici ni chez Centiloc.
import { Entete } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { centilocConfigure, lirePlaques, lireTags, reglagesCentiloc, type PlaqueCentiloc, type TagCentiloc } from '@/lib/centiloc/client';
import { comparer, type BouteilleQV, type Ecart } from '@/lib/centiloc/controle';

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

export default async function ControleCentiloc() {
  await exigerAdmin();
  const titre = <Entete titre="Contrôle Centiloc" texte="Ce que les plaques Centiloc voient à l’instant, à côté de ce que Quid Vinum a retenu de WineMS. Les écarts sont en tête de chaque frigo. Lecture seule." />;
  if (!centilocConfigure()) {
    return (<>{titre}<section className="carte-bo pile"><p style={{ margin: 0 }}><b>L’accès à Centiloc n’est pas encore réglé.</b></p>
      <p className="petit" style={{ margin: 0 }}>Ajoutez dans Coolify les variables CENTILOC_URL, CENTILOC_PORT, CENTILOC_AUTH_URL, CENTILOC_USERNAME et CENTILOC_PASSWORD (les mêmes valeurs que dans WineMS), puis redéployez.</p></section></>);
  }
  let tags: TagCentiloc[], plaques: PlaqueCentiloc[];
  try {
    const r = reglagesCentiloc()!;
    [tags, plaques] = await Promise.all([lireTags(r), lirePlaques(r)]);
  } catch (e) {
    return (<>{titre}<section className="carte-bo pile"><p style={{ margin: 0 }}><b>Centiloc n’a pas pu être lu.</b></p><p className="petit" style={{ margin: 0 }}>{(e as Error).message}</p></section></>);
  }
  const bouteilles = await requete<BouteilleQV>(
    `select fb.id, fb.frigo_id, f.nom as frigo, r.nom as restaurant, f.cycle, f.statut, coalesce(dv.libelle, fb.nom) as vin, fb.millesime, fb.absente_depuis::text
       from frigo_bouteille fb join frigo f on f.id = fb.frigo_id join restaurant r on r.id = fb.restaurant_id
       left join distributeur_vin dv on dv.id = fb.distributeur_vin_id`);
  const blocs = comparer(tags, plaques, bouteilles);
  const ecarts = blocs.reduce((n, b) => n + b.ecarts, 0);
  return (
    <>
      {titre}
      <section className="stats">
        <div className="stat"><span className="chiffre">{ecarts}</span><span>{ecarts > 1 ? 'écarts' : 'écart'}</span></div>
        <div className="stat"><span className="chiffre">{tags.filter((t) => t.etat === 'IN').length}</span><span>tags présents pour Centiloc</span></div>
        <div className="stat"><span className="chiffre">{bouteilles.filter((b) => !b.absente_depuis).length}</span><span>bouteilles présentes dans Quid Vinum</span></div>
      </section>
      <p className="petit discret">Lu chez Centiloc le {quand(new Date().toISOString())}. Rechargez la page pour relire.</p>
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
              <p className="petit" style={{ margin: 0, color: '#B3261E' }}>Ce frigo n’est pas « en service » dans WineMS : Quid Vinum ne retire aucune bouteille sortie tant que ce statut n’est pas corrigé.</p>)}
            <div className="tableau"><table>
              <thead><tr><th>Vin</th><th>Tag</th><th>Centiloc</th><th>Dernier mouvement</th><th>Quid Vinum</th><th>Écart</th></tr></thead>
              <tbody>{b.lignes.map((l) => (
                <tr key={l.tag} style={l.ecart ? { background: '#FBEBEB' } : undefined}>
                  <td>{l.vin ? `${l.vin}${l.millesime ? ` ${l.millesime}` : ''}` : <span className="discret">Inconnu</span>}</td>
                  <td className="petit discret">{l.tag}</td>
                  <td>{l.centiloc ? ETAT_TAG[l.centiloc] ?? l.centiloc : '—'}</td>
                  <td className="petit">{quand(l.dernierMouvement)}</td>
                  <td>{l.ici === 'presente' ? 'Présente' : l.ici === 'absente' ? `Absente depuis ${quand(l.absenteDepuis)}` : '—'}</td>
                  <td className="petit">{l.ecart ? <b>{ECART[l.ecart]}</b> : ''}</td>
                </tr>))}</tbody>
            </table></div>
          </section>);
      })}
    </>
  );
}
