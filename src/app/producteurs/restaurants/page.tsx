// Portail des producteurs — les restaurants : chaque restaurant (logo, ville, pays), ses frigos, les bouteilles du producteur
// qu'ils gardent, leur température actuelle et la courbe des 7 derniers jours.
import { CadrePortail, portail, type ParamsPortail } from '../cadre';
import { Pastille } from '@/components/producteurs/CarteRestaurants';
import { CourbeTemperature } from '@/components/producteurs/Graphiques';
import { restaurantsProducteur, temperatures } from '@/lib/lvqnep/portail';

const dateCourte = (d: string) => new Date(d).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', timeZone: 'Europe/Brussels' });
const heure = (d: string) => new Date(d).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
const degres = (n: number) => `${n.toFixed(1).replace('.', ',')} °C`;
const bouteilles = (n: number) => `${n} bouteille${n > 1 ? 's' : ''}`;

export default async function Restaurants({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const restaurants = await restaurantsProducteur(p.producteur.id);
  const courbes = await temperatures(restaurants.flatMap((r) => r.frigos.map((f) => f.id)));
  return (
    <CadrePortail actif="restaurants" email={p.compte.email} producteurs={p.producteurs} producteur={p.producteur} sp={sp}
      titre="Les restaurants" sousTitre="Vos bouteilles frigo par frigo, avec la température des 7 derniers jours, puis celles en cave.">
      {!restaurants.length && <p className="pp-vide">Aucune de vos bouteilles n’est dans un restaurant en ce moment.</p>}
      {restaurants.map((r) => (
        <article key={r.id} id={`restaurant-${r.id}`} className="carte-bo pp-restaurant pile" style={{ gap: 18 }}>
          <header className="pp-restaurant-titre">
            <span className="pp-restaurant-nom"><Pastille r={r} taille={40} /><h2 className="lv-bellota">{r.nom}</h2></span>
            <span>{[r.ville, r.pays].filter(Boolean).join(' · ')}{(r.ville || r.pays) && ' · '}{bouteilles(r.total)}</span>
          </header>
          {r.frigos.map((f) => {
            const groupes = new Map<string, { libelle: string; millesime: number | null; n: number; depuis: string | null; etiquette: string | null }>();
            for (const b of f.bouteilles) {
              const k = `${b.vin_id}:${b.millesime ?? ''}`;
              const g = groupes.get(k) ?? { libelle: b.libelle, millesime: b.millesime, n: 0, depuis: b.entree_le, etiquette: b.etiquette_url };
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
                    <li key={i}><span className="pp-etiquette">{g.etiquette && <img src={g.etiquette} alt="" loading="lazy" />}</span>
                      <span><b>{g.n} ×</b> {g.libelle}{g.millesime && ` ${g.millesime}`}{g.depuis && <span className="discret"> · depuis le {dateCourte(g.depuis)}</span>}</span></li>))}
                </ul>
                <CourbeTemperature mesures={courbes.get(f.id) ?? []} />
              </div>);
          })}
          {r.cave.length > 0 && (
            <div className="pp-frigo pile" style={{ gap: 10 }}>
              <div className="pp-frigo-titre"><span className="lv-petites-capitales">En cave</span><span className="discret petit">stock indiqué par le restaurant</span></div>
              <ul className="pp-bouteilles">
                {r.cave.map((b, i) => (
                  <li key={i}><span className="pp-etiquette">{b.etiquette_url && <img src={b.etiquette_url} alt="" loading="lazy" />}</span>
                    <span><b>{b.n} ×</b> {b.libelle}{b.millesime && ` ${b.millesime}`}</span></li>))}
              </ul>
            </div>)}
        </article>))}
    </CadrePortail>
  );
}
