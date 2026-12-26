// Page d'un restaurant (super-admin, en cliquant sur sa carte) : tous ses réglages de super-admin — statut, mise en place,
// carte et accords (préparation), producteurs à valider, distributeurs (et verrou sur un seul distributeur Quid Vinum), suppression.
import { lireFrigosWineMS } from '@/lib/frigos/winems-donnees';
import { winemsConfigure } from '@/lib/frigos/winems';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { changerGestionCave, changerStatutRestaurant, envoyerCarteComplete, relierWineMS, relancerPreparation, supprimerRestaurant, verrouillerDistributeurQv, voirCommeRestaurant } from '../../actions';
import { BoutonConfirmation } from '@/components/admin/BoutonConfirmation';
import { CopierLien } from '@/components/admin/CopierLien';
import { etapesRestaurant } from '../../../[resto]/etapes';
import { getRestaurantBO, getResume } from '@/lib/admin/donnees';
import { restaurantsSuper } from '@/lib/super/donnees';
import { adresseApp } from '@/lib/admin/qr';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { FormulaireVerrou } from '@/components/admin/FormulaireVerrou';
import { enregistrerPrixFrigoRestaurant, enregistrerRemiseLvqnep } from '../../frigos-actions';
import { Entete, Etat, Message } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { getFournisseurs } from '@/lib/admin/stocks';
import { vinsSurCarteParDistributeur } from '@/lib/distributeurs/donnees';
import { requete } from '@/lib/db';

const STATUTS: Record<string, [string, 'ok' | 'propose' | 'defaut']> = {
  mise_en_place: ['Mise en place', 'propose'], en_service: ['En service', 'ok'], suspendu: ['Suspendu', 'defaut'],
};

export default async function ConfigurationRestaurant({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erreur?: string; lien?: string }> }) {
  await exigerAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [[lien], frigosWineMS] = await Promise.all([
    requete<{ client: string | null }>('select winems_client_id as client from restaurant where id = $1', [id]),
    requete<{ id: string; nom: string; statut: number | null; cycle: number | null; temperature: number | null; synchro_le: string; bouteilles: number }>(
      `select f.id, f.nom, f.statut, f.cycle, f.temperature::float8 as temperature, f.synchro_le::text, (select count(*)::int from frigo_bouteille b where b.frigo_id = f.id and b.absente_depuis is null) as bouteilles
         from frigo f where f.restaurant_id = $1 order by f.nom`, [id]),
  ]);
  // Clients WineMS lus en direct, pour les choisir par leur nom (l'application WineMS n'affiche pas leur numéro).
  let clientsWineMS: { id: string; nom: string }[] | null = null;
  let erreurWineMS: string | null = null;
  if (winemsConfigure()) {
    try {
      clientsWineMS = (await lireFrigosWineMS(process.env.WINEMS_API_URL!.trim(), process.env.WINEMS_API_KEY!.trim()))
        .map((c) => ({ id: String(c.id), nom: c.nom })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    } catch (e) { erreurWineMS = (e as Error).message; }
  }
  const winems = { client: lien?.client ?? null, frigos: frigosWineMS };
  // Prix des vins du frigo pour ce restaurant (avant : dans la fiche du distributeur LVQNEP) : les vins de LVQNEP proposés en
  // frigo, ceux qui sont dans son frigo, et ceux qui ont déjà un prix convenu avec lui. Montré dès que le restaurant a un frigo.
  const vinsFrigo = frigosWineMS.length ? await requete<{ id: string; libelle: string; millesime: string | null; producteur: string | null; prix_achat: number | null;
    prix: number | null; prix_vente: number | null; bouteilles: number; propose: boolean }>(
    `select v.id, v.libelle, nullif(v.millesime, 'NM') as millesime, coalesce(p.nom, v.producteur_texte) as producteur, v.prix_achat::float8 as prix_achat,
            px.prix::float8 as prix, px.prix_vente::float8 as prix_vente, v.frigo as propose,
            (select count(*)::int from frigo_bouteille fb where fb.distributeur_vin_id = v.id and fb.restaurant_id = $1 and fb.absente_depuis is null) as bouteilles
       from distributeur_vin v join distributeur d on d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%'
       left join producteur p on p.id = v.producteur_id
       left join distributeur_vin_prix_restaurant px on px.distributeur_vin_id = v.id and px.restaurant_id = $1
      where v.archive_le is null and (v.frigo or px.distributeur_vin_id is not null
            or exists (select 1 from frigo_bouteille fb where fb.distributeur_vin_id = v.id and fb.restaurant_id = $1))
      order by 9 desc, v.libelle, v.millesime`, [id]) : [];
  const virgule = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','));
  // Remise de ce restaurant chez LVQNEP (avant : dans la fiche du distributeur). Elle existe dès que le restaurant a LVQNEP
  // parmi ses distributeurs ; elle s'applique à ses commandes, pas aux vins du frigo, qui ont leurs prix convenus.
  const [remiseLvqnep] = await requete<{ fournisseur_id: string; remise: number | null }>(
    `select f.id as fournisseur_id, f.remise::float8 as remise from fournisseur f join distributeur d on d.id = f.distributeur_id
      where f.restaurant_id = $1 and lower(d.nom) like '%lvqnep%' order by f.id limit 1`, [id]);
  const [r] = await requete<{ id: string; nom: string; ville: string | null; statut: string; distributeur_qv_unique: string | null; gestion_cave: boolean }>(
    'select id, nom, ville, statut, distributeur_qv_unique, gestion_cave from restaurant where id = $1', [id]);
  if (!r) notFound();
  const [fournisseurs, surCarte, distributeurs] = await Promise.all([getFournisseurs(id), vinsSurCarteParDistributeur(id),
    requete<{ id: string; nom: string; actif: boolean; catalogue: number }>(
      `select d.id, d.nom, d.actif, (select count(*)::int from distributeur_vin v where v.distributeur_id = d.id and v.actif) as catalogue
         from distributeur d order by d.actif desc, lower(d.nom)`)]);
  const propres = fournisseurs.filter((f) => !f.distributeur_id);
  const choisi = (d: string) => fournisseurs.find((f) => f.distributeur_id === d) ?? null;
  const verrou = distributeurs.find((d) => d.id === r.distributeur_qv_unique) ?? null;
  // Quid Vinum : ceux qu'il a sélectionnés d'abord, puis ceux qui lui sont proposés ; les distributeurs masqués seulement s'il les avait choisis.
  const qv = distributeurs.filter((d) => d.actif || choisi(d.id)).sort((a, b) => Number(Boolean(choisi(b.id))) - Number(Boolean(choisi(a.id))));
  // Mise en place (6 étapes, comme dans l'espace du restaurant) et chiffres de la carte et des accords.
  const [bo, resume, infos] = await Promise.all([getRestaurantBO(id), getResume(id), restaurantsSuper()]);
  const x = infos.find((i) => i.id === id)!;
  const etapes = bo ? etapesRestaurant(bo, resume).filter((e) => e.libelle !== 'Simulateur') : [];
  const lienApp = await adresseApp(id);
  // « La carte est complète » : étiquettes encore manquantes (vins proposés), et date du dernier envoi.
  const [complete] = await requete<{ manquent: number; envoye: string | null }>(
    `select (select count(distinct libelle)::int from vin_carte where restaurant_id = $1 and disponible and etiquette_url is null) as manquent,
            (select carte_complete_le::text from restaurant where id = $1) as envoye`, [id]);
  // Remise du restaurant chez chaque distributeur actif (la sienne, sinon celle du distributeur), sur le prix public.
  const remises = new Map((await requete<{ distributeur_id: string; remise: number; propre: boolean }>(
    `select f.distributeur_id, coalesce(f.remise, d.remise_restaurant)::float8 as remise, f.remise is not null as propre
       from fournisseur f join distributeur d on d.id = f.distributeur_id where f.restaurant_id = $1`, [id])).map((m) => [m.distributeur_id, m]));

  return (
    <>
      <Entete titre={r.nom} texte={`Réglages de super-admin du restaurant${r.ville ? ` · ${r.ville}` : ''}.`}>
        <Link href="/admin/super" className="btn fantome petit">← Restaurants</Link>
        <Link href={`/admin/${id}`} className="btn petit">Super-admin</Link>
        <form action={voirCommeRestaurant.bind(null, id)}><button className="btn sec petit">Vue restaurant</button></form>
      </Entete>
      <Message ok={sp.ok} erreur={sp.erreur} />
      {/* Restaurant tout juste créé, invitation non envoyée par e-mail : le lien à transmettre au responsable. */}
      {sp.lien && <div className="carte-bo" style={{ padding: '14px 20px' }}><CopierLien url={sp.lien} titre="Lien pour choisir son mot de passe" /></div>}

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Statut et mise en place</h2>
        <form action={changerStatutRestaurant.bind(null, id)} className="ligne-actions" style={{ alignItems: 'center' }}>
          <input type="hidden" name="retour" value={`/admin/super/restaurants/${id}`} />
          {/* App des clients (accords en préparation, ouverte, ou suspendue) : distinct du statut vert / jaune / rouge,
              qui se règle sur la carte du restaurant dans la liste. */}
          <span className="petit"><b>App des clients</b></span>
          <select name="statut" defaultValue={r.statut} aria-label={`Statut de ${r.nom}`} style={{ minHeight: 36, borderRadius: 8, border: '1.5px solid var(--ligne)' }}>
            {Object.entries(STATUTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn sec petit">Enregistrer</button>
          {x.origine === 'inscription' && <Etat type="propose">Inscrit en ligne</Etat>}
        </form>
        {/* Option « Gestion de cave » : un nouveau restaurant ne l'a pas ; elle s'enregistre dès qu'on coche ou décoche. */}
        <FormulaireAdmin action={changerGestionCave.bind(null, id)} auto className="ligne-actions" style={{ alignItems: 'center' }}>
          <label className="ligne-actions" style={{ alignItems: 'center', gap: 8 }}>
            <input type="checkbox" name="gestion_cave" defaultChecked={r.gestion_cave} style={{ width: 18, height: 18 }} />
            <span className="petit"><b>Gestion de cave</b> (Ma cave, inventaire, commandes, distributeurs)</span>
          </label>
          <span className="petit discret">{r.gestion_cave ? 'Activée' : 'Non activée : absente du menu du restaurant'}</span>
        </FormulaireAdmin>
        <p className="petit" style={{ margin: 0 }}><b>{etapes.filter((e) => e.etat === 'fait').length}/{etapes.length}</b> étapes faites :{' '}
          {etapes.map((e, i) => <span key={e.href}>{i ? ' · ' : ''}<Link href={e.href}>{e.libelle}</Link> {e.etat === 'fait' ? '✓' : '…'}</span>)}</p>
        <p className="petit discret" style={{ margin: 0 }}>{x.acces} accès · {x.langues.map((l) => l.toUpperCase()).join('/')}{x.ajustements ? ` · ${x.ajustements} règle(s) ajustée(s)` : ''}</p>
        <CopierLien url={lienApp} titre="Lien de l’app des clients" />
      </section>

      {/* Frigo connecté WineMS (bouteilles en consignation LVQNEP) : le restaurant relié à son client WineMS. */}
      <section id="frigo" className="carte-bo pile" style={{ gap: 12, scrollMarginTop: 80 }}>
        <h2 style={{ margin: 0 }}>Frigo connecté</h2>
        <form action={relierWineMS.bind(null, id)} className="ligne-actions" style={{ alignItems: 'flex-end' }}>
          {clientsWineMS ? (
            <div className="champ" style={{ margin: 0 }}><label htmlFor="winems_client_id">Client dans WineMS</label>
              <select id="winems_client_id" name="winems_client_id" defaultValue={winems.client ?? ''} style={{ minWidth: 240 }}>
                <option value="">— Pas de frigo connecté —</option>
                {clientsWineMS.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select></div>
          ) : (
            <div className="champ" style={{ margin: 0 }}><label htmlFor="winems_client_id">Numéro du client dans WineMS</label>
              <input id="winems_client_id" name="winems_client_id" defaultValue={winems.client ?? ''} inputMode="numeric" placeholder="ex. 1" style={{ width: 140 }} /></div>
          )}
          <button className="btn sec petit">{winems.client ? 'Enregistrer et synchroniser' : 'Relier'}</button>
        </form>
        {!winemsConfigure() && <p className="petit" style={{ margin: 0, color: 'var(--ocre)' }}>WINEMS_API_URL et WINEMS_API_KEY ne sont pas réglées dans Coolify (ou le site n’a pas été redéployé depuis).</p>}
        {erreurWineMS && <p className="petit" style={{ margin: 0, color: 'var(--ocre)' }}>Lecture de WineMS impossible : {erreurWineMS}</p>}
        {winems.frigos.length > 0 ? (
          <ul className="petit" style={{ margin: 0, paddingLeft: 18 }}>
            {winems.frigos.map((f) => <li key={f.id}><b>{f.nom}</b> : {f.bouteilles} bouteille{f.bouteilles > 1 ? 's' : ''}
              {f.temperature != null ? ` · ${String(f.temperature).replace('.', ',')} °C` : ''} · {f.cycle === 2 ? 'en maintenance' : f.cycle === 1 ? 'au dépôt' : f.statut === 0 ? 'connecté' : f.statut === 1 ? 'déconnecté' : f.statut === 2 ? 'en erreur' : 'état inconnu'}
              <span className="discret"> · relu le {new Date(f.synchro_le).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></li>)}
          </ul>
        ) : <p className="petit discret" style={{ margin: 0 }}>{winems.client ? 'Aucun frigo lu pour ce client pour l’instant.' : 'Pas de frigo connecté pour ce restaurant.'}</p>}
        <h3 style={{ margin: '6px 0 0', fontSize: 17 }}>Remise chez LVQNEP</h3>
        {remiseLvqnep ? (
          <FormulaireAdmin action={enregistrerRemiseLvqnep.bind(null, id)} className="ligne-actions" style={{ alignItems: 'flex-end' }}>
            <div className="champ" style={{ margin: 0 }}><label htmlFor="remise_lvqnep">Remise sur le prix restaurant (%)</label>
              <input id="remise_lvqnep" name="remise" inputMode="decimal" defaultValue={remiseLvqnep.remise != null ? String(remiseLvqnep.remise).replace('.', ',') : ''} placeholder="0" style={{ width: 120 }} /></div>
            <button className="btn sec petit">Enregistrer la remise</button>
            <span className="petit discret" style={{ flexBasis: '100%' }}>Elle s’applique aux vins que ce restaurant commande chez LVQNEP : prix restaurant de la cave, moins cette remise. Vide : pas de remise. Les vins du frigo ont leurs prix convenus, plus bas.</span>
          </FormulaireAdmin>
        ) : <p className="petit discret" style={{ margin: 0 }}>Ce restaurant n’a pas LVQNEP parmi ses distributeurs : la remise se règle ici dès qu’il l’a activé.</p>}
        {winems.frigos.length > 0 && (
          <FormulaireAdmin action={enregistrerPrixFrigoRestaurant.bind(null, id)} className="pile" style={{ gap: 10 }}>
            <h3 style={{ margin: '6px 0 0', fontSize: 17 }}>Prix des vins du frigo</h3>
            <p className="petit discret" style={{ margin: 0 }}>Prix convenus avec ce restaurant, hors TVA. « Achat » : ce que le restaurant paie la bouteille vendue (bon d’achat, facture).
              « Vente sur la carte » : son prix à la première mise sur la carte, que le restaurant peut ensuite changer. Les vins listés sont ceux de LVQNEP proposés en frigo, et ceux déjà dans ce frigo.</p>
            {vinsFrigo.length > 0 ? (
              <div className="tableau" style={{ maxWidth: 900 }}><table>
                <thead><tr><th>Vin</th><th className="droite">Dans le frigo</th><th className="droite" title="Prix d’achat de LVQNEP (Cave)">Coût LVQNEP</th><th className="droite">Achat HTVA</th><th className="droite">Vente sur la carte HTVA</th></tr></thead>
                <tbody>{vinsFrigo.map((v) => (
                  <tr key={v.id}>
                    <td><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}<div className="petit discret">{v.producteur}{!v.propose ? `${v.producteur ? ' · ' : ''}plus proposé en frigo` : ''}</div></td>
                    <td className="droite">{v.bouteilles || '—'}</td>
                    <td className="droite petit discret">{v.prix_achat != null ? `${virgule(v.prix_achat)} €` : '—'}</td>
                    <td className="droite"><span className="champ-prix"><input type="text" inputMode="decimal" name={`prix_${v.id}`} defaultValue={virgule(v.prix)} placeholder="—" aria-label={`Prix d’achat : ${v.libelle}`} style={{ width: 80 }} /> €</span></td>
                    <td className="droite"><span className="champ-prix"><input type="text" inputMode="decimal" name={`vente_${v.id}`} defaultValue={virgule(v.prix_vente)} placeholder="—" aria-label={`Prix de vente : ${v.libelle}`} style={{ width: 80 }} /> €</span></td>
                  </tr>))}</tbody>
              </table></div>
            ) : <p className="petit discret" style={{ margin: 0 }}>Aucun vin proposé en frigo pour l’instant : cochez « Frigo » dans « LVQNEP : Cave ».</p>}
            {vinsFrigo.length > 0 && <span><button className="btn">Enregistrer les prix</button></span>}
          </FormulaireAdmin>
        )}
      </section>

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Carte et accords</h2>
        <p style={{ margin: 0 }}><b>{x.plats}</b> plats · <b>{x.vins}</b> vins sur la carte · <b>{x.accords.toLocaleString('fr-BE')}</b> accords
          {x.a_relire ? <> · <Link href={`/admin/${id}/accords`}>{x.a_relire} à relire</Link></> : null}</p>
        {x.passe_rapide > 0 && <p className="petit" style={{ margin: 0, color: 'var(--ocre)' }}>Passe rapide : {x.passe_rapide} plat(s) aux accords écrits avec Sonnet à l’inscription — régénérer avec Opus.</p>}
        {x.prep_attente > 0 && <p className="petit" style={{ margin: 0 }}>Préparation en cours : {x.prep_faits + x.prep_erreurs}/{x.prep_total} plats.</p>}
        {x.prep_erreurs > 0 && x.prep_attente === 0 && (
          <form action={relancerPreparation.bind(null, id)} className="ligne-actions" style={{ alignItems: 'center' }}>
            <span className="petit" style={{ color: 'var(--ocre)' }}>{x.prep_erreurs} plat(s) en échec</span>
            <button className="btn sec petit">Relancer la préparation</button>
          </form>
        )}
        <p className="petit" style={{ margin: 0 }}>Producteurs à valider sur sa carte : {x.producteurs ? <Link href="/admin/super/producteurs">{x.producteurs}</Link> : 'aucun'}.</p>
        {/* Carte relue et étiquettes toutes là : on l'annonce au restaurant (post-it à sa prochaine visite). */}
        <form action={envoyerCarteComplete.bind(null, id)} className="ligne-actions" style={{ alignItems: 'center', borderTop: '1px solid var(--ligne)', paddingTop: 12 }}>
          <button className="btn petit" disabled={complete.manquent > 0}>Envoyer « La carte est complète »</button>
          <span className="petit" style={{ color: complete.manquent ? 'var(--ocre)' : 'var(--discret)' }}>
            {complete.manquent
              ? <>Encore <Link href={`/admin/${id}/carte`}>{complete.manquent} étiquette{complete.manquent > 1 ? 's' : ''} à trouver</Link> avant de pouvoir l’envoyer.</>
              : complete.envoye ? `Déjà envoyé le ${new Date(complete.envoye).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long' })} : vous pouvez le renvoyer.`
              : 'Toutes les étiquettes sont là : le restaurant verra un post-it à sa prochaine visite.'}
          </span>
        </form>
      </section>

      <section className="carte-bo pile">
        <div><h2 style={{ margin: 0 }}>Distributeur Quid Vinum unique</h2>
          <p className="sous" style={{ margin: '4px 0 0' }}>Verrouillé, le restaurant ne voit, ne cherche et ne commande que dans le catalogue de ce distributeur Quid Vinum.
            Ses propres distributeurs ne changent pas.</p></div>
        <p style={{ margin: 0 }}>{verrou ? <>Verrouillé sur <b>{verrou.nom}</b>.</> : 'Pas de verrou : tous les distributeurs Quid Vinum lui sont proposés.'}</p>
        <FormulaireVerrou action={verrouillerDistributeurQv.bind(null, id)} actuel={r.distributeur_qv_unique} restaurant={r.nom}
          distributeurs={distributeurs.filter((d) => d.actif).map((d) => ({ id: d.id, nom: d.nom, actif: Boolean(choisi(d.id)) }))} />
      </section>

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Distributeurs Quid Vinum</h2>
        <div className="tableau">
          <table className="tableau-super">
            <thead><tr><th>Distributeur</th><th>Chez ce restaurant</th><th>Remise</th><th style={{ textAlign: 'right' }}>Vins sur la carte</th><th style={{ textAlign: 'right' }}>Catalogue</th></tr></thead>
            <tbody>
              {qv.map((d) => {
                const f = choisi(d.id);
                const bloque = Boolean(verrou && verrou.id !== d.id);
                return (
                  <tr key={d.id}>
                    <td><Link href={`/admin/super/distributeurs/${d.id}`}><b>{d.nom}</b></Link>{!d.actif && <> <Etat type="defaut">Masqué</Etat></>}</td>
                    <td>{bloque ? <Etat type="defaut">Exclu par le verrou</Etat> : f ? <Etat type="ok">Actif</Etat> : <span className="discret">Non sélectionné</span>}
                      {verrou?.id === d.id && <> <Etat type="propose">Unique</Etat></>}</td>
                    <td>{f && remises.get(d.id) ? `${String(remises.get(d.id)!.remise).replace('.', ',')} %${remises.get(d.id)!.propre ? '' : ' (par défaut)'}` : '—'}</td>
                    <td style={{ textAlign: 'right' }}>{surCarte.get(d.id) ?? 0}</td>
                    <td style={{ textAlign: 'right' }} className="discret">{d.catalogue} vins</td>
                  </tr>
                );
              })}
              {!qv.length && <tr><td colSpan={5} className="discret">Aucun distributeur Quid Vinum pour le moment.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="petit discret" style={{ margin: 0 }}>La marge de ce restaurant se règle dans la fiche du distributeur, partie « Restaurants et marges ».</p>
      </section>

      <section className="carte-bo pile">
        <h2 style={{ margin: 0 }}>Distributeurs du restaurant</h2>
        <p className="sous" style={{ margin: 0 }}>Ceux qu’il a ajoutés lui-même : ses bons de commande leur sont envoyés directement.</p>
        {propres.length ? (
          <div className="tableau">
            <table className="tableau-super">
              <thead><tr><th>Distributeur</th><th>E-mail</th><th>Téléphone</th><th style={{ textAlign: 'right' }}>Vins sur la carte</th></tr></thead>
              <tbody>{propres.map((f) => (
                <tr key={f.id}><td><b>{f.nom}</b>{f.contact && <div className="petit discret">{f.contact}</div>}</td><td>{f.email ?? '—'}</td><td>{f.telephone ?? '—'}</td>
                  <td style={{ textAlign: 'right' }}>{f.vins}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="discret" style={{ margin: 0 }}>Aucun distributeur à lui.</p>}
      </section>

      <section className="carte-bo pile" style={{ borderColor: 'var(--rouge)' }}>
        <h2 style={{ margin: 0 }}>Supprimer ce restaurant</h2>
        <p className="petit discret" style={{ margin: 0 }}>Menu, carte des vins, accords, règles et accès sont effacés. Irréversible.</p>
        <span><BoutonConfirmation action={supprimerRestaurant.bind(null, id)} libelle="Supprimer" className="btn fantome petit" saisie={r.nom}
          question={`Supprimer définitivement « ${r.nom} » ? Menu, carte des vins, accords, règles et accès seront effacés. Cette action est irréversible.`} /></span>
      </section>
    </>
  );
}
