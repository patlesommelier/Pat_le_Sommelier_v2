// Super-admin — LVQNEP, le distributeur de Pat : son stock et ses prix (achat, restaurants, particuliers).
// Le tableau s'enregistre tout seul à chaque changement (stock compris) ; l'inventaire reste pour un comptage complet.
import Link from 'next/link';
import FicheDistributeur from '../distributeurs/[id]/page';
import { ajouterVinLvqnep, archiverVinsLvqnep, desarchiverVinLvqnep, enregistrerOrdreLvqnep, enregistrerPrixLvqnep } from '../lvqnep-actions';
import { TableCarteGlissable } from '@/components/admin/TableCarteGlissable';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete, Message, Vignette } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { sansAccents } from '@/lib/distributeurs/tarif';
import { euros } from '@/lib/bon-commande';
import { classer, COULEURS_LVQNEP as COULEURS, htva, marge, valeurAu } from '@/lib/lvqnep/calculs';
import { lvqnep, vinsLvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

const virgule = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','));
const pourcent = (n: number | null) => (n == null ? '—' : `${String(n).replace('.', ',')} %`);
const date = (d: string) => new Date(d).toLocaleString('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' });

export default async function Lvqnep({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string; q?: string; archives?: string; prod?: string }> }) {
  await exigerAdmin();
  const sp = await searchParams;
  const d = await lvqnep();
  if (!d) return <><Entete titre="LVQNEP" /><Message erreur="Le distributeur LVQNEP est introuvable dans les Distributeurs." /></>;
  const [tous, archives, producteurs, cuvees, inventaires] = await Promise.all([vinsLvqnep(d.id), vinsLvqnep(d.id, true),
    requete<{ nom: string }>(`select distinct nom from producteur where statut <> 'retire' order by nom`),
    // Vins de la base de Pat des producteurs reliés : choisis vin par vin dans la cave.
    requete<{ id: string; nom: string; producteur_id: string; statut: string }>(
      `select c.id, c.nom, c.producteur_id, c.statut::text as statut from cuvee c where c.statut <> 'retire'
          and c.producteur_id in (select producteur_id from distributeur_vin where distributeur_id = $1 and producteur_id is not null) order by c.nom`, [d.id]),
    requete<{ id: string; fait_le: string; par: string | null; vins: number; changes: number }>(
      'select id, fait_le::text, par, vins, changes from distributeur_inventaire where distributeur_id = $1 order by fait_le desc limit 5', [d.id])]);
  const q = sansAccents(sp.q?.trim() ?? '');
  const vins = tous.filter((v) => !q || sansAccents(`${v.producteur ?? ''} ${v.libelle} ${v.millesime ?? ''}`).includes(q));
  // Classement comme la cave d'un restaurant (voir classer). Liste filtrée par la recherche : titres fixes, pas de déplacement.
  const fixe = Boolean(q);
  // Valeur totale du stock (tous les vins de la liste, même pendant une recherche) : au prix d'achat et aux deux prix de vente.
  const bouteilles = tous.reduce((n, v) => n + v.stock, 0);
  const valeurs: [string, { total: number; sans: number }][] = [
    ['Au prix d’achat (HTVA)', valeurAu(tous, (v) => v.prix_achat)],
    ['Au prix restaurant (HTVA)', valeurAu(tous, (v) => v.prix_restaurant)],
    ['Au prix public (TVAC)', valeurAu(tous, (v) => v.prix_public)],
  ];
  const categories = classer(vins);
  const COLONNES = 13;

  return (
    <>
      <Entete titre="LVQNEP — cave">
        <Link href="/admin/super/lvqnep/inventaire" className="btn">Faire l’inventaire</Link>
      </Entete>
      <Message ok={sp.ok} erreur={sp.erreur} />
      {tous.length > 0 && (
        <section className="carte-bo" aria-label="Valeur du stock" style={{ display: 'flex', gap: '12px 36px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div><div className="petit discret">Bouteilles en stock</div><b style={{ fontSize: 22 }}>{bouteilles}</b></div>
          {valeurs.map(([titre, v]) => (
            <div key={titre}><div className="petit discret">{titre}</div><b style={{ fontSize: 22 }}>{euros(v.total)}</b>
              {v.sans > 0 && <div className="petit" style={{ color: 'var(--ocre)' }}>{v.sans} vin{v.sans > 1 ? 's' : ''} en stock sans ce prix</div>}</div>))}
        </section>
      )}
      <form className="rangee" style={{ gap: 8 }}>
        <input name="q" defaultValue={sp.q ?? ''} placeholder="Chercher un vin ou un producteur" aria-label="Chercher un vin" style={{ maxWidth: 320 }} />
        <button className="btn sec">Chercher</button>
        {sp.q && <Link href="/admin/super/lvqnep" className="btn fantome">Tout voir</Link>}
      </form>
      {!tous.length && <p className="discret">Aucun vin dans la liste pour l’instant : ajoutez-en un plus bas.{archives.length > 0 && <> <Link href="/admin/super/lvqnep?archives=1#archives">Vins archivés ({archives.length})</Link></>}</p>}
      {categories.length > 0 && (
        <>
        {/* Formulaire à part : les cases de sélection lui appartiennent (form="archiver"), elles ne déclenchent pas l'enregistrement du tableau. */}
        <FormulaireAdmin id="archiver" action={archiverVinsLvqnep} className="rangee" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn sec" title="Archive les vins cochés dans la première colonne">Archiver la sélection</button>
          {archives.length > 0 && <Link href="/admin/super/lvqnep?archives=1#archives" className="btn fantome">Vins archivés ({archives.length})</Link>}
        </FormulaireAdmin>
        <FormulaireAdmin action={enregistrerPrixLvqnep} className="pile" style={{ gap: 12 }} auto>
          <p className="petit discret" style={{ margin: 0 }}>Achat et prix restaurant : hors TVA. Prix public : TVA comprise ({'21 %'}). La marge est calculée sur le prix de vente hors TVA.
            Le prix restaurant est celui du tarif ; un prix convenu avec un restaurant (frigo) ou sa remise s’y appliquent ensuite. Le stock se change ici, ou par l’inventaire pour un comptage complet. Le millésime se corrige dans sa colonne ; pour un nouveau millésime à côté de l’ancien, ajoutez un vin.
            Classement : glissez un vin ou utilisez ses flèches ↑ ↓, renommez une catégorie en cliquant sur son titre, ajoutez-en une tout en bas.
            « Restaurants » coché : le vin est dans la liste de prix du distributeur, les restaurants peuvent le commander. Décoché, il reste ici, en stock. « Particuliers » : pour le futur catalogue. « Frigo » : le vin peut aller dans un frigo connecté, il est proposé dans « Tags et bouteilles ».</p>
          <div className="tableau">
            <table className="table-stocks" style={{ minWidth: 1260 }}>
              <thead><tr><th title="Cochez les vins à archiver" aria-label="Sélection"></th><th>Vin</th><th>Millésime</th><th className="droite">Stock</th><th className="droite">Achat HTVA</th><th className="droite">Restaurant HTVA</th><th className="droite">Marge</th><th className="droite">Public TVAC</th><th className="droite">Marge</th>
                <th title="Proposé à la vente aux restaurants : dans la liste de prix du distributeur">Restaurants</th><th title="Proposé à la vente aux particuliers">Particuliers</th><th title="Proposé en frigo connecté : il peut être choisi dans Tags et bouteilles">Frigo</th><th aria-label="Déplacer"></th></tr></thead>
              <TableCarteGlissable key={String(fixe)} aide={false} colonnes={COLONNES} apres="classement enregistré" fixe={fixe}
                enregistrer={fixe ? undefined : enregistrerOrdreLvqnep}
                rubriques={categories.flatMap((c, ci) => c.rubriques.filter((r, ri) => ri === 0 || r.vins.length).map((r, ri) => ({
                  cle: `${ci}:${ri}:${c.nom}:${r.nom}`, nom: ri === 0 ? c.nom : r.nom, categorie: ri === 0,
                  entete: fixe ? <td colSpan={COLONNES}><b className="rubrique-carte">{ri === 0 ? c.nom : r.nom}</b></td> : undefined,
                  vins: r.vins.map((v) => ({
                    cle: v.id, ids: [v.id], libelle: v.libelle, ancre: `vin-${v.id}`,
                    cellules: (<>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" form="archiver" name={`sel_${v.id}`} aria-label={`Sélectionner : ${v.libelle}`} /></td>
                      <td style={{ minWidth: 220 }}><div className="vin-cell">{!fixe && <span aria-hidden="true" style={{ color: '#AFB0AE', fontSize: 16, marginRight: -4, cursor: 'grab' }}>⋮⋮</span>}<Vignette url={v.etiquette_url} taille={36} /><div>
                        {/* Nom du vin : ouvre sa fiche dans la base de Pat (cépages, appellation, photo, description), puis revient ici. */}
                        <div className="nom">{v.cuvee_id
                          ? <Link href={`/admin/super/vins/${encodeURIComponent(v.cuvee_id)}?${new URLSearchParams({ retour: `/admin/super/lvqnep#vin-${v.id}` })}`} title="Ouvrir la fiche du vin dans la base de Pat"><b>{v.libelle}</b></Link>
                          : <b>{v.libelle}</b>}</div>
                        <div className="petit discret">{[v.producteur, v.contenance].filter(Boolean).join(' · ')}</div>
                        {/* Vin de la base de Pat : le choisir, ou en changer (« changer » replié), parmi ceux du producteur relié. */}
                        {v.producteur_id
                          ? (() => {
                              const liste = (
                                <select name={`cuvee_${v.id}`} defaultValue={v.cuvee_id ?? ''} className="champ-liste petit" aria-label={`Vin de la base de Pat : ${v.libelle}`} style={{ marginTop: 4, maxWidth: 240 }}>
                                  <option value="">{v.cuvee_id ? '— ne plus relier —' : '— relier à un vin de la base —'}</option>
                                  {cuvees.filter((c) => c.producteur_id === v.producteur_id).map((c) => <option key={c.id} value={c.id}>{c.nom}{c.statut === 'propose' ? ' (à valider)' : ''}</option>)}
                                </select>);
                              return v.cuvee_id ? <details className="petit"><summary style={{ cursor: 'pointer', color: 'var(--discret, #8A817C)' }}>changer de vin</summary>{liste}</details> : liste;
                            })()
                          : !v.cuvee_id && <a href="#base" className="petit" style={{ color: 'var(--ocre)' }}>producteur à relier à la base ↓</a>}</div></div>
                        <input type="hidden" name={`vu_${v.id}`} value="1" /></td>
                      <td><input name={`mil_${v.id}`} defaultValue={v.millesime ?? ''} inputMode="numeric" maxLength={4} placeholder="—" aria-label={`Millésime : ${v.libelle}`} style={{ width: 64, textAlign: 'center' }} /></td>
                      <td className="droite"><input name={`stock_${v.id}`} defaultValue={v.stock} inputMode="numeric" aria-label={`Bouteilles en stock : ${v.libelle}`} style={{ width: 64, textAlign: 'right', fontWeight: 700 }} />{v.en_frigo > 0 && <div className="petit discret">+ {v.en_frigo} en frigo</div>}</td>
                      <td className="droite"><input name={`achat_${v.id}`} defaultValue={virgule(v.prix_achat)} inputMode="decimal" placeholder="—" aria-label={`Prix d’achat : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite"><input name={`resto_${v.id}`} defaultValue={virgule(v.prix_restaurant)} inputMode="decimal" placeholder="—" aria-label={`Prix restaurant : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite petit">{pourcent(marge(v.prix_achat, v.prix_restaurant))}</td>
                      <td className="droite"><input name={`public_${v.id}`} defaultValue={virgule(v.prix_public)} inputMode="decimal" placeholder="—" aria-label={`Prix public : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite petit">{pourcent(marge(v.prix_achat, htva(v.prix_public)))}</td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vr_${v.id}`} defaultChecked={v.vente_restaurant} aria-label={`Proposé aux restaurants : ${v.libelle}`} /></td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vp_${v.id}`} defaultChecked={v.vente_particuliers} aria-label={`Proposé aux particuliers : ${v.libelle}`} /></td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vf_${v.id}`} defaultChecked={v.frigo} aria-label={`Proposé en frigo : ${v.libelle}`} /></td>
                    </>),
                  })),
                })))} />
            </table>
          </div>
        </FormulaireAdmin>
        </>
      )}
      {sp.archives && archives.length > 0 && (
        <section id="archives" className="pile" style={{ gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Vins archivés</h2>
          <p className="petit discret" style={{ margin: 0 }}>Ils ne sont plus proposés nulle part et n’apparaissent plus dans l’inventaire. Leur stock, leurs prix et leur historique sont gardés.</p>
          <div className="tableau" style={{ maxWidth: 820 }}><table>
            <thead><tr><th>Vin</th><th className="droite">Stock</th><th>Archivé le</th><th></th></tr></thead>
            <tbody>{archives.map((v) => (
              <tr key={v.id}>
                <td><b>{v.libelle}</b>{v.millesime ? ` ${v.millesime}` : ''}<div className="petit discret">{[v.producteur, v.contenance].filter(Boolean).join(' · ')}</div></td>
                <td className="droite">{v.stock}</td>
                <td className="petit">{v.archive_le ? date(v.archive_le) : '—'}</td>
                <td className="droite"><FormulaireAdmin action={desarchiverVinLvqnep.bind(null, v.id)}><button className="btn fantome petit">Désarchiver</button></FormulaireAdmin></td>
              </tr>))}</tbody>
          </table></div>
        </section>
      )}
      <details className="carte-bo">
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Ajouter un vin</summary>
        <FormulaireAdmin action={ajouterVinLvqnep} className="grille" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: 12, marginTop: 12, alignItems: 'end' }}>
          <div className="champ"><label htmlFor="n-prod">Producteur</label><input id="n-prod" name="producteur" list="producteurs-base" /></div>
          <div className="champ"><label htmlFor="n-lib">Vin (appellation, cuvée)</label><input id="n-lib" name="libelle" required /></div>
          <div className="champ"><label htmlFor="n-mil">Millésime</label><input id="n-mil" name="millesime" inputMode="numeric" maxLength={4} /></div>
          <div className="champ"><label htmlFor="n-cl">Contenance</label><input id="n-cl" name="contenance" placeholder="75 cl" /></div>
          <div className="champ"><label htmlFor="n-coul">Couleur</label><select id="n-coul" name="couleur" defaultValue="rouge">{COULEURS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="champ"><label htmlFor="n-achat">Achat HTVA</label><input id="n-achat" name="achat" inputMode="decimal" /></div>
          <div className="champ"><label htmlFor="n-resto">Restaurant HTVA</label><input id="n-resto" name="resto" inputMode="decimal" /></div>
          <div className="champ"><label htmlFor="n-public">Public TVAC</label><input id="n-public" name="public" inputMode="decimal" /></div>
          <div className="champ"><label htmlFor="n-stock">Bouteilles en stock</label><input id="n-stock" name="stock" inputMode="numeric" /></div>
          <label className="petit" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="vente_restaurant" defaultChecked /> Proposé aux restaurants</label>
          <label className="petit" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="vente_particuliers" /> Proposé aux particuliers</label>
          <label className="petit" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="frigo" /> Proposé en frigo</label>
          <span><button className="btn sec">Ajouter</button></span>
        </FormulaireAdmin>
        <datalist id="producteurs-base">{producteurs.map((p) => <option key={p.nom} value={p.nom} />)}</datalist>
        <p className="petit discret" style={{ margin: '10px 0 0' }}>Son producteur se relie à la base de Pat plus bas, dans « Producteurs et base Quid Vinum » ; son vin de la base se choisit ensuite sur sa ligne.</p>
      </details>
      {inventaires.length > 0 && (
        <section className="pile" style={{ gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Derniers inventaires</h2>
          <div className="tableau" style={{ maxWidth: 640 }}><table>
            <thead><tr><th>Date</th><th>Par</th><th className="droite">Vins comptés</th><th className="droite">Stocks modifiés</th></tr></thead>
            <tbody>{inventaires.map((i) => <tr key={i.id}><td>{date(i.fait_le)}</td><td>{i.par ?? '—'}</td><td className="droite">{i.vins}</td><td className="droite">{i.changes}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
      {/* Le lien avec la base de Pat (avant : page « Producteurs ») : producteurs à relier, recherche des cépages, appellations et photos. */}
      <section id="base" className="pile" style={{ gap: 8, scrollMarginTop: 80 }}>
        <FicheDistributeur params={Promise.resolve({ id: d.id })} searchParams={Promise.resolve({ vue: 'base', ...(sp.prod !== undefined ? { prod: sp.prod } : {}) })} />
      </section>
    </>
  );
}
