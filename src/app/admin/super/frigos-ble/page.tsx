// Super-admin — frigos Bluetooth : les boîtiers (Raspberry Pi) et leur dernier relevé, les réglages de détection de chaque
// frigo, l'appairage des beacons (MOKO M1) aux vins du catalogue LVQNEP, et l'état de chaque beacon (signal, pile, position
// de la bouteille dans le frigo d'après l'accéléromètre du beacon).
import { Entete } from '@/components/admin/Ui';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { FormulaireResultat } from '@/components/admin/FormulaireResultat';
import { BoutonSupprimer } from '@/components/admin/BoutonSupprimer';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { vinsDuFrigo } from '@/lib/centiloc/appairage';
import { dansLeFrigo, macLisible, pourcentagePile } from '@/lib/frigos/ble';
import Link from 'next/link';
import { appairer, choisirReference, creerBoitier, deplacerBoitier, liberer, marquerVerifiee, reglerDetection, renouvelerJeton, supprimerBoitier } from '../frigos-ble-actions';

export const dynamic = 'force-dynamic';

const quandCourt = (iso: string) => new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const quand = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const ilYa = (iso: string | null) => {
  if (!iso) return 'jamais';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `il y a ${s} s` : s < 3600 ? `il y a ${Math.round(s / 60)} min` : `il y a ${Math.round(s / 3600)} h`;
};
/** Un boîtier est « en ligne » s'il a envoyé un relevé dans les 2 dernières minutes (il en envoie un toutes les 30 secondes). */
const enLigne = (iso: string | null) => Boolean(iso && Date.now() - new Date(iso).getTime() < 120_000);

/** Tri et filtres du tableau des beacons (dans l'adresse de la page : ?tri=pile&sens=desc&frigo=…&vin=…&etat=…). */
type Filtres = { tri?: string; sens?: string; frigo?: string; vin?: string; etat?: string };
const ETATS: Record<string, string> = {
  producteur: 'Au chai', 'en-route': 'En transit', entrepot: 'En stock à l’entrepôt', frigo: 'Présente', posee: 'Présente et posée', rangement: 'Présente, pas encore posée', faible: 'Signal faible', sortie: 'Sortie',
  'pas-vue': 'Pas encore vue', libre: 'Libre', reference: 'Référence du frigo', verifier: '⚠ À vérifier',
};
const COLONNES: [string, string][] = [['vin', 'Bouteille'], ['frigo', 'Frigo'], ['etat', 'État'], ['position', 'Position'],
  ['mouvement', 'Dernier mouvement'], ['temp', 'Temp. (puce)'], ['signal', 'Signal (lissé)'], ['pile', 'Pile'], ['entendu', 'Entendu']];

export default async function FrigosBle({ searchParams }: { searchParams: Promise<Filtres> }) {
  await exigerAdmin();
  const filtres = await searchParams;
  const [boitiers, frigos, restaurants, beacons, vins, entrepots] = await Promise.all([
    requete<{ id: string; nom: string; frigo_id: string | null; frigo: string | null; restaurant: string | null; distributeur_id: string | null; entrepot: string | null;
      vu_le: string | null; version: string | null; beacons_vus: number | null; beacons_15min: number }>(
      `select b.id, b.nom, b.frigo_id, f.nom as frigo, r.nom as restaurant, b.distributeur_id, d.nom as entrepot, b.vu_le::text, b.version, b.beacons_vus,
              (select count(*)::int from beacon_ble x where x.vu_par = b.id and x.vu_le > now() - interval '15 minutes') as beacons_15min
         from boitier_ble b left join frigo f on f.id = b.frigo_id left join restaurant r on r.id = f.restaurant_id
         left join distributeur d on d.id = b.distributeur_id order by r.nom, f.nom, b.nom`),
    requete<{ id: string; nom: string; restaurant: string; source: string; seuil: number; delai: number; ble: boolean }>(
      `select f.id, f.nom, r.nom as restaurant, f.source, f.ble_seuil_rssi as seuil, f.ble_delai_sortie_s as delai,
              exists (select 1 from boitier_ble b where b.frigo_id = f.id) as ble
         from frigo f join restaurant r on r.id = f.restaurant_id order by r.nom, f.nom`),
    requete<{ id: string; nom: string }>(`select id, nom from restaurant order by nom`),
    requete<{ mac: string; vin: string | null; millesime: number | null; frigo_id: string | null; frigo: string | null; fort_le: string | null; vu_le: string | null;
      rssi: number | null; rssi_lisse: number | null; batterie_mv: number | null; present: boolean | null; absente_depuis: string | null; delai: number | null;
      orientation: string | null; orientation_angle: number | null; orientation_depuis: string | null; bouge_le: string | null; bouge_detail: string | null;
      temp_c: number | null; entrepot: string | null; arrivee_le: string | null; posee_le: string | null; alerte_le: string | null; alerte_detail: string | null; alertes_nb: number; verifie_le: string | null; reference: string | null; producteur: string | null; en_route: string | null }>(
      `select b.mac, coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle) as vin, b.millesime, b.frigo_id, r.nom || ' · ' || f.nom as frigo, b.fort_le::text, b.vu_le::text, b.rssi, b.rssi_lisse, b.batterie_mv,
              b.orientation, b.orientation_angle, b.orientation_depuis::text, b.bouge_le::text, b.bouge_detail,
              b.temp_c::float8 as temp_c, de.nom as entrepot, b.arrivee_le::text, b.posee_le::text, b.alerte_le::text, b.alerte_detail, b.alertes_nb, b.verifie_le::text, rr.nom || ' · ' || rf.nom as reference,
              fb.id is not null as present, fb.absente_depuis::text, f.ble_delai_sortie_s as delai,
              pp.nom as producteur, (select coalesce(er.nom, 'l''entrepôt de ' || ed.nom) from envoi_bouteille eb join envoi e on e.id = eb.envoi_id join distributeur ed on ed.id = e.distributeur_id
                 left join restaurant er on er.id = e.restaurant_id where eb.bouteille_id = b.bouteille_id and eb.recue_le is null limit 1) as en_route
         from beacon_ble b left join distributeur_vin dv on dv.id = b.distributeur_vin_id left join cuvee cv on cv.id = dv.cuvee_id left join frigo f on f.id = b.frigo_id
         left join restaurant r on r.id = f.restaurant_id left join frigo_bouteille fb on fb.id = b.bouteille_id
         left join frigo rf on rf.id = b.reference_frigo_id left join restaurant rr on rr.id = rf.restaurant_id
         left join distributeur de on de.id = b.entrepot_id
         left join beacon_bouteille bb on bb.id = b.bouteille_id and bb.fin_le is null left join producteur pp on pp.id = bb.producteur_id
        order by (b.distributeur_vin_id is null), r.nom, f.nom, 2, b.mac`),
    vinsDuFrigo(requete),
    // Entrepôts : ceux des distributeurs (la cave de LVQNEP), pour y installer un boîtier sans frigo.
    requete<{ id: string; nom: string }>(`select id, nom from distributeur order by nom`),
  ]);
  // Choix du lieu d'un boîtier (création et déplacement) : mêmes options.
  const optionsLieu = (avecNouveau: boolean) => <>
    {avecNouveau && <option value="nouveau">Nouveau frigo…</option>}
    {entrepots.map((d) => <option key={d.id} value={`entrepot:${d.id}`}>Entrepôt de {d.nom} (historique seulement)</option>)}
    <option value="aucun">Aucun : chez le vigneron ou en transport (historique seulement)</option>
    {frigos.map((f) => <option key={f.id} value={f.id}>{f.restaurant} · {f.nom}{f.source === 'winems' ? ' (WineMS)' : ''}</option>)}
  </>;
  const frigosBle = frigos.filter((f) => f.ble);
  // Bouteilles sorties (vendues, libérées) : leur fiche garde leur historique de température et de mouvements.
  const sorties = await requete<{ id: string; libelle: string | null; millesime: number | null; appaire_le: string; fin_le: string; fin_motif: string | null }>(
    `select bb.id, coalesce(coalesce(case when cv.statut::text <> 'retire' then cv.nom end, dv.libelle), bb.libelle) as libelle, bb.millesime, bb.appaire_le::text, bb.fin_le::text, bb.fin_motif
       from beacon_bouteille bb left join distributeur_vin dv on dv.id = bb.distributeur_vin_id left join cuvee cv on cv.id = dv.cuvee_id
      where bb.fin_le is not null order by bb.fin_le desc limit 100`);
  // Entrepôts équipés d'un boîtier : on y appaire des bouteilles en stock (sans frigo de destination).
  const entrepotsBle = entrepots.filter((d) => boitiers.some((b) => b.distributeur_id === d.id));
  /**
   * Alerte « manipulée sans sortir » : mouvement ou hausse de température dans le frigo, et la bouteille y est encore
   * entendue 5 minutes plus tard (une bouteille vendue, elle, sort). Balise peut-être détachée et mise sur une autre bouteille.
   */
  const aVerifier = (b: (typeof beacons)[number]) => Boolean(b.alerte_le && b.present && !b.absente_depuis && b.fort_le
    && (!b.verifie_le || b.verifie_le < b.alerte_le) && new Date(b.fort_le).getTime() - new Date(b.alerte_le).getTime() >= 300_000);
  const alertes = beacons.filter(aVerifier);
  // Piles faibles : sous ce pourcentage, la balise est à retirer du circuit et sa pile à changer.
  const SEUIL_PILE = 20;
  const pileFaible = (b: (typeof beacons)[number]) => b.batterie_mv != null && (pourcentagePile(b.batterie_mv) ?? 0) < SEUIL_PILE;
  const pilesFaibles = beacons.filter(pileFaible).sort((x, y) => (x.batterie_mv ?? 0) - (y.batterie_mv ?? 0));
  const etat = (b: (typeof beacons)[number]) => {
    if (b.reference) return <span>Référence du frigo</span>;
    if (!b.vin) return <span className="discret">Libre</span>;
    if (b.entrepot) return <><b style={{ color: '#2E9E5B' }}>En stock</b><div className="petit discret">entrepôt de {b.entrepot}</div></>;
    if (!b.frigo_id && b.en_route) return <><b style={{ color: '#B26A00' }}>En transit</b><div className="petit discret">vers {b.en_route}</div></>;
    if (!b.frigo_id && b.producteur) return <><b>Au chai</b><div className="petit discret">{b.producteur}, pas encore envoyée</div></>;
    if (!b.present) return <span className="discret">Pas encore vue dans le frigo</span>;
    if (b.absente_depuis) return <b style={{ color: '#B3261E' }}>Sortie {ilYa(b.absente_depuis)}</b>;
    if (!dansLeFrigo(b.fort_le ? new Date(b.fort_le) : null, new Date(), b.delai ?? 300)) return <b style={{ color: '#B26A00' }}>Signal faible…</b>;
    return <b style={{ color: '#2E9E5B' }}>Présente</b>;
  };
  // État de chaque beacon en un code, pour le tri et les filtres (même ordre que l'affichage de la colonne « État »).
  const codeEtat = (b: (typeof beacons)[number]) => {
    if (b.reference) return 'reference';
    if (!b.vin) return 'libre';
    if (b.entrepot) return 'entrepot';
    if (!b.frigo_id && b.en_route) return 'en-route';
    if (!b.frigo_id && b.producteur) return 'producteur';
    if (!b.present) return 'pas-vue';
    if (b.absente_depuis) return 'sortie';
    if (!dansLeFrigo(b.fort_le ? new Date(b.fort_le) : null, new Date(), b.delai ?? 300)) return 'faible';
    return b.posee_le ? 'posee' : 'rangement';
  };
  const ORDRE_ETAT = ['producteur', 'en-route', 'entrepot', 'posee', 'rangement', 'faible', 'sortie', 'pas-vue', 'reference', 'libre'];
  const garde = (b: (typeof beacons)[number]) => {
    if (filtres.frigo && (b.frigo_id ?? 'aucun') !== filtres.frigo) return false;
    if (filtres.vin && (b.vin ?? '') !== filtres.vin) return false;
    const e = codeEtat(b);
    if (filtres.etat === 'frigo') return e === 'posee' || e === 'rangement';
    if (filtres.etat === 'verifier') return aVerifier(b);
    return !filtres.etat || e === filtres.etat;
  };
  const cle = (b: (typeof beacons)[number]): string | number | null => {
    const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
    switch (filtres.tri) {
      case 'vin': return b.vin ? `${b.vin} ${b.millesime ?? ''}`.toLowerCase() : null;
      case 'frigo': return (b.frigo ?? (b.entrepot ? `entrepôt ${b.entrepot}` : null))?.toLowerCase() ?? null;
      case 'etat': return ORDRE_ETAT.indexOf(codeEtat(b)) - (aVerifier(b) ? 0.5 : 0);
      case 'position': return b.orientation ?? null;
      case 'mouvement': return t(b.bouge_le);
      case 'temp': return b.temp_c;
      case 'signal': return b.rssi_lisse;
      case 'pile': return b.batterie_mv;
      case 'entendu': return t(b.vu_le);
      default: return null;
    }
  };
  const sens = filtres.sens === 'desc' ? -1 : 1;
  const affiches = beacons.filter(garde);
  if (filtres.tri && COLONNES.some(([k]) => k === filtres.tri))
    affiches.sort((a, b) => {
      const ka = cle(a), kb = cle(b);
      if (ka == null && kb == null) return 0;
      if (ka == null) return 1; // sans valeur : toujours en bas
      if (kb == null) return -1;
      return (typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb), 'fr')) * sens;
    });
  const lien = (changes: Filtres) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filtres, ...changes })) if (v) p.set(k, v);
    const q = p.toString();
    return `/admin/super/frigos-ble${q ? `?${q}` : ''}#beacons`;
  };
  const frigosDesBeacons = [...new Map(beacons.filter((b) => b.frigo_id).map((b) => [b.frigo_id!, b.frigo ?? b.frigo_id!])).entries()];
  const vinsDesBeacons = [...new Set(beacons.map((b) => b.vin).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, 'fr'));
  const filtre = Boolean(filtres.frigo || filtres.vin || filtres.etat);
  // Position de la bouteille : seulement tant que son beacon est dans le frigo (mesurée dans le frigo, ignorée ailleurs).
  const position = (b: (typeof beacons)[number]) => {
    // En stock à l'entrepôt : la dernière position mesurée, si le beacon a été entendu dans l'heure.
    const entendue = b.entrepot ? Boolean(b.vu_le) && Date.now() - new Date(b.vu_le!).getTime() < 3_600_000 : dansLeFrigo(b.fort_le ? new Date(b.fort_le) : null, new Date(), b.delai ?? 300);
    if (!b.orientation || !entendue) return <span className="discret">—</span>;
    const libelle = b.orientation === 'horizontale' ? 'Horizontale' : b.orientation === 'verticale' ? 'Verticale' : `Inclinée (${b.orientation_angle ?? '?'}°)`;
    return <><b>{libelle}</b><div className="petit discret">depuis {quand(b.orientation_depuis)}</div></>;
  };
  // Dernier mouvement dans le frigo : position changée d'au moins 15°, ou bouteille manipulée (écart d'au moins 0,2 g).
  const bougee = (b: (typeof beacons)[number]) => {
    if (!b.bouge_le) return <span className="discret">—</span>;
    const recent = Date.now() - new Date(b.bouge_le).getTime() < 3_600_000;
    return <><b style={{ color: recent ? '#B26A00' : undefined }}>{ilYa(b.bouge_le)}</b><div className="petit discret">{quand(b.bouge_le)} · {b.bouge_detail}</div></>;
  };
  return (
    <>
      <Entete titre="Frigos Bluetooth" texte="Un Raspberry Pi par frigo, son lecteur Bluetooth à l’intérieur, écoute les beacons collés sous les bouteilles et envoie ce qu’il entend toutes les 30 secondes. Une bouteille est « dans le frigo » tant que son beacon est entendu au-dessus du seuil ; sous le seuil depuis le délai de sortie, elle est notée sortie, puis vendue 30 minutes plus tard, comme dans les autres frigos." />

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Boîtiers (Raspberry Pi)</h2>
        {!boitiers.length && <p className="discret" style={{ margin: 0 }}>Aucun boîtier pour l’instant.</p>}
        {boitiers.length > 0 && (
          <div className="tableau"><table>
            <thead><tr><th>Boîtier</th><th>Lieu</th><th>Dernier relevé</th><th>Beacons entendus</th><th>Version</th><th /></tr></thead>
            <tbody>{boitiers.map((b) => (
              <tr key={b.id}>
                <td><b>{b.nom}</b><div className="petit discret">{b.id}</div></td>
                <td>{b.frigo ? `${b.restaurant} · ${b.frigo}` : b.entrepot ? <>Entrepôt de {b.entrepot}<div className="petit discret">historique seulement</div></>
                  : <span className="discret">Aucun (historique seulement)</span>}</td>
                <td><b style={{ color: enLigne(b.vu_le) ? '#2E9E5B' : '#B3261E' }}>{enLigne(b.vu_le) ? 'En ligne' : 'Hors ligne'}</b><div className="petit">{quand(b.vu_le)}</div></td>
                <td>{/* Un relevé (30 s) n'entend pas toujours tous les beacons faibles : on montre aussi ceux entendus sur 15 min. */}
                  <b>{b.beacons_15min}</b> <span className="petit discret">en 15 min</span>
                  <div className="petit discret">{b.beacons_vus ?? '—'} au dernier relevé</div></td>
                <td className="petit">{b.version ?? '—'}</td>
                <td className="droite"><div className="pile" style={{ gap: 6, alignItems: 'flex-end' }}>
                  {/* Déplacer le boîtier : autre lieu, même jeton (rien à changer sur le Pi). */}
                  <details><summary className="petit" style={{ cursor: 'pointer' }}>Déplacer</summary>
                    <FormulaireResultat action={deplacerBoitier.bind(null, b.id)} className="pile" style={{ gap: 6, alignItems: 'flex-end', maxWidth: 420, marginTop: 6 }}>
                      <select name="frigo" aria-label="Nouveau lieu" defaultValue={b.frigo_id ?? (b.distributeur_id ? `entrepot:${b.distributeur_id}` : 'aucun')}>{optionsLieu(false)}</select>
                      <input name="nom" aria-label="Nom du boîtier" defaultValue={b.nom} maxLength={60} />
                      <span className="petit discret" style={{ textAlign: 'right' }}>Libérez d’abord les bouteilles de l’ancien frigo.</span>
                      <button className="btn petit">Déplacer</button>
                    </FormulaireResultat>
                  </details>
                  <FormulaireResultat action={renouvelerJeton.bind(null, b.id)} className="pile" style={{ gap: 6, alignItems: 'flex-end', maxWidth: 420 }}><button className="btn fantome petit">Nouveau jeton</button></FormulaireResultat>
                  <BoutonSupprimer action={supprimerBoitier.bind(null, b.id)} libelle="Supprimer" className="btn fantome petit" question={`Supprimer le boîtier « ${b.nom} » ? Son jeton ne marchera plus.`} />
                </div></td>
              </tr>))}</tbody>
          </table></div>)}
        <FormulaireResultat action={creerBoitier} className="pile" style={{ gap: 8, borderTop: '1px solid var(--ligne)', paddingTop: 12 }}>
          <b>Ajouter un boîtier</b>
          <div className="ligne-actions" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div className="champ"><label htmlFor="b-nom">Nom</label><input id="b-nom" name="nom" placeholder="frigo-pi-1" maxLength={60} /></div>
            <div className="champ"><label htmlFor="b-frigo">Lieu</label>
              <select id="b-frigo" name="frigo" defaultValue="nouveau">{optionsLieu(true)}</select></div>
            <div className="champ"><label htmlFor="b-resto">Restaurant (nouveau frigo)</label>
              <select id="b-resto" name="restaurant" defaultValue=""><option value="" disabled>Choisir…</option>{restaurants.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select></div>
            <div className="champ"><label htmlFor="b-fnom">Nom du nouveau frigo</label><input id="b-fnom" name="frigo_nom" placeholder="Frigo de la salle" maxLength={60} /></div>
            <button className="btn petit">Créer le boîtier</button>
          </div>
          <span className="petit discret">Le jeton du boîtier s’affiche une seule fois, après la création : copiez-le dans les réglages du Pi.</span>
        </FormulaireResultat>
      </section>

      {frigosBle.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Réglages de détection</h2>
          <p className="petit" style={{ margin: 0 }}>Étalonnage (lecteur USB dans le frigo, beacon MOKO M1 à 0 dBm) : de -54 à -57 dBm dans le frigo porte fermée, de -85 à -88 juste devant. Seuil conseillé : -75. Beacons réglés sur une émission toutes les 10 secondes (trame TLM seule, 0 dBm) : délai de sortie de 300 secondes.</p>
          <div className="tableau"><table>
            <thead><tr><th>Frigo</th><th>Suivi</th><th>Seuil (dBm) et délai de sortie (s)</th></tr></thead>
            <tbody>{frigosBle.map((f) => (
              <tr key={f.id}>
                <td>{f.restaurant} · {f.nom}</td>
                <td>{f.source === 'quidvinum' ? 'Quid Vinum' : <span style={{ color: '#B3261E' }}>WineMS : les beacons sont relevés, mais les bouteilles restent celles de WineMS</span>}</td>
                <td><FormulaireAdmin action={reglerDetection.bind(null, f.id)} className="ligne-actions" style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
                  <input name="seuil" type="number" defaultValue={f.seuil} min={-110} max={-30} style={{ width: 80 }} aria-label={`Seuil du frigo ${f.nom}`} />
                  <input name="delai" type="number" defaultValue={f.delai} min={30} max={3600} style={{ width: 80 }} aria-label={`Délai de sortie du frigo ${f.nom}`} />
                  <button className="btn fantome petit">Enregistrer</button>
                </FormulaireAdmin></td>
              </tr>))}</tbody>
          </table></div>
          <FormulaireResultat action={choisirReference} className="pile" style={{ gap: 8, borderTop: '1px solid var(--ligne)', paddingTop: 12 }}>
            <b>Beacon de référence (température du frigo)</b>
            <span className="petit discret">Un beacon fixé dans le frigo, pas sur une bouteille : sa température est montrée dans l’historique des bouteilles, et si tout le frigo se réchauffe (porte ouverte), ce n’est pas pris pour une manipulation.</span>
            <div className="ligne-actions" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
              <div className="champ"><label htmlFor="r-mac">Beacon</label>
                <select id="r-mac" name="mac" required defaultValue=""><option value="" disabled>Choisir…</option>
                  {beacons.filter((b) => !b.vin).map((b) => <option key={b.mac} value={b.mac}>{macLisible(b.mac)}{b.reference ? ` (référence : ${b.reference})` : ''}</option>)}
                </select></div>
              <div className="champ"><label htmlFor="r-frigo">Frigo</label>
                <select id="r-frigo" name="frigo" defaultValue={frigosBle[0].id}>
                  {frigosBle.map((f) => <option key={f.id} value={f.id}>{f.restaurant} · {f.nom}</option>)}
                  <option value="aucun">Aucun (n’est plus une référence)</option>
                </select></div>
              <button className="btn petit">Enregistrer</button>
            </div>
          </FormulaireResultat>
        </section>)}

      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Appairer un beacon</h2>
        <p className="petit" style={{ margin: 0 }}>Collez le texte du QR code du beacon, ou tapez l’adresse de son étiquette (ex. 78500505AC6D), puis choisissez le vin et le frigo (la bouteille y apparaît dès que le Pi l’entend au-dessus du seuil) ou l’entrepôt (bouteille en stock). Aussi depuis l’app iPhone, en scannant le QR code.</p>
        {!frigosBle.length && !entrepotsBle.length ? <p className="discret" style={{ margin: 0 }}>Ajoutez d’abord un boîtier relié à un frigo ou à un entrepôt.</p> : (
          <FormulaireAdmin action={appairer} className="ligne-actions" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div className="champ"><label htmlFor="a-qr">Beacon (QR code ou adresse)</label><input id="a-qr" name="qr" required placeholder="78500505AC6D" maxLength={200} /></div>
            <div className="champ"><label htmlFor="a-vin">Vin</label>
              <select id="a-vin" name="vin" required defaultValue=""><option value="" disabled>Choisir…</option>
                {vins.flatMap((v) => v.lignes.map((l) => <option key={l.id} value={l.id}>{v.libelle}{l.millesime ? ` ${l.millesime}` : ''}{v.producteur ? ` — ${v.producteur}` : ''}</option>))}
              </select></div>
            <div className="champ"><label htmlFor="a-mil">Millésime</label><input id="a-mil" name="millesime" inputMode="numeric" placeholder="2020" maxLength={4} style={{ width: 90 }} /></div>
            <div className="champ"><label htmlFor="a-frigo">Frigo ou entrepôt</label>
              <select id="a-frigo" name="frigo" required defaultValue={entrepotsBle[0] ? `entrepot:${entrepotsBle[0].id}` : frigosBle[0]?.id}>
                {entrepotsBle.map((d) => <option key={d.id} value={`entrepot:${d.id}`}>Entrepôt de {d.nom} (en stock)</option>)}
                {frigosBle.map((f) => <option key={f.id} value={f.id}>{f.restaurant} · {f.nom}</option>)}
              </select></div>
            <button className="btn petit">Appairer</button>
          </FormulaireAdmin>)}
      </section>

      {alertes.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10, borderLeft: '4px solid #B3261E' }}>
          <h2 style={{ margin: 0 }}>⚠ À vérifier : manipulées sans sortir</h2>
          <p className="petit" style={{ margin: 0 }}>Bouteilles bougées ou réchauffées dans le frigo, puis restées dedans. Rangement par le personnel, ou balise détachée et recollée sur une autre bouteille : à vérifier sur place (balise bien sous la bonne bouteille, vin et millésime).</p>
          <div className="tableau"><table>
            <thead><tr><th>Bouteille</th><th>Frigo</th><th>Quand</th><th>Ce qui a été vu</th><th>Fois</th><th /></tr></thead>
            <tbody>{alertes.map((b) => (
              <tr key={b.mac}>
                <td><b>{b.vin}{b.millesime ? ` ${b.millesime}` : ''}</b></td>
                <td className="petit">{b.frigo ?? (b.entrepot ? `Entrepôt de ${b.entrepot}` : '—')}</td>
                <td>{ilYa(b.alerte_le)}<div className="petit discret">{quand(b.alerte_le)}</div></td>
                <td className="petit">{b.alerte_detail}</td>
                <td>{b.alertes_nb}</td>
                <td className="droite"><div className="pile" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <Link className="btn fantome petit" href={`/admin/super/frigos-ble/${b.mac}`}>Détail</Link>
                  <FormulaireAdmin action={marquerVerifiee.bind(null, b.mac)}><button className="btn petit">Vérifiée</button></FormulaireAdmin>
                </div></td>
              </tr>))}</tbody>
          </table></div>
        </section>)}

      {pilesFaibles.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10, borderLeft: '4px solid #B26A00' }}>
          <h2 style={{ margin: 0 }}>🔋 Piles faibles : {pilesFaibles.length} balise{pilesFaibles.length > 1 ? 's' : ''} sous {SEUIL_PILE} %</h2>
          <p className="petit" style={{ margin: 0 }}>À retirer du circuit quand la bouteille est finie, et à changer de pile avant de la réutiliser.</p>
          <div className="tableau"><table>
            <thead><tr><th>Bouteille</th><th>Où</th><th>Pile</th><th>Entendu</th><th /></tr></thead>
            <tbody>{pilesFaibles.map((b) => (
              <tr key={b.mac}>
                <td>{b.vin ? <b>{b.vin}{b.millesime ? ` ${b.millesime}` : ''}</b> : <span className="discret">Beacon libre · {macLisible(b.mac)}</span>}</td>
                <td className="petit">{b.frigo ?? (b.entrepot ? `Entrepôt de ${b.entrepot}` : b.producteur ? `Au chai · ${b.producteur}` : '—')}</td>
                <td><b style={{ color: '#B3261E' }}>≈ {pourcentagePile(b.batterie_mv!) ?? 0} %</b><div className="petit discret">{(b.batterie_mv! / 1000).toFixed(2).replace('.', ',')} V</div></td>
                <td className="petit">{ilYa(b.vu_le)}</td>
                <td className="droite"><Link className="btn fantome petit" href={`/admin/super/frigos-ble/${b.mac}`}>Détail</Link></td>
              </tr>))}</tbody>
          </table></div>
        </section>)}

      <section id="beacons" className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>Beacons</h2>
        {beacons.length > 0 && (
          // Filtres : frigo, vin, état (formulaire simple, le tri choisi est gardé).
          <form method="get" action="/admin/super/frigos-ble#beacons" className="ligne-actions" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            {filtres.tri && <input type="hidden" name="tri" value={filtres.tri} />}
            {filtres.sens && <input type="hidden" name="sens" value={filtres.sens} />}
            <div className="champ"><label htmlFor="f-frigo">Frigo</label>
              <select id="f-frigo" name="frigo" defaultValue={filtres.frigo ?? ''}>
                <option value="">Tous</option>
                {frigosDesBeacons.map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
                <option value="aucun">Aucun frigo</option>
              </select></div>
            <div className="champ"><label htmlFor="f-vin">Vin</label>
              <select id="f-vin" name="vin" defaultValue={filtres.vin ?? ''}>
                <option value="">Tous</option>
                {vinsDesBeacons.map((v) => <option key={v} value={v}>{v}</option>)}
              </select></div>
            <div className="champ"><label htmlFor="f-etat">État</label>
              <select id="f-etat" name="etat" defaultValue={filtres.etat ?? ''}>
                <option value="">Tous</option>
                {Object.entries(ETATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></div>
            <button className="btn petit">Filtrer</button>
            {filtre && <Link className="btn fantome petit" href={lien({ frigo: undefined, vin: undefined, etat: undefined })}>Tout afficher</Link>}
            <span className="petit discret" style={{ alignSelf: 'center' }}>{affiches.length} sur {beacons.length}</span>
          </form>)}
        {!beacons.length ? <p className="discret" style={{ margin: 0 }}>Aucun beacon entendu ni appairé pour l’instant.</p> : !affiches.length ? <p className="discret" style={{ margin: 0 }}>Aucun beacon ne correspond à ces filtres.</p> : (
          <div className="tableau"><table>
            <thead><tr>{COLONNES.map(([k, libelle]) => {
              // En-tête cliquable : tri croissant, puis décroissant au second clic.
              const actif = filtres.tri === k;
              return <th key={k} aria-sort={actif ? (sens === 1 ? 'ascending' : 'descending') : undefined}>
                <Link href={lien({ tri: k, sens: actif && sens === 1 ? 'desc' : 'asc' })} style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                  {libelle}{actif ? (sens === 1 ? ' ▲' : ' ▼') : ''}
                </Link></th>;
            })}<th /></tr></thead>
            <tbody>{affiches.map((b) => (
              <tr key={b.mac}>
                {/* Numéro du beacon : seulement dans le détail de la bouteille (bouton « Historique »). */}
                <td>{b.vin ? `${b.vin}${b.millesime ? ` ${b.millesime}` : ''}` : <span className="discret">{b.reference ? 'Beacon de référence' : 'Beacon libre'}</span>}</td>
                <td className="petit">{b.frigo ?? (b.entrepot ? `Entrepôt de ${b.entrepot}` : '—')}</td>
                <td>{etat(b)}{aVerifier(b) && <div className="petit"><b style={{ color: '#B3261E' }}>⚠ À vérifier</b> : manipulée sans sortir</div>}</td>
                <td>{position(b)}</td>
                <td>{bougee(b)}</td>
                <td>{b.temp_c != null ? `${b.temp_c.toFixed(1).replace('.', ',')} °C` : '—'}</td>
                <td>{b.rssi_lisse != null ? `${b.rssi_lisse} dBm` : '—'}<div className="petit discret">dernier : {b.rssi ?? '—'}</div></td>
                <td>{b.batterie_mv ? (() => {
                  const pct = pourcentagePile(b.batterie_mv) ?? 0;
                  // Pile faible (sous SEUIL_PILE) : à changer.
                  return <><b style={{ color: pct < SEUIL_PILE ? '#B3261E' : undefined }}>{pct < SEUIL_PILE ? '⚠ ' : ''}≈ {pct} %</b>
                    <div className="petit discret">{(b.batterie_mv / 1000).toFixed(2).replace('.', ',')} V{pct < SEUIL_PILE ? ' · à changer' : ''}</div></>;
                })() : '—'}</td>
                <td className="petit">{ilYa(b.vu_le)}</td>
                <td className="droite"><div className="pile" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <Link className="btn fantome petit" href={`/admin/super/frigos-ble/${b.mac}`}>Détail</Link>
                  {b.vin && <FormulaireAdmin action={liberer.bind(null, b.mac)}><button className="btn fantome petit">Libérer</button></FormulaireAdmin>}
                </div></td>
              </tr>))}</tbody>
          </table></div>)}
      </section>

      {sorties.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Bouteilles sorties</h2>
          <p className="petit discret" style={{ margin: 0 }}>Les 100 dernières bouteilles vendues ou libérées : leur historique (températures, mouvements, lieux) reste consultable.</p>
          <div className="tableau"><table>
            <thead><tr><th>Bouteille</th><th>Appairée</th><th>Sortie</th><th></th></tr></thead>
            <tbody>{sorties.map((p) => (
              <tr key={p.id}>
                <td>{p.libelle ?? 'Vin inconnu'}{p.millesime ? ` ${p.millesime}` : ''}</td>
                <td className="petit">{quandCourt(p.appaire_le)}</td>
                <td className="petit">{quandCourt(p.fin_le)}{p.fin_motif ? ` · ${p.fin_motif}` : ''}</td>
                <td><Link className="btn fantome petit" href={`/admin/super/frigos-ble/bouteille/${encodeURIComponent(p.id)}`}>Historique</Link></td>
              </tr>))}</tbody>
          </table></div>
        </section>)}
    </>
  );
}
