// Super-admin — LVQNEP, le distributeur de Pat : son stock et ses prix (achat, restaurants, particuliers).
// Le stock ne se change que par l'inventaire, comme pour un restaurant.
import Link from 'next/link';
import { ajouterVinLvqnep, enregistrerPrixLvqnep } from '../lvqnep-actions';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete, Message, Vignette } from '@/components/admin/Ui';
import { exigerAdmin } from '@/lib/admin/auth';
import { ilYA } from '@/lib/admin/inventaire';
import { euros } from '@/lib/bon-commande';
import { requete } from '@/lib/db';
import { sansAccents } from '@/lib/distributeurs/tarif';
import { htva, marge, valeurStock } from '@/lib/lvqnep/calculs';
import { lvqnep, vinsLvqnep } from '@/lib/lvqnep/donnees';

export const dynamic = 'force-dynamic';

const COULEURS: [string, string][] = [['bulles', 'Bulles'], ['blanc', 'Blancs'], ['rose', 'Rosés'], ['orange', 'Orange'], ['rouge', 'Rouges'], ['doux', 'Doux'], ['sans_alcool', 'Sans alcool']];
const virgule = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','));
const pourcent = (n: number | null) => (n == null ? '—' : `${String(n).replace('.', ',')} %`);
const date = (d: string) => new Date(d).toLocaleString('fr-BE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Brussels' });

export default async function Lvqnep({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string; q?: string }> }) {
  await exigerAdmin();
  const sp = await searchParams;
  const d = await lvqnep();
  if (!d) return <><Entete titre="LVQNEP" /><Message erreur="Le distributeur LVQNEP est introuvable dans les Distributeurs." /></>;
  const [tous, producteurs, inventaires] = await Promise.all([vinsLvqnep(d.id),
    requete<{ nom: string }>(`select distinct nom from producteur where statut <> 'retire' order by nom`),
    requete<{ id: string; fait_le: string; par: string | null; vins: number; changes: number }>(
      'select id, fait_le::text, par, vins, changes from distributeur_inventaire where distributeur_id = $1 order by fait_le desc limit 5', [d.id])]);
  const q = sansAccents(sp.q?.trim() ?? '');
  const vins = tous.filter((v) => !q || sansAccents(`${v.producteur ?? ''} ${v.libelle} ${v.millesime ?? ''}`).includes(q));
  const connues = new Set(COULEURS.map(([k]) => k));
  const groupes = [...COULEURS.map(([k, l]) => ({ titre: l, vins: vins.filter((v) => v.couleur === k) })),
    { titre: 'Autres', vins: vins.filter((v) => !v.couleur || !connues.has(v.couleur)) }].filter((g) => g.vins.length);
  const bouteilles = tous.reduce((s, v) => s + v.stock, 0), enFrigo = tous.reduce((s, v) => s + v.en_frigo, 0);
  const sansAchat = tous.filter((v) => v.stock > 0 && v.prix_achat == null).length;

  return (
    <>
      <Entete titre="LVQNEP — stock et prix" texte="Votre distributeur : le stock de chaque vin, son prix d’achat et ses prix de vente.">
        <Link href="/admin/super/lvqnep/inventaire" className="btn">Faire l’inventaire</Link>
        <Link href={`/admin/super/distributeurs/${d.id}`} className="btn fantome">Fiche du distributeur</Link>
      </Entete>
      <Message ok={sp.ok} erreur={sp.erreur} />
      <p className="petit" style={{ margin: 0 }}>
        <b>{tous.length}</b> vin{tous.length > 1 ? 's' : ''} ({tous.filter((v) => v.vente_restaurant).length} proposé{tous.filter((v) => v.vente_restaurant).length > 1 ? 's' : ''} aux restaurants, {tous.filter((v) => v.vente_particuliers).length} aux particuliers, {tous.filter((v) => v.frigo).length} en frigo) · <b>{bouteilles}</b> bouteille{bouteilles > 1 ? 's' : ''} en stock, pour <b>{euros(valeurStock(tous))}</b> au prix d’achat
        {enFrigo > 0 && <> · <b>{enFrigo}</b> en consignation dans les frigos</>}
        {' · '}{d.inventaire_le ? <>dernier inventaire : <b>{ilYA(d.inventaire_le)}</b></> : <b>aucun inventaire pour l’instant</b>}.
        {sansAchat > 0 && <> <span style={{ color: 'var(--rouge)' }}>{sansAchat} vin{sansAchat > 1 ? 's' : ''} en stock sans prix d’achat : {sansAchat > 1 ? 'ils ne comptent' : 'il ne compte'} pas dans la valeur.</span></>}
      </p>
      <form className="rangee" style={{ gap: 8 }}>
        <input name="q" defaultValue={sp.q ?? ''} placeholder="Chercher un vin ou un producteur" aria-label="Chercher un vin" style={{ maxWidth: 320 }} />
        <button className="btn sec">Chercher</button>
        {sp.q && <Link href="/admin/super/lvqnep" className="btn fantome">Tout voir</Link>}
      </form>
      {!tous.length && <p className="discret">Aucun vin proposé par LVQNEP pour l’instant : ajoutez-les dans la fiche du distributeur.</p>}
      {groupes.length > 0 && (
        <FormulaireAdmin action={enregistrerPrixLvqnep} className="pile" style={{ gap: 12 }}>
          <p className="petit discret" style={{ margin: 0 }}>Achat et prix restaurant : hors TVA. Prix public : TVA comprise ({'21 %'}). La marge est calculée sur le prix de vente hors TVA.
            Le prix restaurant est celui du tarif ; un prix convenu avec un restaurant (frigo) ou sa remise s’y appliquent ensuite. Le stock se change par l’inventaire. Le millésime se corrige dans sa colonne ; pour un nouveau millésime à côté de l’ancien, ajoutez un vin.
            « Restaurants » coché : le vin est dans la liste de prix du distributeur, les restaurants peuvent le commander. Décoché, il reste ici, en stock. « Particuliers » : pour le futur catalogue. « Frigo » : le vin peut aller dans un frigo connecté, il est proposé dans « Tags et bouteilles ».</p>
          <div className="tableau">
            <table style={{ minWidth: 1160 }}>
              <thead><tr><th>Vin</th><th>Millésime</th><th className="droite">Stock</th><th className="droite">Achat HTVA</th><th className="droite">Restaurant HTVA</th><th className="droite">Marge</th><th className="droite">Public TVAC</th><th className="droite">Marge</th>
                <th title="Proposé à la vente aux restaurants : dans la liste de prix du distributeur">Restaurants</th><th title="Proposé à la vente aux particuliers">Particuliers</th><th title="Proposé en frigo connecté : il peut être choisi dans Tags et bouteilles">Frigo</th></tr></thead>
              {groupes.map((g) => (
                <tbody key={g.titre}>
                  <tr className="rubrique"><td colSpan={11}><b className="rubrique-carte">{g.titre}</b></td></tr>
                  {g.vins.map((v) => (
                    <tr key={v.id}>
                      <td><div className="vin-cell"><Vignette url={v.etiquette_url} taille={36} /><div>
                        <div className="nom"><b>{v.libelle}</b></div>
                        <div className="petit discret">{[v.producteur, v.contenance].filter(Boolean).join(' · ')}</div></div></div>
                        <input type="hidden" name={`vu_${v.id}`} value="1" /></td>
                      <td><input name={`mil_${v.id}`} defaultValue={v.millesime ?? ''} inputMode="numeric" maxLength={4} placeholder="—" aria-label={`Millésime : ${v.libelle}`} style={{ width: 64, textAlign: 'center' }} /></td>
                      <td className="droite"><b>{v.stock}</b>{v.en_frigo > 0 && <div className="petit discret">+ {v.en_frigo} en frigo</div>}</td>
                      <td className="droite"><input name={`achat_${v.id}`} defaultValue={virgule(v.prix_achat)} inputMode="decimal" placeholder="—" aria-label={`Prix d’achat : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite"><input name={`resto_${v.id}`} defaultValue={virgule(v.prix_restaurant)} inputMode="decimal" placeholder="—" aria-label={`Prix restaurant : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite petit">{pourcent(marge(v.prix_achat, v.prix_restaurant))}</td>
                      <td className="droite"><input name={`public_${v.id}`} defaultValue={virgule(v.prix_public)} inputMode="decimal" placeholder="—" aria-label={`Prix public : ${v.libelle}`} style={{ width: 84, textAlign: 'right' }} /></td>
                      <td className="droite petit">{pourcent(marge(v.prix_achat, htva(v.prix_public)))}</td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vr_${v.id}`} defaultChecked={v.vente_restaurant} aria-label={`Proposé aux restaurants : ${v.libelle}`} /></td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vp_${v.id}`} defaultChecked={v.vente_particuliers} aria-label={`Proposé aux particuliers : ${v.libelle}`} /></td>
                      <td style={{ textAlign: 'center' }}><input type="checkbox" name={`vf_${v.id}`} defaultChecked={v.frigo} aria-label={`Proposé en frigo : ${v.libelle}`} /></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <span><button className="btn">Enregistrer</button></span>
        </FormulaireAdmin>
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
        <p className="petit discret" style={{ margin: '10px 0 0' }}>Photo, appellation et rattachement à la base se règlent dans la fiche du distributeur.</p>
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
    </>
  );
}
