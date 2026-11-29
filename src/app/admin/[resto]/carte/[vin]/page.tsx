// Fiche d'un vin dans le back-office : intitulé et champs qui le composent, producteur, prix, étiquette, présentation.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { PhotoEtiquette } from '@/components/admin/PhotoEtiquette';
import { IntituleVin } from '@/components/admin/IntituleVin';
import { BoutonSupprimer } from '@/components/admin/BoutonSupprimer';
import { Etat, Message } from '@/components/admin/Ui';
import { BoutonAction } from '@/components/admin/BoutonAction';
import { AjoutMillesime } from '@/components/admin/AjoutMillesime';
import { requete } from '@/lib/db';
import { ajouterMillesime, ecrirePresentations, enregistrerVin, pasMonVin, supprimerVin } from '../../../actions';
import { utilisateurCourant, exigerAcces } from '@/lib/admin/auth';
import { getRankingsInternes, getVinsBO, ligneNotesPat, suggestionsProducteurs } from '@/lib/admin/donnees';
import { appellationDeduite, nomDeduit, titreCarte } from '@/lib/admin/intitule';
import { autresContenances, etatEtiquette, etatProducteur } from '../etats';
import { CONTENANCES, contenanceDuFormat, ordonner } from '@/lib/contenances';
import { SelectFournisseur } from '@/components/admin/SelectFournisseur';
import { getFournisseurs, getPanier, getPrixAchat } from '@/lib/admin/stocks';
import { offresPourLaCarte } from '@/lib/admin/distributeur-vin';
import { offresDistributeurs } from '@/lib/admin/recherche-base';
import { ajouterAuPanier } from '../../../stocks-actions';
import { AjoutPanier } from '@/components/admin/Panier';
import { euros } from '@/lib/bon-commande';

const COULEURS: Record<string, string> = { bulles: 'Bulles', blanc: 'Blancs', rose: 'Rosés', rouge: 'Rouges', orange: 'Orange', doux: 'Doux', sans_alcool: 'Sans alcool' };
const BARRES = [['corps', 'Corps'], ['intensite', 'Intensité'], ['tanins', 'Tanins'], ['acidite', 'Acidité'], ['douceur', 'Douceur'], ['boise', 'Boisé']] as const;

/** Groupe de la fiche, repliable : son titre, et en bref ce qu'il contient. Les champs repliés restent envoyés. */
function Bloc({ titre, resume, ouvert = false, children }: { titre: string; resume?: string; ouvert?: boolean; children: React.ReactNode }) {
  return (
    <details className="carte-bo bloc-fiche" open={ouvert}>
      <summary><b>{titre}</b>{resume && <span className="petit discret">{resume}</span>}</summary>
      <div className="pile" style={{ gap: 12, marginTop: 12 }}>{children}</div>
    </details>
  );
}

export default async function FicheVinBO({ params, searchParams }: { params: Promise<{ resto: string; vin: string }>; searchParams: Promise<{ retour?: string; presentation?: string; ok?: string; erreur?: string }> }) {
  const { resto, vin } = await params;
  await exigerAcces(resto); // chaque page se protège : le layout ne suffit pas (rendu en parallèle)
  const id = decodeURIComponent(vin);
  const [vins, u, fournisseurs, panier] = await Promise.all([getVinsBO(resto), utilisateurCourant(), getFournisseurs(resto), getPanier(resto)]);
  const v = vins.find((x) => x.id === id);
  if (!v) notFound();
  const auPanier = panier.find((l) => l.vin_id === v.id)?.quantite ?? 0;
  // Rankings : chargés seulement pour Pat (administrateur), jamais pour un compte restaurant.
  const r = u?.admin ? (await getRankingsInternes(resto)).get(v.id) : null;
  const etoiles = r ? ` · ${ligneNotesPat(r)}` : '';
  const [pl, pk] = etatProducteur(v);
  const [el, ek] = etatEtiquette(v, true);
  const sansLien = Boolean(!v.producteur_id && v.producteur_texte && !/^non /i.test(v.producteur_texte));
  // Suggestions : pour un nom pas encore relié, ou pour corriger un producteur proposé.
  const suggestions = sansLien || v.statut_producteur === 'nouveau'
    ? (await suggestionsProducteurs(v.producteur_texte ?? v.producteur_nom)).filter((p) => p.id !== v.producteur_id && p.statut !== 'propose')
    : [];
  const autres = autresContenances(vins, v);
  const groupe = [v, ...autres];
  // Contenances cochées : celles enregistrées sur le vin, et celle de chaque ligne du vin proposée sur la carte (comme la
  // liste de la carte des vins, qui montre un prix par ligne proposée : un magnum présent là doit l'être ici aussi).
  const cochees = ordonner([...v.contenances, ...groupe.filter((x) => x.disponible).map((x) => contenanceDuFormat(x.format)),
    ...(groupe.some((x) => x.disponible && x.prix_verre != null) ? ['verre'] : [])]);
  // Magnum : proposé seulement quand le vin en a un (les cases demandées sont bouteille, ½, ¼ et verre).
  const cases = CONTENANCES.filter((c) => c.code !== 'magnum' || cochees.includes('magnum') || groupe.some((x) => contenanceDuFormat(x.format) === 'magnum'));
  // Prix de chaque contenance : la ligne du vin dans cette contenance (le verre : prix au verre).
  const prixDe = (code: string) => code === 'verre'
    ? groupe.find((x) => x.prix_verre != null)?.prix_verre ?? null
    : groupe.find((x) => contenanceDuFormat(x.format) === code)?.prix ?? null;
  const profil = (v.profil_degustation ?? {}) as Record<string, number | null>;
  // Ouvert depuis « Vins de la base » (super-admin) : on y revient après l'enregistrement, pas sur la carte du restaurant.
  const depuisBase = (await searchParams).retour;
  const enCoursPresentation = (await searchParams).presentation === 'en_cours';
  const versBase = depuisBase?.startsWith('/admin/super/vins') ? depuisBase : null;
  // Ouvert depuis la page Vins (Base des vins) : même fiche, avec le stock et la commande ; retour sur cette page.
  const depuisVins = depuisBase === `/admin/${resto}/stocks`;
  const retour = versBase ?? (depuisVins ? `/admin/${resto}/stocks` : `/admin/${resto}/carte?${new URLSearchParams({ c: v.couleur, vin: v.id })}`);
  const offre = depuisVins ? (await offresPourLaCarte(resto)).get(v.id) : undefined;
  const fournisseur = fournisseurs.find((f) => f.id === v.fournisseur_id);
  // Distributeur Quid Vinum : le prix d'achat est celui de son catalogue pour ce restaurant (non modifiable).
  const prixQv = depuisVins && fournisseur?.distributeur_id && v.distributeur_vin_id ? (await offresDistributeurs(resto, { vins: [v.distributeur_vin_id] }))[0]?.prix ?? null : null;
  const achat = depuisVins ? (prixQv ?? (await getPrixAchat(resto)).get(v.id)) : undefined;
  const affiche = titreCarte({ ...v, producteur: v.producteur_texte && !/^non /i.test(v.producteur_texte) ? v.producteur_texte : v.producteur_nom });
  const producteurAffiche = v.producteur_texte && /^non /i.test(v.producteur_texte) ? '' : v.producteur_texte ?? v.producteur_nom ?? '';
  // Vin reconnu dans la base de Pat : le restaurant voit le producteur et le vin de la base, sans les modifier ;
  // il peut indiquer le millésime, ou dire « Pas mon vin ». Pat (super-admin) garde la fiche complète.
  const verrouille = v.reconnaissance === 'reconnu' && !u?.admin;
  const [base] = verrouille ? await requete<{ producteur_id: string; producteur: string; region: string | null; sous_region: string | null; pays: string | null; localisation: string | null;
    cuvee: string; appellation: string | null; couleur: string | null; cepages: string | null; garde: string | null; description: string | null }>(
    `select p.id as producteur_id, p.nom as producteur, p.region, p.sous_region, p.pays, p.localisation, c.nom as cuvee, coalesce(t.nom, c.appellation_texte) as appellation,
            c.couleur::text as couleur, c.cepages, c.garde, c.description
       from vin_carte v join cuvee c on c.id = v.cuvee_id join producteur p on p.id = c.producteur_id left join terroir t on t.id = c.appellation_id
      where v.id = $1 and v.restaurant_id = $2`, [v.id, resto]) : [];
  const { ok, erreur } = await searchParams;
  // Autres millésimes du même vin dans Ma cave (même intitulé et même couleur), un lien par millésime.
  const autresMillesimes = [...new Map(vins.filter((x) => x.libelle === v.libelle && x.couleur === v.couleur && (x.millesime ?? '') !== (v.millesime ?? ''))
    .map((x) => [x.millesime ?? '', x] as const)).values()].sort((a, b) => (a.millesime ?? '').localeCompare(b.millesime ?? ''));
  // Autre millésime du même vin : une nouvelle ligne dans Ma cave (copie du vin, sans stock).
  const autreMillesime = <AjoutMillesime action={ajouterMillesime.bind(null, resto, v.id, depuisBase ?? null)} />;

  return (
    <>
      <Link href={retour} className="lien-ligne" style={{ minHeight: 0, marginBottom: -8 }}>{versBase ? '← Vins de la base' : depuisVins ? '← Ma cave' : <>← Carte des vins · {COULEURS[v.couleur] ?? v.couleur}</>}</Link>
      <header className="bo-entete">
        <div>
          {/* Code interne du vin : super-admin seulement. */}
          <span className="surtitre">{[u?.admin ? v.id : null, v.section].filter(Boolean).join(' · ')}</span>
          {/* Comme dans l'app : nom du vin et millésime, puis producteur, appellation et cépages. */}
          <h1>{affiche.titre}</h1>
          {affiche.sousTitre && <p style={{ margin: '4px 0 0', color: 'var(--discret)' }}>{affiche.sousTitre}</p>}
        </div>
      </header>

      <Message ok={ok} erreur={erreur} />
      <FormulaireAdmin key={v.id} action={enregistrerVin.bind(null, resto, v.id)} className="fiche-vin">
        {(versBase || depuisVins) && <input type="hidden" name="retour" value={versBase ?? `/admin/${resto}/stocks`} />}
        <section className="pile" style={{ gap: 12, minWidth: 0 }}>
          {/* Chaque groupe se replie (flèche) : on n'affiche que ce que l'on modifie. */}
          {verrouille && base ? (
            <section className="carte-bo pile" style={{ gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <b>Fiche du vin</b>
                {/* Reconnu, et juste dessous le petit bouton « Pas mon vin ». */}
                <span className="pile" style={{ gap: 6, alignItems: 'flex-end' }}>
                  <span className="pastille-reconnu" style={{ marginTop: 0 }}>✓ Vérifié par Quid Vinum</span>
                  <BoutonAction action={pasMonVin.bind(null, resto, v.id, depuisBase ?? null)} libelle="Ce n’est pas mon vin" className="btn rouge tout-petit"
                    question="Ce n’est pas votre vin ? Il reprendra le nom lu sur votre carte et repassera « Vérification en cours par Quid Vinum »." />
                </span>
              </div>
              <dl className="infos-base">
                {/* Le producteur : sa fiche (base de Quid Vinum), en lecture. */}
                <dt>Producteur</dt><dd><Link href={`/admin/${resto}/producteurs/${encodeURIComponent(base.producteur_id)}?${new URLSearchParams({ vin: v.id, ...(depuisBase ? { retour: depuisBase } : {}) })}`} className="btn sec petit">{base.producteur} →</Link></dd>
                {(base.region || base.pays) && <><dt>Région</dt><dd>{[base.sous_region, base.region, base.pays].filter(Boolean).join(' · ')}</dd></>}
                {base.localisation && <><dt>Situation</dt><dd>{base.localisation}</dd></>}
                <dt>Vin</dt><dd>{base.cuvee}</dd>
                {base.appellation && <><dt>Appellation</dt><dd>{base.appellation}</dd></>}
                <dt>Catégorie</dt><dd>{COULEURS[base.couleur ?? v.couleur] ?? COULEURS[v.couleur]}</dd>
                {base.cepages && <><dt>Cépages</dt><dd>{base.cepages}</dd></>}
                {base.garde && <><dt>Garde</dt><dd>{base.garde}</dd></>}
                {base.description && <><dt>Description</dt><dd>{base.description}</dd></>}
              </dl>
            </section>
          ) : null}
          {verrouille && base ? (
            // Millésime : sa propre fiche, sous celle du vin ; les autres millésimes de ce vin dans Ma cave, et l'ajout d'un millésime.
            <section className="carte-bo pile" style={{ gap: 12 }}>
              <b>Millésime</b>
              <dl className="infos-base" style={{ alignItems: 'center' }}>
                <dt>Cette bouteille</dt>
                <dd><input id="millesime" name="millesime" defaultValue={v.millesime ?? ''} placeholder="Ex. 2022" maxLength={20} className="champ-fiche" aria-label="Millésime" /></dd>
                {autresMillesimes.length > 0 && <><dt>Dans Ma cave</dt>
                  <dd className="ligne-actions">{autresMillesimes.map((x) => (
                    <Link key={x.id} href={`/admin/${resto}/carte/${encodeURIComponent(x.id)}${depuisBase ? `?${new URLSearchParams({ retour: depuisBase })}` : ''}`} className="pastille-recherche">{x.millesime ?? 'Sans millésime'}</Link>))}</dd></>}
              </dl>
              {autreMillesime}
            </section>
          ) : (<>
            {/* Vin lu sur la carte, pas encore validé : le restaurant complète sa fiche ; il reste en attente jusqu'à la validation de Quid Vinum. */}
            {v.reconnaissance === 'en_attente' && (
              <div className="carte-bo ligne-actions" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="petit">Complétez les informations du producteur et du vin, puis enregistrez : Quid Vinum les vérifiera.</span>
                <span className="pastille-attente" style={{ marginTop: 0 }}>Vérification en cours par Quid Vinum</span>
              </div>
            )}
          <Bloc titre="Producteur" resume={producteurAffiche || 'À préciser'} ouvert={Boolean(sansLien || suggestions.length || (pk === 'attention' && v.a_verifier))}>
            <div className="champ">
              <label htmlFor="producteur_texte">Nom du producteur sur votre carte</label>
              <input id="producteur_texte" name="producteur_texte" placeholder="Nom du domaine ou de la maison" defaultValue={producteurAffiche} />
            </div>
            {v.producteur_id && (
              <label className="case"><input type="radio" name="producteur_choix" value={v.producteur_id} defaultChecked />
                <span><b>{v.producteur_nom}</b>{u?.admin && <small>{pl}{etoiles}</small>}</span></label>
            )}
            {/* Super-admin seulement : la fiche complète du producteur dans la base de Pat. */}
            {u?.admin && v.producteur_id && (
              <Link href={`/admin/super/producteurs/${encodeURIComponent(v.producteur_id)}`} target="_blank" className="petit">Fiche complète du producteur (super-admin) →</Link>
            )}
            {/* Super-admin seulement : notes de la base de Pat utilisées pour ce vin (jamais montrées au restaurant). */}
            {r && (
              <div className="petit" style={{ border: '1px dashed var(--ligne, #AFB0AE)', borderRadius: 8, padding: '8px 10px' }}>
                <b>Notes de Pat (super-admin)</b> : producteur {r.note_producteur ?? '—'}{r.note_vin !== null ? ` · vin ${r.note_vin} (remplace celle du producteur)` : ''} · terroir {r.ranking_terroir ?? '—'}
                {' '}→ compte pour <b>{r.ranking_producteur ?? 0}</b> dans le score.
                {r.cuvee_id
                  ? <> <Link href={`/admin/super/vins/${encodeURIComponent(r.cuvee_id)}`} target="_blank">Note du vin →</Link></>
                  : ' Vin pas encore dans la base : la note du producteur s’applique.'}
              </div>
            )}
            {!v.producteur_id && sansLien && suggestions.length > 0 && (
              <p className="message" style={{ background: 'var(--ocre-fond)', color: 'var(--ocre)' }}>Nous connaissons des producteurs au nom proche : choisissez le bon, ou gardez le vôtre.</p>
            )}
            {suggestions.map((p) => (
              <label key={p.id} className="case"><input type="radio" name="producteur_choix" value={p.id} />
                <span>{p.nom}<small>{[p.region, p.pays].filter(Boolean).join(' · ')}{u?.admin ? (p.statut === 'propose' ? ' · nouveau producteur' : ' · déjà référencé') : ''}</small></span></label>
            ))}
            {sansLien && (
              <label className="case"><input type="radio" name="producteur_choix" value="nouveau" />
                <span>Nouveau producteur : « {v.producteur_texte} »<small>Producteur nouveau pour nous : nous l’ajoutons</small></span></label>
            )}
            <span className="aide" style={{ fontSize: 12.5, color: 'var(--discret)' }}>Écrivez le nom du producteur : nous le retrouvons pour vous.</span>
            {pk === 'attention' && v.a_verifier && <p className="message" style={{ background: 'var(--ocre-fond)', color: 'var(--ocre)', margin: 0 }}>À vérifier : {v.a_verifier}</p>}
          </Bloc>

          <Bloc titre="Vin" resume={[v.libelle, v.millesime, COULEURS[v.couleur]].filter(Boolean).join(' · ')}>
            <div className="champ" style={{ maxWidth: 260 }}><label htmlFor="couleur">Couleur</label>
              <select id="couleur" name="couleur" defaultValue={v.couleur}>{Object.entries(COULEURS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <IntituleVin initial={v.libelle} />
            <div className="champs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' }}>
              <div className="champ"><label htmlFor="appellation_texte">Appellation</label>
                <input id="appellation_texte" name="appellation_texte" placeholder="Ex. Chablis" defaultValue={v.appellation_texte ?? appellationDeduite(v.vin_texte, v.appellation_nom)} /></div>
              <div className="champ"><label htmlFor="nom_vin">Nom du vin</label>
                <input id="nom_vin" name="nom_vin" placeholder="Ex. Saint-Pierre (laisser vide s’il n’en a pas)" defaultValue={v.nom_vin ?? nomDeduit(v.vin_texte)} /></div>
              <div className="champ"><label htmlFor="cepages">Cépage(s)</label>
                <input id="cepages" name="cepages" placeholder="Ex. Chardonnay" defaultValue={v.cepages ?? ''} /></div>
            </div>
            <div className="champ" style={{ maxWidth: 240 }}><label htmlFor="millesime">Millésime</label><input id="millesime" name="millesime" defaultValue={v.millesime ?? ''} /></div>
            {autreMillesime}
          </Bloc>

          </>)}

          <Bloc titre="Prix et contenances" resume={cochees.length ? cases.filter((c) => cochees.includes(c.code)).map((c) => `${c.libelle}${prixDe(c.code) != null ? ` ${String(prixDe(c.code)).replace('.', ',')} €` : ''}`).join(' · ') : 'Aucune contenance cochée'}>
            <input type="hidden" name="contenances_envoyees" value="1" />
            <div className="pile" style={{ gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Contenances disponibles et prix</span>
              {cases.map((c) => (
                <div key={c.code} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label className="case" style={{ margin: 0, width: 150 }}><input type="checkbox" name="contenances" value={c.code} defaultChecked={cochees.includes(c.code)} /><span>{c.libelle}</span></label>
                  <div className="champ" style={{ margin: 0, width: 120 }}>
                    <input name={`prix_${c.code}`} inputMode="decimal" aria-label={`Prix ${c.libelle.toLowerCase()} (€)`} placeholder="Prix"
                      defaultValue={prixDe(c.code) ?? ''} />
                  </div>
                  <span className="discret">€{c.code === 'verre' ? ' le verre' : ''}</span>
                </div>
              ))}
              <span className="aide" style={{ fontSize: 12.5, color: 'var(--discret)' }}>Cochez les contenances servies et indiquez leur prix : chacune apparaît sur la carte de l’app.</span>
            </div>
          </Bloc>

          <Bloc titre="Sur ma carte, coup de cœur, bio, nature" resume={[groupe.some((x) => x.disponible) ? 'Sur ma carte' : 'Pas sur ma carte', v.coup_de_coeur ? 'Coup de cœur' : '', groupe.some((x) => x.bio) ? 'Bio' : '', groupe.some((x) => x.nature) ? 'Nature' : ''].filter(Boolean).join(' · ')}>
            <div>
              <label className="case"><input type="checkbox" name="disponible" defaultChecked={groupe.some((x) => x.disponible)} /><span>Sur ma carte<small>Décochez en cas de rupture : Pat ne le propose plus</small></span></label>
              <label className="case"><input type="checkbox" name="coup_de_coeur" defaultChecked={v.coup_de_coeur} /><span>Coup de cœur de la maison<small>Petit cœur ♥ dans l’app ; si la catégorie « Coups de cœur » est choisie dans Apparence, il n’apparaît que là.</small></span></label>
              <input type="hidden" name="bio_nature_envoyes" value="1" />
              <label className="case"><input type="checkbox" name="bio" defaultChecked={groupe.some((x) => x.bio)} /><span>Vin bio<small>Petite feuille verte dans l’app et sur la carte imprimée.</small></span></label>
              <label className="case"><input type="checkbox" name="nature" defaultChecked={groupe.some((x) => x.nature)} /><span>Vin nature<small>Petite grappe verte dans l’app et sur la carte imprimée.</small></span></label>
            </div>
          </Bloc>

          <Bloc titre={depuisVins ? 'Distributeur, stock et commande' : 'Distributeur'} resume={[fournisseur?.nom ?? 'Aucun distributeur', `${v.stock} en stock`, v.en_commande ? `${v.en_commande} en commande` : ''].filter(Boolean).join(' · ')} ouvert={depuisVins}>
          {/* Fournisseur du vin (gestion des stocks) : on peut en ajouter un en le nommant. Depuis la page Vins : stock et commande aussi. */}
          {depuisVins ? (
            <div className="pile" style={{ gap: 12 }}>
              <input type="hidden" name="fournisseur_envoye" value="1" />
              <input type="hidden" name="stock_envoye" value="1" />
              <div className="champs" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))' }}>
                <div className="champ"><label>En stock (bouteilles)</label><span className="prix-fixe" style={{ alignItems: 'flex-start' }}>{v.stock}<small><Link href={`/admin/${resto}/inventaire`}>à changer dans l’inventaire</Link></small></span></div>
                <div className="champ"><label>En commande</label><span className="prix-fixe" style={{ alignItems: 'flex-start' }}>{v.en_commande}<small><Link href={`/admin/${resto}/commandes`}>suit vos commandes</Link></small></span></div>
                {fournisseur?.distributeur_id
                  ? <div className="champ"><label>Prix d’achat HTVA</label><span className="prix-fixe" style={{ alignItems: 'flex-start' }}>{achat != null ? euros(achat) : '—'}<small>prix du catalogue Quid Vinum, non modifiable</small></span></div>
                  : <div className="champ"><label htmlFor="prix_achat">Prix d’achat HTVA (€)</label><input id="prix_achat" name="prix_achat" inputMode="decimal" defaultValue={achat != null ? achat.toFixed(2).replace('.', ',') : ''} placeholder="—" /></div>}
              </div>
              <div className="champ" style={{ margin: 0 }}><label>Distributeur</label>
                <SelectFournisseur nom="fournisseur" fournisseurs={fournisseurs} valeur={v.fournisseur_id} /></div>
              {offre && <div className="petit offre-qv">Disponible chez <b>{offre.distributeur}</b>{offre.prix != null ? ` · ${euros(offre.prix)} HTVA` : ''}</div>}
              {/* Commande : avec le panier (page Vins), jamais un bouton « Commander chez … ». */}
              <div className="champ" style={{ margin: 0 }}><label>Panier</label>
                <AjoutPanier ajouter={ajouterAuPanier.bind(null, resto, v.id)} libelle={v.libelle} dansPanier={auPanier} champFournisseur="fournisseur" /></div>
            </div>
          ) : (
            <div className="champ" style={{ margin: 0 }}>
              <input type="hidden" name="fournisseur_envoye" value="1" />
              <SelectFournisseur nom="fournisseur" fournisseurs={fournisseurs} valeur={v.fournisseur_id} />
              <span className="aide">Le stock de ce vin et ses commandes se gèrent dans <Link href={`/admin/${resto}/stocks`}>Gestion de cave › Ma cave</Link> : {v.stock} bouteille{v.stock > 1 ? 's' : ''} en stock{v.en_commande ? `, ${v.en_commande} en commande` : ''}.</span>
            </div>
          )}

          </Bloc>

          <Bloc titre="Présentation (app et carte imprimée)" resume={v.presentation_carte_perso || v.presentation_carte ? "Texte prêt" : enCoursPresentation ? "Pat l’écrit…" : "Pas encore de texte"} ouvert={enCoursPresentation}>
          <div className="champ" style={{ margin: 0 }}>
            <label htmlFor="presentation_carte_perso" className="sr-only">Présentation (app et carte imprimée)</label>
            <textarea id="presentation_carte_perso" name="presentation_carte_perso" rows={5} defaultValue={v.presentation_carte_perso ?? ''} placeholder={v.presentation_carte ?? 'Trois phrases : le lieu ou le vigneron, le style du vin, ce avec quoi il brille à table.'} />
            <span className="aide">{v.presentation_carte ? 'Laissez vide pour garder le texte de Pat (en grisé) ; écrivez pour le remplacer.' : '3 phrases courtes (3 à 4 lignes).'}</span>
            {!v.presentation_carte && !v.presentation_carte_perso && groupe.some((x) => x.disponible) && (
              <span><button formAction={ecrirePresentations.bind(null, resto, v.id, depuisBase ?? null)} formNoValidate className="btn sec petit">Demander à Pat d’écrire le texte</button>
                <span className="petit discret"> {enCoursPresentation ? 'Pat l’écrit : rechargez la page dans quelques minutes.' : ''}</span></span>
            )}
          </div>

          </Bloc>

          <div className="ligne-actions">
            <button type="submit" className="btn">Enregistrer</button>
            <BoutonSupprimer action={supprimerVin.bind(null, resto, v.id, depuisVins)} libelle="Supprimer ce vin"
              question={depuisVins ? `Supprimer « ${v.libelle} » de vos vins (toutes ses contenances) et de votre carte ? Ses accords seront supprimés aussi. Cette action est définitive.`
                : `Supprimer « ${v.libelle} » de votre carte ? Ses accords seront supprimés aussi. Cette action est définitive.`} />
          </div>
        </section>

        <aside className="pile" style={{ gap: 16, minWidth: 0 }}>
          {/* Clé = adresse de l'étiquette : après l'enregistrement, l'aperçu laisse place à la photo enregistrée. */}
          <PhotoEtiquette key={v.etiquette_url ?? 'sans'} url={v.etiquette_url}>
            <span className="libelle">Étiquette</span>
            {(u?.admin || el !== 'Base de Pat') && <Etat type={ek}>{el}</Etat>}
            {u?.admin && v.etiquette_statut === 'echec' && v.etiquette_erreur && <span className="petit discret">Motif : {v.etiquette_erreur}</span>}
          </PhotoEtiquette>
          {BARRES.some(([k]) => typeof profil[k] === 'number') && (
            <div className="carte-bo pile" style={{ gap: 8 }}>
              <span className="libelle" style={{ fontSize: 13, fontWeight: 700 }}>Profil de dégustation</span>
              {BARRES.filter(([k]) => typeof profil[k] === 'number').map(([k, l]) => (
                <div key={k} className="jauge"><span>{l}</span><span className="barres" role="img" aria-label={`${l} ${profil[k]} sur 5`}>{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < (profil[k] ?? 0) ? 'plein' : ''} />)}</span></div>
              ))}
            </div>
          )}
        </aside>
      </FormulaireAdmin>
    </>
  );
}
