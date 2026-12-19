// Super-admin — tous les comptes (une adresse e-mail + un mot de passe) et ce à quoi chacun donne accès : espace restaurant,
// club LVQNEP, portail des producteurs, super-admin. Les utilisateurs de l'App de Pat (/pat) sont à part (« Utilisateurs de l'App »).
import Link from 'next/link';
import { changerEmailCompte, lienMotDePasseCompte, supprimerCompte } from '../comptes-actions';
import { BoutonSupprimer } from '@/components/admin/BoutonSupprimer';
import { FormulaireAdmin } from '@/components/admin/FormulaireAdmin';
import { Entete, Message } from '@/components/admin/Ui';
import { emailsAdmin, exigerAdmin } from '@/lib/admin/auth';
import { requete } from '@/lib/db';
import { sansAccents } from '@/lib/distributeurs/tarif';
import { numeroCarte } from '@/components/boutique/CarteMembre';

export const dynamic = 'force-dynamic';

const date = (d: string | null) => (d ? new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Brussels' }) : '—');
const STATUT_CLUB: Record<string, string> = { attente: 'en attente', valide: 'validé', refuse: 'refusé' };

interface Ligne {
  id: string; email: string; mot_de_passe: boolean; cree_le: string; derniere_connexion: string | null;
  restaurants: string[]; club_nom: string | null; club_statut: string | null; numero: number | null; producteurs: string[];
}

export default async function Comptes({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; erreur?: string }> }) {
  await exigerAdmin();
  const sp = await searchParams;
  const tous = await requete<Ligne>(
    `select c.id, c.email, c.mot_de_passe is not null as mot_de_passe, c.cree_le::text, c.derniere_connexion::text,
            array(select r.nom from acces_restaurant a join restaurant r on r.id = a.restaurant_id
                   where a.user_id = c.id or lower(a.email) = lower(c.email) group by r.nom order by r.nom) as restaurants,
            b.nom as club_nom, b.statut::text as club_statut, b.numero_membre as numero,
            array(select p.nom from acces_producteur ap join producteur p on p.id = ap.producteur_id where ap.compte_id = c.id order by p.nom) as producteurs
       from compte c left join client_boutique b on b.compte_id = c.id
      order by lower(c.email)`);
  const admins = emailsAdmin();
  const q = sansAccents(sp.q?.trim() ?? '');
  const lignes = tous.filter((c) => !q || sansAccents(`${c.email} ${c.club_nom ?? ''} ${c.restaurants.join(' ')} ${c.producteurs.join(' ')}`).includes(q));
  // Même nom de membre du club sur plusieurs comptes : sans doute la même personne inscrite deux fois.
  const noms = new Map<string, number>();
  for (const c of tous) if (c.club_nom) { const k = sansAccents(c.club_nom.trim()); noms.set(k, (noms.get(k) ?? 0) + 1); }
  const double = (c: Ligne) => Boolean(c.club_nom && (noms.get(sansAccents(c.club_nom.trim())) ?? 0) > 1);
  const doubles = tous.filter(double).length;

  return (
    <>
      <Entete titre="Comptes" texte="Toutes les adresses e-mail qui peuvent se connecter, et ce à quoi chacune donne accès : espace restaurant, club LVQNEP, portail des producteurs. Une personne inscrite deux fois a deux comptes : gardez celui qu’elle utilise et supprimez l’autre." />
      <Message ok={sp.ok} erreur={sp.erreur} />
      {doubles > 0 && <p className="message erreur" role="status">{doubles} comptes du club portent le même nom qu’un autre compte (signalés « en double ») : la même personne a sans doute deux comptes.</p>}
      <form method="get" className="carte-bo" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', padding: '14px 18px' }}>
        <div className="champ" style={{ flex: 1 }}><label htmlFor="q">Recherche</label><input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="E-mail, nom, restaurant, producteur…" /></div>
        <button className="btn petit">Chercher</button>
        {q && <Link href="/admin/super/comptes" className="btn fantome petit">Tout voir</Link>}
      </form>
      <p className="discret" style={{ margin: 0 }}>{lignes.length} compte{lignes.length > 1 ? 's' : ''}</p>
      {lignes.length > 0 && (
        <div className="tableau">
          <table>
            <thead><tr><th>E-mail</th><th>Accès</th><th>Mot de passe</th><th>Dates</th><th></th></tr></thead>
            <tbody>
              {lignes.map((c) => {
                const admin = admins.includes(c.email.toLowerCase());
                const acces = [
                  admin && <span key="a"><b>Super-admin</b></span>,
                  c.restaurants.length > 0 && <span key="r">Restaurant : {c.restaurants.join(', ')}</span>,
                  c.club_statut && <span key="c">Club : <b>{c.club_nom}</b>{c.numero ? ` · carte ${numeroCarte(c.numero)}` : ' · sans numéro'} · {STATUT_CLUB[c.club_statut] ?? c.club_statut}
                    {double(c) && <b style={{ color: '#9b1c1c' }}> · en double</b>}</span>,
                  c.producteurs.length > 0 && <span key="p">Portail producteur : {c.producteurs.join(', ')}</span>,
                ].filter(Boolean);
                return (
                  <tr key={c.id}>
                    <td>
                      <FormulaireAdmin action={changerEmailCompte.bind(null, c.id)} className="ligne-actions" style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
                        <input name="email" type="email" defaultValue={c.email} required disabled={admin} style={{ width: 210 }} aria-label={`Adresse e-mail du compte ${c.email}`} />
                        {!admin && <button className="btn fantome petit">Changer</button>}
                      </FormulaireAdmin>
                    </td>
                    <td style={{ minWidth: 200 }}><div className="pile petit" style={{ gap: 2 }}>{acces.length ? acces : <span className="discret">Aucun accès</span>}</div></td>
                    <td>{c.mot_de_passe ? 'Choisi' : <span className="discret">Pas encore choisi</span>}</td>
                    <td className="petit" style={{ whiteSpace: 'nowrap' }}>Créé le {date(c.cree_le)}<br /><span className="discret">Connexion : {date(c.derniere_connexion)}</span></td>
                    <td className="droite" style={{ whiteSpace: 'nowrap' }}>
                      <div className="pile" style={{ gap: 6, alignItems: 'flex-end' }}>
                        <FormulaireAdmin action={lienMotDePasseCompte.bind(null, c.id)}><button className="btn fantome petit" title="Un lien (7 jours) pour choisir un nouveau mot de passe, envoyé par e-mail et affiché ici">Lien de mot de passe</button></FormulaireAdmin>
                        {!admin && <BoutonSupprimer action={supprimerCompte.bind(null, c.id)} libelle="Supprimer" className="btn fantome petit"
                          question={`Supprimer le compte ${c.email} ? Ses accès (restaurant, club, portail) partent avec lui. C’est définitif. Les commandes du club déjà envoyées restent.`} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
