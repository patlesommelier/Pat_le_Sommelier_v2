// Catalogue du club LVQNEP : les vins de LVQNEP proposés aux membres, le panier et les commandes du membre.
import Link from 'next/link';
import { reglerPanierBoutique, validerPanierBoutique } from '../actions';
import { porteClub, type ParamsClub } from '../porte';
import { Catalogue } from '@/components/boutique/Catalogue';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';
import { Message } from '@/components/admin/Ui';
import { catalogueBoutique, demandes, libelleStatut, panierBoutique } from '@/lib/boutique/donnees';
import { referenceCommande } from '@/lib/bon-commande';
import { lancerTextesBoutique } from '@/lib/boutique/textes';
import { classer } from '@/lib/lvqnep/calculs';

const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;
const jour = (d: string) => new Date(d).toLocaleDateString('fr-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' });

export default async function CatalogueClub({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const sp = await searchParams;
  const p = await porteClub(sp);
  if (!p.ok) return p.ecran;
  const { compte } = p;
  const [vins, mesDemandes, panier] = await Promise.all([catalogueBoutique(), demandes(compte.id), panierBoutique(compte.id)]);
  // Un vin du catalogue sans texte : il est repris ou écrit en arrière-plan, et apparaît à une prochaine visite.
  if (vins.some((v) => !v.texte)) lancerTextesBoutique();
  // Même classement que la cave de LVQNEP : ses catégories, puis ses sous-catégories.
  const groupes = classer(vins.map((v) => ({ ...v, cave_categorie: v.categorie, cave_rubrique: null as string | null })))
    .map((c) => ({ titre: c.nom, vins: c.rubriques.flatMap((r) => r.vins) })).filter((g) => g.vins.length);
  return (
    <div className="bo"><EnteteBoutique email={compte.email} actif="catalogue" />
      <main className="pile lv-page" style={{ gap: 28 }}>
        <Message erreur={sp.erreur} ok={sp.info} />
        {groupes.length ? <Catalogue groupes={groupes} panier={panier} regler={reglerPanierBoutique} valider={validerPanierBoutique} />
          : <p className="discret">Le catalogue est vide pour l’instant. Revenez bientôt.</p>}
        {mesDemandes.length > 0 && (
          <section className="pile" style={{ gap: 14 }}>
            <TitreSection>Mes commandes</TitreSection>
            {mesDemandes.map((k) => (
              <div key={k.id} className="carte-bo pile" style={{ gap: 6, padding: '12px 16px' }}>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <b>Commande {referenceCommande({ numero: k.numero, date: new Date(k.cree_le) })} · {jour(k.cree_le)}</b><span>{libelleStatut(k.statut)} · <b>{euros(k.total)}</b></span></div>
                <ul className="petit" style={{ margin: 0, paddingLeft: 18 }}>{k.lignes.map((l, i) => <li key={i}>{l.quantite} × {l.libelle} · {euros(l.prix)}</li>)}</ul>
                <span className="ligne-actions">
                  {k.statut === 'brouillon' && <Link href={`/club/commande/${k.id}`} className="btn petit">Relire et approuver</Link>}
                  <a href={`/club/commande/${k.id}/pdf`} target="_blank" className="btn fantome petit">Bon de commande (PDF)</a>
                </span>
              </div>))}
          </section>
        )}
      </main>
    </div>
  );
}
