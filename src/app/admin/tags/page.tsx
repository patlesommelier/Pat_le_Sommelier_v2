// Tags et bouteilles (super-admin, page à part pensée pour le téléphone : sans le menu latéral) : choisir un vin du frigo dans le catalogue LVQNEP, puis
// scanner une ou plusieurs bouteilles ; l'identifiant NFC (UID) de chacune est associé à ce vin.
import Link from 'next/link';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { derniersTags, nomVin, tagsDeLaSeance, verdictTag, vinsDuFrigo } from '@/lib/centiloc/appairage';
import { lireSeance } from '@/lib/centiloc/seance';
import { lienVersQuidVinum } from '@/lib/centiloc/lien';
import { centilocConfigure } from '@/lib/centiloc/client';
import { cookies } from 'next/headers';
import { listerAcces } from '@/lib/app-iphone/acces';
import { adresseSite } from '@/lib/comptes/comptes';
import { associerSaisie, commencerSeance, creerAccesApp, lierTousLesTags, retirerAccesApp, retirerAssociation, terminerSeance } from '../super/tags-actions';
import { Scanner } from './Scanner';
import { ChoixVin } from './ChoixVin';

export const dynamic = 'force-dynamic';

const jourHeure = (iso: string) => new Date(iso).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' });

export default async function Tags({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const u = await exigerAdmin();
  const [vins, seance, [compte]] = await Promise.all([vinsDuFrigo(requete), lireSeance(),
    requete<{ total: number; lies: number; associes: number }>(
      `select count(*)::int as total, count(*) filter (where lien like '%/t/%')::int as lies, count(*) filter (where distributeur_vin_id is not null)::int as associes
         from centiloc_tag where etat <> 'DELETED'`)]);
  const vin = seance ? vins.find((v) => v.lignes.some((l) => l.id === seance.vin)) : undefined;
  const associes = seance && vin ? await tagsDeLaSeance(requete, u.email, seance.depuis) : [];
  const tagScanne = (await searchParams).tag;
  const derniers = await derniersTags(requete);
  // Le dernier relevé Centiloc : sans lui, aucun tag n'entre dans un frigo suivi par Quid Vinum.
  const [releve] = await requete<{ reussi_le: string | null; erreur: string | null; tente_le: string | null }>(
    `select reussi_le::text, erreur, tente_le::text from centiloc_releve where id = 1`);
  const releveAffiche = releve ? { ...releve, reussi_le: releve.reussi_le ? jourHeure(releve.reussi_le) : null } : null;
  // App iPhone : ses accès, et le code qui vient d'être créé (montré une seule fois, deux minutes).
  const [acces, codeNeuf, adresse] = [await listerAcces(requete), (await cookies()).get('qv_code_app')?.value ?? null, await adresseSite('/admin')];
  return (
    <div className="bo" style={{ justifyContent: 'center' }}>
    <main className="bo-main" style={{ flex: '0 1 600px', padding: '20px 16px 48px', gap: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Tags et bouteilles</h1>
        <Link href="/admin/super" className="petit">Super-admin</Link>
      </header>
      <p className="discret" style={{ margin: 0 }}>Scannez vos tags NFC pour les associer aux vins.</p>
      {!vin && (
        <section className="carte-bo pile" style={{ gap: 12 }}>
          <h2 style={{ margin: 0 }}>Choisissez un vin</h2>
          {tagScanne && <p className="petit" style={{ margin: 0 }}>Vous venez de scanner le tag <b>{tagScanne}</b> sans vin choisi. Choisissez le vin, puis scannez-le à nouveau.</p>}
          {!vins.length && <p style={{ margin: 0 }}>Aucun vin du catalogue LVQNEP n’est coché « peut aller dans le frigo ».</p>}
          {vins.length > 0 && (
            <FormulaireAdmin action={commencerSeance} className="pile" style={{ gap: 12 }}><ChoixVin vins={vins} /></FormulaireAdmin>)}
          <p className="petit discret" style={{ margin: 0 }}>La liste vient du catalogue LVQNEP : cochez « Frigo » sur un vin
            {' dans '}<Link href="/admin/super/lvqnep">la cave de LVQNEP</Link> pour l’y ajouter.</p>
        </section>)}
      {vin && seance && (
        <>
          <section className="carte-bo pile" style={{ gap: 10 }}>
            <span className="petit" style={{ color: '#EB4A1F', fontWeight: 700 }}>Vin sélectionné</span>
            <h2 style={{ margin: 0 }}>{nomVin({ libelle: vin.libelle, millesime: seance.millesime })}{seance.millesime == null ? ' (sans millésime)' : ''}</h2>
            {vin.producteur && <span className="discret">{vin.producteur}</span>}
            <FormulaireAdmin action={terminerSeance}><button className="btn fantome petit" style={{ paddingLeft: 0 }}>Terminer et choisir un autre vin</button></FormulaireAdmin>
          </section>
          <section className="carte-bo pile" style={{ gap: 12 }}>
            <h2 style={{ margin: 0 }}>Scannez les bouteilles</h2>
            <p style={{ margin: 0 }}><b>Sur iPhone :</b> approchez le haut du téléphone de la bouteille, puis touchez la notification. La bouteille est associée dès que la page s’ouvre. Recommencez pour la suivante.</p>
            <Scanner />
            <FormulaireAdmin action={associerSaisie} className="pile" style={{ gap: 8 }}>
              <label className="pile" style={{ gap: 4 }}><span className="petit">Ou saisissez l’identifiant du tag (UID)</span>
                <input name="uid" required autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="04A2B3C4D5E680" style={{ fontSize: 16, fontFamily: 'ui-monospace, monospace' }} /></label>
              <label className="petit" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="remplacer" /> Remplacer si ce tag a déjà un autre vin</label>
              <span><button className="btn fantome">Associer ce tag</button></span>
            </FormulaireAdmin>
          </section>
          <section className="carte-bo pile" style={{ gap: 8 }}>
            <h2 style={{ margin: 0 }}>Tags scannés ({associes.length})</h2>
            {!associes.length && <p className="discret" style={{ margin: 0 }}>Aucun tag NFC scanné pour ce vin.</p>}
            {associes.map((t) => (
              <div key={t.uid} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', borderTop: '1px solid var(--separation)', paddingTop: 8 }}>
                <span><b style={{ fontFamily: 'ui-monospace, monospace' }}>{t.uid}</b><br /><span className="petit discret">{t.vin} · {heure(t.appaire_le)}{lienVersQuidVinum(t.lien, t.uid) ? '' : ' · pas encore lié au scan iPhone'}</span></span>
                <FormulaireAdmin action={retirerAssociation.bind(null, t.uid)}><button className="btn fantome petit">Retirer</button></FormulaireAdmin>
              </div>))}
          </section>
        </>)}
      {/* Derniers tags associés (app iPhone ou site) : pour vérifier un scan, et retirer une erreur. */}
      <section className="carte-bo pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>Derniers tags associés</h2>
        <p className="petit discret" style={{ margin: 0 }}>Sous chaque tag : ce que voit Centiloc et s’il est dans un frigo. Dernier relevé Centiloc réussi :{' '}
          {releve?.reussi_le ? jourHeure(releve.reussi_le) : 'jamais'}{releve?.erreur ? <span style={{ color: '#B3261E' }}> · dernière erreur : {releve.erreur}</span> : null}.</p>
        {!derniers.length && <p className="discret" style={{ margin: 0 }}>Aucun tag associé à un vin.</p>}
        {derniers.map((t) => (
          <div key={t.uid} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', borderTop: '1px solid var(--separation)', paddingTop: 8 }}>
            <span><b>{t.vin}</b><br /><span className="petit discret"><span style={{ fontFamily: 'ui-monospace, monospace' }}>{t.uid}</span> · {jourHeure(t.appaire_le)}{t.par?.startsWith('app:') ? ` · app ${t.par.slice(4)}` : ''}</span>
              {(() => { const v = verdictTag(t, releveAffiche); return <><br /><span className="petit" style={{ color: v.ok ? '#2E7D4F' : '#B3261E' }}>{v.texte}</span></>; })()}</span>
            <FormulaireAdmin action={retirerAssociation.bind(null, t.uid)}><button className="btn fantome petit">Retirer</button></FormulaireAdmin>
          </div>))}
      </section>
      <section className="carte-bo pile" style={{ gap: 8 }}>
        <h2 style={{ margin: 0 }}>Scan avec l’iPhone</h2>
        <p className="petit" style={{ margin: 0 }}>Un iPhone ouvre le lien inscrit sur le tag. Pour qu’il mène ici, ce lien doit pointer vers Quid Vinum. {compte.lies} tag{compte.lies > 1 ? 's' : ''} sur {compte.total} y mènent déjà ; {compte.associes} ont un vin.</p>
        <p className="petit" style={{ margin: 0 }}>Un client qui approche son téléphone d’une bouteille liée est envoyé vers l’app du restaurant.</p>
        {centilocConfigure()
          ? <FormulaireAdmin action={lierTousLesTags}><button className="btn fantome petit">Lier à Quid Vinum tous les tags connus de Centiloc</button></FormulaireAdmin>
          : <span className="petit" style={{ color: '#B3261E' }}>L’accès à Centiloc n’est pas réglé.</span>}
      </section>
      <section className="carte-bo pile" style={{ gap: 10 }}>
        <h2 style={{ margin: 0 }}>App iPhone</h2>
        <p className="petit" style={{ margin: 0 }}>L’app de scan se relie à Quid Vinum avec un code d’accès. Créez-en un, puis collez-le dans l’app (écran Scan, « Quid Vinum »). Adresse à indiquer dans l’app : <b>{adresse}</b></p>
        {codeNeuf && (
          <div style={{ padding: '12px 14px', borderRadius: 10, background: '#E0F0FB', color: '#0B5C8A' }}>
            <b>Code à coller dans l’app, affiché cette seule fois :</b>
            <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 15, wordBreak: 'break-all', userSelect: 'all', margin: '6px 0' }}>{codeNeuf}</div>
            <span className="petit">Il disparaît de cette page dans deux minutes. Perdu : retirez l’accès et créez-en un autre.</span>
          </div>)}
        {acces.map((a) => (
          <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', borderTop: '1px solid var(--separation)', paddingTop: 8 }}>
            <span><b>{a.nom}</b><br /><span className="petit discret">créé le {new Date(a.cree_le).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' })} · {a.utilise_le ? `utilisé le ${new Date(a.utilise_le).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' })}` : 'jamais utilisé'}</span></span>
            <FormulaireAdmin action={retirerAccesApp.bind(null, a.id)}><button className="btn fantome petit">Retirer</button></FormulaireAdmin>
          </div>))}
        <FormulaireAdmin action={creerAccesApp} className="ligne-actions" style={{ alignItems: 'center' }}>
          <input name="nom" placeholder="Nom de l’appareil (iPhone de Pat)" aria-label="Nom de l’appareil" maxLength={80} style={{ fontSize: 16, flex: '1 1 180px' }} />
          <button className="btn fantome petit">Créer un code</button>
        </FormulaireAdmin>
      </section>
    </main>
    </div>
  );
}
