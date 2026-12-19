import Link from 'next/link';
import { CaseConfirmee } from '@/components/admin/CaseConfirmee';
import { notFound } from 'next/navigation';
import { enregistrerCuvee, fusionnerCuvee } from '../../actions';
import { enregistrerTexteBoutique } from '../../boutique-actions';
import { changerVinLvqnep } from '../../lvqnep-actions';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { memeVinQue } from '@/lib/admin/doublons-recherche';
import { FormulaireFusion } from '@/components/admin/FormulaireFusion';
import { Entete, Etat, Message, Vignette, euros } from '@/components/admin/Ui';
import { PhotoEtiquette } from '@/components/admin/PhotoEtiquette';
import { BoutonEnvoi } from '@/components/admin/BoutonEnvoi';
import { ficheCuvee } from '@/lib/super/donnees';
import { requete } from '@/lib/db';
import { etatEtiquetteBase, etatEtiquetteVin } from '@/lib/etiquettes/etat';
import { exigerAdmin } from '@/lib/admin/auth';

const COULEURS: [string, string][] = [['bulles', 'Bulles'], ['blanc', 'Blanc'], ['rose', 'Rosé'], ['rouge', 'Rouge'], ['orange', 'Orange'], ['doux', 'Doux'], ['sans_alcool', 'Sans alcool']];
const STATUT: Record<string, [string, 'ok' | 'propose' | 'defaut']> = { valide: ['Validé', 'ok'], propose: ['À valider', 'propose'], retire: ['Retiré', 'defaut'] };

/** Fiche d'un vin de la base de Pat : informations, étiquette, vins des cartes reliés ; Enregistrer / Valider / Retirer. */
export default async function FicheVinBase({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erreur?: string; retour?: string }> }) {
  await exigerAdmin(); // chaque page se protège : le layout ne suffit pas (rendu en parallèle)
  const { id } = await params;
  const sp = await searchParams;
  const [c, appellations, producteurs] = await Promise.all([ficheCuvee(decodeURIComponent(id)),
    requete<{ nom: string }>(`select distinct nom from terroir where statut <> 'retire' order by nom`),
    requete<{ nom: string; lieu: string | null }>(`select distinct on (nom) nom, nullif(concat_ws(', ', region, pays), '') as lieu from producteur where statut <> 'retire' order by nom`)]);
  if (!c) notFound();
  // Lignes de la cave LVQNEP reliées à ce vin (un millésime chacune) : leur texte de la boutique des particuliers.
  const boutique = await requete<{ id: string; libelle: string; millesime: string | null; contenance: string | null; texte: string | null; auto: boolean; propose: boolean; prix: number | null }>(
    `select v.id, v.libelle, nullif(v.millesime, 'NM') as millesime, v.contenance, v.presentation_boutique as texte, v.presentation_boutique_auto as auto,
            v.vente_particuliers as propose, v.prix_public::float8 as prix
       from distributeur_vin v join distributeur d on d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%'
      where v.cuvee_id = $1 and v.archive_le is null order by v.millesime nulls first`, [c.id]);
  // Les autres vins du producteur : pour relier une ligne de la cave LVQNEP au bon vin, si elle a été mise sur celui-ci par erreur.
  const autresVins = boutique.length ? await requete<{ id: string; nom: string }>(
    `select id, nom from cuvee where producteur_id = $1 and id <> $2 and statut <> 'retire' order by nom`, [c.producteur_id, c.id]) : [];
  // Doublons possibles : les autres vins du même producteur, ceux du même nom chez un autre producteur, et ceux qui ont
  // tous les mots du nom (producteur compris), ex. « Molino a Vento Nero d'Avola Bio » (Orestadi) et « Nero d'Avola Bio » (Molino a Vento).
  const sans = (x: string) => `translate(lower(${x}), 'àâäáéèêëíîïóôöúùûüç-''', 'aaaaeeeeiiiooouuuuc  ')`;
  const motsNom = [...new Set(c.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length >= 4))].slice(0, 6);
  const doublons = (await requete<{ id: string; nom: string; producteur: string; couleur: string | null; statut: string; cartes: number; proche: boolean }>(
    `select k.id, k.nom, p.nom as producteur, k.couleur::text, k.statut::text,
            (select count(distinct v.restaurant_id) from vin_carte v where v.cuvee_id = k.id)::int as cartes,
            not (k.producteur_id = $2 or ${sans('k.nom')} = ${sans('$3')}) as proche
       from cuvee k join producteur p on p.id = k.producteur_id
      where k.id <> $1 and k.statut <> 'retire'
        and (k.producteur_id = $2 or ${sans('k.nom')} = ${sans('$3')}
             or (cardinality($4::text[]) > 0 and ${sans("k.nom || ' ' || p.nom")} like all ($4)))
      order by ${sans('k.nom')} = ${sans('$3')} desc, k.nom limit 200`, [c.id, c.producteur_id, c.nom, motsNom.map((m) => `%${m}%`)]))
    // Mots en commun : seulement s'il s'agit bien du même vin (mêmes mots, producteur compris, même couleur).
    .filter((d) => !d.proche || memeVinQue({ libelle: c.nom, producteur: c.producteur ?? null, couleur: c.couleur ?? null }, { libelle: d.nom, producteur: d.producteur, couleur: d.couleur })
      || memeVinQue({ libelle: d.nom, producteur: d.producteur, couleur: d.couleur }, { libelle: c.nom, producteur: c.producteur ?? null, couleur: c.couleur ?? null }));
  // Liste d'où l'on vient (filtres et page) : on y revient après une validation ou un retrait.
  const retour = sp.retour?.startsWith('/admin/super/vins') || sp.retour?.startsWith('/admin/super/producteurs/') || sp.retour?.startsWith('/admin/super/lvqnep') ? sp.retour : '/admin/super/vins';

  return (
    <>
      <Entete titre={c.nom} texte={[c.producteur, c.appellation].filter(Boolean).join(' · ')}>
        <Link href={retour} className="btn sec">{retour.startsWith('/admin/super/producteurs/') ? '← Producteur' : retour.startsWith('/admin/super/lvqnep') ? '← Cave LVQNEP' : '← Vins de la base'}</Link>
      </Entete>
      <Message ok={sp.ok} erreur={sp.erreur} />
      <form action={enregistrerCuvee.bind(null, c.id)} className="fiche-vin">
        <input type="hidden" name="retour" value={retour} />
        <section className="pile" style={{ gap: 16, minWidth: 0 }}>
          <div className="carte-bo pile">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <h2>Fiche</h2>
              <Etat type={STATUT[c.statut]?.[1] ?? ''}>{STATUT[c.statut]?.[0] ?? c.statut}</Etat>
            </div>
            <div className="champs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' }}>
              <div className="champ"><label htmlFor="nom">Nom du vin</label><input id="nom" name="nom" defaultValue={c.nom} required /></div>
              <div className="champ"><label htmlFor="producteur">Producteur</label>
                <input id="producteur" name="producteur" list="producteurs-base" defaultValue={c.producteur} required autoComplete="off" />
                <datalist id="producteurs-base">{producteurs.map((p) => <option key={p.nom} value={p.nom}>{p.lieu ?? ''}</option>)}</datalist>
                <span className="aide">Choisissez un autre producteur de la liste pour y rattacher ce vin (et ses vins sur les cartes). <Link href={`/admin/super/producteurs/${encodeURIComponent(c.producteur_id)}`}>Fiche du producteur</Link>{c.producteur_statut !== 'valide' && ' (à valider)'}</span></div>
              <div className="champ"><label htmlFor="couleur">Couleur</label>
                <select id="couleur" name="couleur" defaultValue={c.couleur ?? ''}><option value="">À préciser</option>{COULEURS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div className="champ"><label htmlFor="appellation">Appellation</label>
                <input id="appellation" name="appellation" list="appellations-base" defaultValue={c.appellation ?? ''} placeholder="Ex. Chablis" autoComplete="off" />
                <datalist id="appellations-base">{appellations.map((a) => <option key={a.nom} value={a.nom} />)}</datalist>
                <span className="aide">{c.appellation_base ? `Reliée à « ${c.appellation_base} » dans la base de Pat.` : c.appellation ? 'Pas reliée : aucune appellation de ce nom dans la base de Pat (choisissez-en une dans la liste pour la relier).' : 'Choisissez dans la liste pour la relier à la base de Pat.'}</span></div>
              <div className="champ"><label htmlFor="cepages">Cépages</label><input id="cepages" name="cepages" defaultValue={c.cepages ?? ''} /></div>
              <div className="champ interne"><label htmlFor="ranking_vin">Note du vin (cuisine interne, 0 à 5)</label>
                <input id="ranking_vin" name="ranking_vin" type="number" min={0} max={5} step={1} defaultValue={c.ranking_pat ?? ''} placeholder={c.ranking_producteur !== null ? String(c.ranking_producteur) : ''} />
                <span className="aide">Vide : la note du producteur ({c.ranking_producteur ?? 'pas encore notée'}) s’applique. Reprise automatiquement par les restaurants.</span></div>
              <div className="champ"><label htmlFor="garde">Garde</label><input id="garde" name="garde" defaultValue={c.garde ?? ''} placeholder="Ex. 5 à 10 ans" /></div>
            </div>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <label className="case" style={{ margin: 0 }}><input type="checkbox" name="nature" defaultChecked={c.nature} /><span>Vin nature</span></label>
              <label className="case" style={{ margin: 0 }}><input type="checkbox" name="bio" defaultChecked={c.bio} /><span>Vin bio</span></label>
              <span className="aide" style={{ alignSelf: 'center' }}>Repris par toutes les cartes (catégories « Nature » et « Bio » de l’app, si le restaurant les affiche).</span>
            </div>
            <div className="champ"><label htmlFor="description">Description</label><textarea id="description" name="description" rows={5} defaultValue={c.description ?? ''} /></div>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'minmax(120px, auto) 1fr', gap: '6px 14px', fontSize: 14 }}>
              {c.texte_origine && <><dt style={{ fontWeight: 700 }}>Texte d’origine</dt><dd style={{ margin: 0 }}>{c.texte_origine}</dd></>}
              {c.source && <><dt style={{ fontWeight: 700 }}>Source</dt><dd style={{ margin: 0 }}>{c.source}</dd></>}
            </dl>
          </div>

          <div className="pile" style={{ gap: 10 }}>
            <h2>Sur les cartes des restaurants</h2>
            {c.vins.length ? (
              <div className="tableau"><table style={{ minWidth: 520 }}>
                <thead><tr><th>Restaurant</th><th>Vin sur la carte</th><th>Millésime</th><th className="droite">Prix</th><th>Étiquette</th><th /></tr></thead>
                <tbody>{c.vins.map((v) => (
                  <tr key={v.id}>
                    <td>{v.restaurant}</td>
                    <td><div className="vin-cell"><Vignette url={v.etiquette_url} taille={40} /><div><b>{v.libelle}</b><div className="petit discret">{v.id}{v.format !== '75 cl' ? ` · ${v.format}` : ''}</div></div></div></td>
                    <td>{v.millesime ?? '—'}</td>
                    <td className="droite" style={{ whiteSpace: 'nowrap' }}>{v.prix ? euros(v.prix) : '—'}</td>
                    <td className="col-etiquette">{(() => { const [l, k] = etatEtiquetteVin(v, true); return <Etat type={k}>{l}</Etat>; })()}
                      {v.etiquette_statut === 'echec' && v.etiquette_erreur && <div className="petit discret">{v.etiquette_erreur.slice(0, 120)}</div>}</td>
                    <td className="droite"><Link className="lien-ligne" href={`/admin/${v.restaurant_id}/carte/${encodeURIComponent(v.id)}?${new URLSearchParams({ retour: `/admin/super/vins/${encodeURIComponent(c.id)}?${new URLSearchParams({ retour })}` })}`}>Ouvrir</Link></td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="discret" style={{ margin: 0 }}>Ce vin n’est sur aucune carte pour l’instant.</p>}
          </div>

          {doublons.length > 0 && c.statut !== 'retire' && (
            <div className="carte-bo pile" style={{ gap: 10 }}>
              <h2>Doublon ?</h2>
              <p className="discret" style={{ margin: 0 }}>Si ce vin existe déjà dans la base, fusionnez-le dans celui à garder : ses vins sur les cartes y seront reliés,
                le vin gardé reprend ce qui lui manque (étiquette, appellation, cépages…), et celui-ci est retiré de la base.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
                <div className="champ" style={{ flex: '1 1 320px' }}><label htmlFor="cible">Vin à garder</label>
                  <select id="cible" name="cible" form="fusion" defaultValue="" required>
                    <option value="" disabled>Choisir…</option>
                    {doublons.map((d) => <option key={d.id} value={d.id}>{d.nom} — {d.producteur}{d.couleur ? ` · ${COULEURS.find(([k]) => k === d.couleur)?.[1] ?? d.couleur}` : ''} · {STATUT[d.statut]?.[0] ?? d.statut} · {d.cartes} carte{d.cartes > 1 ? 's' : ''}</option>)}
                  </select></div>
                <button className="btn sec" form="fusion">Fusionner</button>
              </div>
            </div>
          )}

          <div className="ligne-actions">
            {c.statut !== 'retire' && <BoutonEnvoi className="btn sec" name="decision" value="retirer" formNoValidate enCours="Retrait…">Retirer de la base</BoutonEnvoi>}
            <BoutonEnvoi className="btn sec" name="decision" value="enregistrer" enCours="Enregistrement…">Enregistrer</BoutonEnvoi>
            {c.statut !== 'valide' && <BoutonEnvoi className="btn" name="decision" value="valider" enCours="Validation…">Valider le vin</BoutonEnvoi>}
          </div>
        </section>
        <aside className="pile" style={{ gap: 16, minWidth: 0 }}>
          <PhotoEtiquette key={c.etiquette_url ?? 'sans'} url={c.etiquette_url}>
            <span className="libelle">Étiquette de la base</span>
            {(() => { const [l, k] = etatEtiquetteBase({ ...c, statuts_cartes: c.vins.map((v) => v.etiquette_statut).filter((s): s is string => Boolean(s)) }); return <Etat type={k}>{l}</Etat>; })()}
            <span className="petit discret">Reprise par les vins des cartes qui n’ont pas leur propre photo.</span>
            {/* L'étiquette de la base vaut pour tous les millésimes : les lignes de carte qui la reprennent (sans photo propre) la perdent. */}
            {c.etiquette_url && (() => {
              const n = c.vins.filter((v) => v.etiquette_source === 'cuvee').length;
              return <CaseConfirmee name="retirer_etiquette" question={`Retirer l’étiquette de la base pour tous les millésimes de ce vin ?\n\n${n
                ? `${n} ligne${n > 1 ? 's' : ''} de carte ${n > 1 ? 'la reprennent et la perdront' : 'la reprend et la perdra'} (les lignes qui ont leur propre photo la gardent).`
                : 'Aucune ligne de carte ne la reprend : aucune carte ne change.'}\n\nElle sera retirée en enregistrant la fiche.`}>
                Retirer l’étiquette de la base (tous les millésimes)</CaseConfirmee>;
            })()}
          </PhotoEtiquette>
        </aside>
      </form>
      {/* Lignes de la cave LVQNEP reliées à ce vin : en changer si ce n'est pas le bon (ex. un magnum d'une autre cuvée). */}
      {boutique.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Dans la cave LVQNEP</h2>
          {boutique.map((v) => (
            <FormulaireAdmin key={v.id} action={changerVinLvqnep.bind(null, v.id, retour)} className="ligne-actions" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <b>{[c.nom, v.millesime, v.contenance].filter(Boolean).join(' · ')}</b>
              {autresVins.length > 0 ? <>
                <select name="cuvee" defaultValue="" className="champ-liste petit" aria-label="Autre vin du producteur" style={{ maxWidth: 280 }}>
                  <option value="" disabled>Pas le bon vin ? Choisir le bon…</option>
                  {autresVins.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
                </select>
                <button className="btn sec petit">Changer de vin</button>
              </> : <span className="petit discret">Aucun autre vin de ce producteur dans la base.</span>}
            </FormulaireAdmin>))}
        </section>
      )}
      {/* Texte de la boutique des particuliers (LVQNEP), par millésime de la cave : hors du formulaire de la fiche, enregistré à part. */}
      {boutique.length > 0 && (
        <section className="carte-bo pile" style={{ gap: 10 }}>
          <h2 style={{ margin: 0 }}>Texte dans la boutique LVQNEP</h2>
          <p className="petit discret" style={{ margin: 0 }}>Le texte montré aux particuliers sous ce vin. Il est repris d’un texte déjà écrit pour le frigo d’un restaurant, sinon écrit par Pat.
            Un texte corrigé ici n’est plus jamais remplacé ; videz-le pour que Pat en écrive un nouveau.</p>
          {boutique.map((v) => (
            <FormulaireAdmin key={v.id} action={enregistrerTexteBoutique.bind(null, v.id)} className="pile" style={{ gap: 6 }}>
              <div className="ligne-actions" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
                <b>{v.libelle}{v.millesime ? ` ${v.millesime}` : ''}</b>
                <span className="petit discret">{!v.propose ? 'pas proposé aux particuliers' : v.prix == null ? 'sans prix public : absent de la boutique' : !v.texte ? 'pas encore de texte' : v.auto ? 'texte automatique' : 'texte corrigé à la main'}</span>
              </div>
              <textarea name="texte" rows={v.texte ? 6 : 2} maxLength={1500} defaultValue={v.texte ?? ''} placeholder="Pas encore de texte : Pat l’écrit, ou écrivez le vôtre." aria-label={`Texte de la boutique : ${v.libelle}`} />
              <span><button className="btn sec petit">Enregistrer ce texte</button></span>
            </FormulaireAdmin>))}
        </section>
      )}
      <FormulaireFusion action={fusionnerCuvee.bind(null, c.id)} retour={retour} />
    </>
  );
}
