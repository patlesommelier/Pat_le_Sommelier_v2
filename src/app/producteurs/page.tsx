// Portail des producteurs de LVQNEP : où sont les bouteilles du producteur (stock LVQNEP, frigos des restaurants), ce qui
// s'en consomme, et la température des frigos qui les gardent. Accès sur invitation de Pat ; aucun prix n'est montré.
import Link from 'next/link';
import { motDePasseOublieProducteur, seConnecterProducteur } from './actions';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';
import { Message } from '@/components/admin/Ui';
import { BarresMois, CourbeTemperature } from '@/components/producteurs/Graphiques';
import { CarteRestaurants, type PointRestaurant } from '@/components/producteurs/CarteRestaurants';
import { Rafraichir } from '@/components/producteurs/Rafraichir';
import { consommationParMois, consommationsProducteur, producteurConnecte, restaurantsProducteur, temperatures, vinsProducteur } from '@/lib/lvqnep/portail';

type Params = { erreur?: string; info?: string; oubli?: string; email?: string; p?: string };

const date = (d: string) => new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' });
const dateCourte = (d: string) => new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'Europe/Brussels' });
const heure = (d: string) => new Date(d).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
const degres = (n: number) => `${n.toFixed(1).replace('.', ',')} °C`;
const bouteilles = (n: number) => `${n} bouteille${n > 1 ? 's' : ''}`;

function Connexion({ sp }: { sp: Params }) {
  return (
    <div className="bo"><EnteteBoutique producteurs />
    <div className="bo-connexion">
      <div className="carte-bo sticker">
        <div className="lv-intro"><h1 className="lv-bellota">Espace producteurs</h1></div>
        <Message erreur={sp.erreur} ok={sp.info} />
        {sp.oubli ? (
          <form action={motDePasseOublieProducteur} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <button type="submit" className="btn">Recevoir un lien</button>
            <Link href="/producteurs" className="discret">Revenir à la connexion</Link>
          </form>
        ) : (
          <form action={seConnecterProducteur} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required autoComplete="current-password" /></div>
            <button type="submit" className="btn">Se connecter</button>
            <Link href="/producteurs?oubli=1" className="discret">Mot de passe oublié ?</Link>
          </form>
        )}
        <p className="discret" style={{ margin: 0, fontSize: 14 }}>L’accès se fait sur invitation de LVQNEP.</p>
      </div>
    </div></div>
  );
}

export default async function Producteurs({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const { compte, producteurs } = await producteurConnecte();
  if (!compte) return <Connexion sp={sp} />;
  if (!producteurs.length) return (
    <div className="bo"><EnteteBoutique email={compte.email} producteurs />
      <main className="pile lv-page lv-texte" style={{ gap: 18 }}>
        <p style={{ textAlign: 'center' }}>Ce compte n’a pas encore d’accès producteur. L’accès se fait sur invitation de LVQNEP.</p>
      </main>
    </div>);

  const producteur = producteurs.find((p) => p.id === sp.p) ?? producteurs[0];
  const [vins, restaurants, conso, mois] = await Promise.all([
    vinsProducteur(producteur.id), restaurantsProducteur(producteur.id), consommationsProducteur(producteur.id, 20), consommationParMois(producteur.id)]);
  const frigos = restaurants.flatMap((r) => r.frigos);
  const courbes = await temperatures(frigos.map((f) => f.id));
  // Carte : les restaurants dont l'adresse a une position, avec le contenu de leurs frigos (vin et millésime regroupés).
  const points: PointRestaurant[] = restaurants.filter((r) => r.latitude != null && r.longitude != null).map((r) => ({
    id: r.id, nom: r.nom, ville: r.ville, latitude: r.latitude!, longitude: r.longitude!, total: r.total,
    frigos: r.frigos.map((f) => {
      const vins = new Map<string, number>();
      for (const b of f.bouteilles) { const k = `${b.libelle}${b.millesime ? ` ${b.millesime}` : ''}`; vins.set(k, (vins.get(k) ?? 0) + 1); }
      return { nom: f.nom, temperature: f.temperature, vins: [...vins].map(([libelle, n]) => ({ libelle, n })) };
    }),
  }));
  const somme = (k: 'stock' | 'en_frigo' | 'conso_30j' | 'conso_total') => vins.reduce((n, v) => n + v[k], 0);
  const chiffres = [
    { titre: 'Chez LVQNEP', n: somme('stock'), detail: 'en stock' },
    { titre: 'Dans les restaurants', n: somme('en_frigo'), detail: `${restaurants.length} restaurant${restaurants.length > 1 ? 's' : ''}` },
    { titre: 'Consommées', n: somme('conso_30j'), detail: '30 derniers jours' },
    { titre: 'Consommées', n: somme('conso_total'), detail: 'depuis le début' },
  ];

  return (
    <div className="bo"><EnteteBoutique email={compte.email} producteurs />
      <Rafraichir />
      <main className="pile lv-page pp" style={{ gap: 34 }}>
        <Message erreur={sp.erreur} ok={sp.info} />
        <div className="lv-intro"><h1 className="lv-bellota">{producteur.nom}</h1>
          <span className="discret">Vos bouteilles chez LVQNEP et dans les restaurants, mises à jour toutes les 3 minutes.</span></div>
        {producteurs.length > 1 && (
          <nav className="lv-nav" aria-label="Producteurs suivis" style={{ marginTop: -14 }}>
            {producteurs.map((p) => <Link key={p.id} href={`/producteurs?p=${encodeURIComponent(p.id)}`} aria-current={p.id === producteur.id ? 'page' : undefined}>{p.nom}</Link>)}
          </nav>)}

        <section className="pp-chiffres" aria-label="En bref">
          {chiffres.map((c, i) => (
            <div key={i} className="pp-chiffre"><span className="pp-chiffre-titre">{c.titre}</span><b>{c.n}</b><span className="pp-chiffre-detail">{c.detail}</span></div>))}
        </section>

        {points.length > 0 && (
          <section className="pile" style={{ gap: 12 }} aria-label="Carte des restaurants">
            <CarteRestaurants points={points} />
            <p className="pp-legende">Chaque repère indique le nombre de vos bouteilles dans le restaurant. Touchez-le pour voir le contenu de ses frigos.</p>
          </section>)}

        <section className="pile" style={{ gap: 16 }}>
          <TitreSection id="vins">Vos vins</TitreSection>
          {!vins.length ? <p className="pp-vide">Aucun de vos vins n’est encore chez LVQNEP.</p> : (
            <div className="pp-tableau pp-vins"><table>
              <thead><tr><th>Vin</th><th className="n">Chez LVQNEP</th><th className="n">En restaurant</th><th className="n">Consommées<br /><span>30 jours</span></th><th className="n">Consommées<br /><span>au total</span></th></tr></thead>
              <tbody>{vins.map((v) => (
                <tr key={v.id}>
                  <td><b>{v.libelle}</b>{v.millesime && <> {v.millesime}</>}{v.contenance && <span className="discret"> · {v.contenance}</span>}</td>
                  <td className="n" data-titre="Chez LVQNEP">{v.stock}</td><td className="n" data-titre="En restaurant">{v.en_frigo}</td>
                  <td className="n" data-titre="Consommées · 30 j">{v.conso_30j}</td><td className="n" data-titre="Au total">{v.conso_total}</td>
                </tr>))}</tbody>
            </table></div>)}
        </section>

        <section className="pile" style={{ gap: 16 }}>
          <TitreSection id="restaurants">Dans les restaurants</TitreSection>
          {!restaurants.length && <p className="pp-vide">Aucune de vos bouteilles n’est dans un frigo de restaurant en ce moment.</p>}
          {restaurants.map((r) => (
            <article key={r.id} id={`restaurant-${r.id}`} className="carte-bo pp-restaurant pile" style={{ gap: 18 }}>
              <header className="pp-restaurant-titre"><h3 className="lv-bellota">{r.nom}</h3>
                <span>{r.ville && <>{r.ville} · </>}{bouteilles(r.total)}</span></header>
              {r.frigos.map((f) => {
                const groupes = new Map<string, { libelle: string; millesime: number | null; n: number; depuis: string | null }>();
                for (const b of f.bouteilles) {
                  const k = `${b.vin_id}:${b.millesime ?? ''}`;
                  const g = groupes.get(k) ?? { libelle: b.libelle, millesime: b.millesime, n: 0, depuis: b.entree_le };
                  g.n++; if (b.entree_le && (!g.depuis || b.entree_le < g.depuis)) g.depuis = b.entree_le;
                  groupes.set(k, g);
                }
                const horsPlage = f.temperature != null && (f.temperature < 4 || f.temperature > 20);
                return (
                  <div key={f.id} className="pp-frigo pile" style={{ gap: 10 }}>
                    <div className="pp-frigo-titre">
                      <span className="lv-petites-capitales">{f.nom}</span>
                      <span className={`pp-temp${horsPlage ? ' pp-alerte' : ''}`}>
                        {f.temperature != null ? <>{degres(f.temperature)}{f.temperature_le && <small> · {heure(f.temperature_le)}</small>}</> : 'Température inconnue'}
                        {f.statut != null && f.statut !== 0 && <small> · frigo déconnecté</small>}
                      </span>
                    </div>
                    <ul className="pp-bouteilles">
                      {[...groupes.values()].map((g, i) => (
                        <li key={i}><b>{g.n} ×</b> {g.libelle}{g.millesime && ` ${g.millesime}`}{g.depuis && <span className="discret"> · depuis le {dateCourte(g.depuis)}</span>}</li>))}
                    </ul>
                    <CourbeTemperature mesures={courbes.get(f.id) ?? []} />
                  </div>);
              })}
            </article>))}
        </section>

        <section className="pile" style={{ gap: 16 }}>
          <TitreSection id="consommation">La consommation</TitreSection>
          <BarresMois mois={mois} />
          {!conso.length ? <p className="pp-vide">Aucune bouteille consommée pour l’instant.</p> : (
            <div className="pile" style={{ gap: 8 }}>
              <h3 className="pp-sous-titre">{conso.length > 1 ? `Les ${conso.length} dernières bouteilles` : 'La dernière bouteille'}</h3>
              <ul className="pp-conso">{conso.map((c, i) => (
                <li key={i}><span className="pp-conso-date">{date(c.sortie_le)}</span><span><b>{c.libelle}{c.millesime && ` ${c.millesime}`}</b></span>
                  <span className="discret">{c.restaurant}{c.ville && ` · ${c.ville}`}</span></li>))}</ul>
            </div>)}
        </section>
      </main>
    </div>
  );
}
