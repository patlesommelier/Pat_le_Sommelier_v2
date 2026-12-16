// Portail des producteurs de LVQNEP — accueil : les chiffres en bref, puis la carte des restaurants où se trouvent les
// bouteilles du producteur, filtrable par vin et par pays. Accès sur invitation de Pat ; aucun prix n'est montré.
import { CadrePortail, lienPortail, portail, type ParamsPortail } from './cadre';
import { CarteRestaurants, type PointRestaurant, type VinCarte } from '@/components/producteurs/CarteRestaurants';
import { restaurantsProducteur, vinsProducteur } from '@/lib/lvqnep/portail';

export default async function Producteurs({ searchParams }: { searchParams: Promise<ParamsPortail> }) {
  const sp = await searchParams;
  const p = await portail(sp);
  if (!p.ok) return p.ecran;
  const { compte, producteurs, producteur, plusieurs } = p;
  const [vins, restaurants] = await Promise.all([vinsProducteur(producteur.id), restaurantsProducteur(producteur.id)]);

  // Chaque restaurant pour la carte : ses frigos et, par frigo, ses vins (vin et millésime regroupés) avec leur étiquette.
  const points: PointRestaurant[] = restaurants.map((r) => ({
    id: r.id, nom: r.nom, ville: r.ville, pays: r.pays, latitude: r.latitude, longitude: r.longitude, couleur: r.couleur, logo: r.logo,
    frigos: r.frigos.map((f) => {
      const groupes = new Map<string, VinCarte>();
      for (const b of f.bouteilles) {
        const k = `${b.vin_id}:${b.millesime ?? ''}`;
        const g = groupes.get(k) ?? { vin_id: b.vin_id, libelle: b.libelle, millesime: b.millesime, n: 0, etiquette: b.etiquette_url };
        g.n++; groupes.set(k, g);
      }
      return { nom: f.nom, temperature: f.temperature, vins: [...groupes.values()] };
    }),
  }));
  const choixVins = vins.filter((v) => v.en_frigo > 0).map((v) => ({ id: v.id, libelle: `${v.libelle}${v.millesime ? ` ${v.millesime}` : ''}` }));

  const somme = (k: 'stock' | 'en_frigo' | 'conso_30j' | 'conso_total') => vins.reduce((n, v) => n + v[k], 0);
  const chiffres = [
    { titre: 'Chez LVQNEP', n: somme('stock'), detail: 'en stock' },
    { titre: 'Dans les restaurants', n: somme('en_frigo'), detail: `${restaurants.length} restaurant${restaurants.length > 1 ? 's' : ''}` },
    { titre: 'Consommées', n: somme('conso_30j'), detail: '30 derniers jours' },
    { titre: 'Consommées', n: somme('conso_total'), detail: 'depuis le début' },
  ];

  return (
    <CadrePortail actif="carte" email={compte.email} producteurs={producteurs} producteur={producteur} sp={sp}
      titre="Où sont vos bouteilles" sousTitre="Chez LVQNEP et dans les frigos des restaurants, mis à jour toutes les 3 minutes.">
      <section className="pp-chiffres" aria-label="En bref">
        {chiffres.map((c, i) => (
          <div key={i} className="pp-chiffre"><span className="pp-chiffre-titre">{c.titre}</span><b>{c.n}</b><span className="pp-chiffre-detail">{c.detail}</span></div>))}
      </section>
      {restaurants.length ? (
        <CarteRestaurants restaurants={points} vins={choixVins}
          lienRestaurant={lienPortail('/producteurs/restaurants', producteur, plusieurs, '#restaurant-{id}')} />
      ) : <p className="pp-vide">Aucune de vos bouteilles n’est dans un frigo de restaurant en ce moment.</p>}
    </CadrePortail>
  );
}
