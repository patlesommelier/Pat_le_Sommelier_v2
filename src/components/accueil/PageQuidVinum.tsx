// Page d'accueil de quidvinum.com : le sommelier Quid Vinum à chaque table (décision du 1er décembre 2026 : le discours se
// concentre sur le sommelier ; la cave, les commandes et les distributeurs ne sont plus présentés).
//   1. grand bandeau anthracite : titre, offre fondateurs ; en dessous, l'aperçu (accords mets-vins dans l'espace restaurant + l'app en vidéo) ;
//   2. « Pourquoi Quid Vinum », puis les avantages en cartes (le sommelier en orange, avec le QR code de démonstration) ;
//   3. inscription (carte des vins, menu, restaurant) dans la bulle orange de l'offre fondateurs ;
//   4. avantages en bref et « Comment ça marche » côte à côte.
// Offre fondateurs : 36 mois offerts aux 100 premiers restaurants, puis 29 € par mois pour les suivants. Ni date ni compteur affichés.
import { Fragment } from 'react';
import Link from 'next/link';
import s from './quidvinum.module.css';
import { Inscription } from './Inscription';
import { ConcentrationInscription } from './ConcentrationInscription';
import { BarreInscription } from './BarreInscription';
import { VideoDemo } from './VideoDemo';
import { Icone } from '@/components/admin/Icone';
import { inscriptionCourante } from '@/lib/inscription/etat';
import { requete } from '@/lib/db';
import { resumePublic } from '@/lib/inscription/etapes';

const AVANTAGES: { titre: string; icone: string; textes: React.ReactNode[]; pat?: boolean }[] = [
  // Le sommelier en premier (en haut à gauche des cartes), avec le QR code de démonstration.
  { titre: 'Le sommelier Quid Vinum à chaque table', icone: 'pat', pat: true, textes: [
    'Grâce à un QR code, vos clients ont accès à votre carte des vins et à un sommelier virtuel. Ils choisissent leur plat et reçoivent les vins de votre carte qui l’accompagnent le mieux, avec une explication claire.',
    <><b>Résultat :</b> un service du vin homogène, même sans sommelier en salle, et davantage de bouteilles vendues.</>] },
  { titre: 'Des accords mets-vins établis pour chaque plat', icone: 'menu', textes: [
    'Chaque plat de votre menu est associé aux vins de votre carte qui l’accompagnent le mieux. Les accords sont établis selon des principes de sommellerie éprouvés, sous la supervision d’un sommelier diplômé du WSET. Vous gardez la main : vous validez, ajustez ou fixez vos propres règles.'] },
  { titre: 'Une carte des vins rédigée et imprimée pour vous', icone: 'print', textes: [
    'Vos vins sont classés, présentés et décrits de façon claire et homogène. Votre carte s’imprime aux couleurs de votre restaurant, avec le QR code de votre sommelier.'] },
  { titre: 'Un appui pour votre personnel en salle', icone: 'users', textes: [
    'Votre équipe parle du vin avec assurance, même sans formation spécifique.',
    'Au moment de prendre la commande, les accords conseillés pour chaque plat et leurs explications sont accessibles en un instant, sur téléphone ou tablette.',
    'Un vin n’est plus disponible ? Retirez-le de votre carte en un geste : le sommelier ne le propose plus.'] },
];

const EN_BREF = [
  'Un sommelier virtuel à chaque table, grâce à un simple QR code',
  'Des conseils tirés uniquement des vins de votre carte',
  'Des accords mets-vins établis pour chaque plat, que vous validez',
  'Une carte des vins rédigée et imprimée aux couleurs de votre restaurant',
  'Un personnel en salle épaulé, même sans formation en vin',
  'Un service du vin homogène, et davantage de bouteilles vendues',
  'Prêt en quelques minutes, sans saisie',
  '36 mois offerts aux 100 restaurants fondateurs',
];

const ETAPES = [
  'Déposez votre carte des vins et votre menu, en photo ou en PDF.',
  'Quid Vinum reconnaît vos vins et prépare les accords pour chaque plat, en quelques minutes.',
  'Placez le QR code sur vos tables : vos clients sont conseillés dès le service suivant.',
  'Depuis votre espace, relisez les accords et ajustez votre carte quand vous le souhaitez.',
];

/**
 * Aperçu illustré : à gauche les accords mets-vins d'un plat dans l'espace restaurant (étiquettes reprises des vidéos de
 * démonstration), à droite l'app du sommelier en vidéo (démonstration « L'Improbable », filet pur poivre vert). Les vins
 * proposés dans la vidéo sont surlignés. Aucune note ni classement interne n'est montré.
 */
const ACCORDS: { groupe?: string; nom: string; detail: string; region: string; prix: string; etiquette: string; propose?: boolean }[] = [
  { groupe: 'Rouges', nom: 'Michelon 2014', detail: 'Domaine Jules Desjourneys', region: 'Moulin-à-Vent', prix: '145,00', etiquette: '/accueil/etiquettes/michelon.jpg', propose: true },
  { nom: 'Trévallon 2009', detail: 'Domaine de Trévallon', region: 'IGP Alpilles', prix: '190,00', etiquette: '/accueil/etiquettes/trevallon.jpg', propose: true },
  { groupe: 'Blancs', nom: 'Terre de Maimbray 2022', detail: 'Reverdy', region: 'Sancerre', prix: '45,70', etiquette: '/accueil/etiquettes/maimbray.jpg' },
  { nom: 'Brut de Brabant', detail: 'Domaine W · Chardonnay', region: 'Belgique', prix: '86,00', etiquette: '/accueil/etiquettes/brabant.jpg' },
];

function Apercu() {
  return (
    <div className={s.apercu}>
      <div className={s.ecran} aria-hidden="true">
        <div className={s.ecranBarre}><i /><i /><i /><span>quidvinum.com · Espace restaurant</span></div>
        <div className={s.app}>
          <aside className={s.menuApp}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/quidvinum/logo.png" alt="" className={s.menuLogo} />
            <div className={s.menuResto}><b>L</b><span>L’Improbable<small>24 plats · 38 vins</small></span></div>
            <span className={s.menuSection}>Cartes et menus</span>
            <span className={s.menuLien}><Icone nom="menu" taille={14} />Gérer le menu</span>
            <span className={s.menuLien}><Icone nom="bottle" taille={14} />Carte des vins</span>
            <span className={`${s.menuLien} ${s.menuActif}`}><Icone nom="coeur" taille={14} />Accords mets-vins</span>
            <span className={s.menuSection}>Votre sommelier</span>
            <span className={s.menuLien}><Icone nom="pat" taille={13} />Règles du sommelier</span>
            <span className={s.menuLien}><Icone nom="qr" taille={14} />QR code et chevalet</span>
            <span className={s.menuLien}><Icone nom="palette" taille={14} />Apparence</span>
          </aside>
          <div className={s.caveApp}>
            <b className={s.caveTitre}>Filet pur, poivre vert</b>
            <div className={s.tuiles}>
              <span><b>24</b>plats accordés</span><span><b>38</b>vins à la carte</span><span><b>2</b>vins proposés pour ce plat</span>
            </div>
            <div className={s.tableau}>
              <div className={s.entetes}><span>Vin</span><span>Région</span><span>Prix de vente</span><span>Pour ce plat</span></div>
              {ACCORDS.map((v) => (
                <Fragment key={v.nom}>
                  {v.groupe && <div className={s.groupe}>{v.groupe}</div>}
                  <div className={`${s.rangee}${v.propose ? ` ${s.rangeeLiee}` : ''}`}>
                    <span className={s.vinCave}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className={s.bouteille} src={v.etiquette} alt="" />
                      <span><b>{v.nom}</b><small>{v.detail}</small></span>
                    </span>
                    <span className={s.cellule}>{v.region}</span>
                    <span className={s.cellule}>{v.prix} €</span>
                    <span className={s.cellule}>{v.propose ? 'Proposé' : '—'}</span>
                  </div>
                </Fragment>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={s.telephone} aria-hidden="true">
        <VideoDemo video="/demo/demo-2-filet" />
      </div>
    </div>
  );
}

export async function PageQuidVinum() {
  // Inscription terminée dans ce navigateur : formulaire vierge pour un nouveau restaurant.
  const i = await inscriptionCourante();
  const resume = resumePublic(i?.statut === 'en_cours' ? i : null);
  // Restaurant créé depuis ce navigateur dont le QR code n'a pas encore été scanné : la page suit la préparation.
  const [suivi] = i?.statut === 'finalisee' && i.restaurant_id
    ? await requete<{ id: string }>('select id from restaurant where id = $1 and premier_scan_le is null', [i.restaurant_id]) : [];
  return (
    <div className={s.page}>
      <section className={s.bandeau} aria-labelledby="h-titre">
        <header className={s.entete}>
          <Link href="/" aria-label="Quid Vinum, accueil">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/quidvinum/logo-clair.png" alt="Quid Vinum" height={44} />
          </Link>
          <nav aria-label="Navigation" className={s.liens}>
            <a href="#solution">La solution</a>
            <a href="#comment">Comment ça marche</a>
            <Link href="/admin/connexion">Se connecter</Link>
            <a href="#demarrer" className={`${s.btn} ${s.btnPetit}`}>Inscrire mon restaurant</a>
          </nav>
        </header>
        <div className={s.centre}>
          <p className={s.surtitre}>Le sommelier virtuel de votre restaurant</p>
          <h1 id="h-titre">Le bon vin pour chaque plat, <span>à chaque</span> table.</h1>
          <a href="#demarrer" className={s.offre}><b>Offre fondateurs</b> 36 mois offerts aux 100 premiers restaurants</a>
        </div>
        {/* Les deux faces du même service : ce que voient les clients à table, ce que prépare le restaurateur (repris sur l'aperçu). */}
        <div className={s.duo}>
          <div className={`${s.duoCarte} ${s.duoPat}`}>
            <span className={s.duoIcone}><Icone nom="pat" taille={30} /></span>
            <span><b>Pour vos clients à table</b><small>le sommelier Quid Vinum</small>
              Un QR code sur la table : chaque client trouve en quelques secondes le vin de votre carte qui accompagne son plat.</span>
          </div>
          <span className={s.duoPlus} aria-hidden="true">+</span>
          <div className={s.duoCarte}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/quidvinum/icone.png" alt="" className={s.duoIcone} />
            <span><b>Pour vous, restaurateur</b><small>votre espace Quid Vinum</small>
              Vos accords mets-vins et votre carte des vins, préparés en quelques minutes à partir de vos documents.</span>
          </div>
        </div>
      </section>

      <div className={s.large}><Apercu /></div>

      <section className={s.pourquoi} aria-labelledby="h-pourquoi" id="solution">
        <h2 id="h-pourquoi">Pourquoi Quid Vinum</h2>
        <p>Le vin est l’une des premières sources de revenus d’un restaurant, mais bien le conseiller demande du temps et des connaissances que votre équipe n’a pas toujours. Quid Vinum met un sommelier à la disposition de chaque client, à partir de votre propre carte des vins.</p>
      </section>

      <section className={`${s.large} ${s.cartes}`} aria-label="La solution">
        {AVANTAGES.map((a, n) => (
          <article key={a.titre} className={`${s.carte}${a.pat ? ` ${s.cartePat}` : ''}`}>
            <span className={s.icone}><Icone nom={a.icone} taille={a.pat ? 40 : 24} /></span>
            <span className={s.num}>{String(n + 1).padStart(2, '0')}</span>
            <h3>{a.titre}</h3>
            {a.textes.map((t, k) => <p key={k}>{t}</p>)}
            {/* Carte du sommelier : le QR code de l'app de démonstration, comme sur une table de restaurant (lien sur téléphone). */}
            {a.pat && (
              <div className={s.essai}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/api/demo-qr" alt="QR code à scanner pour essayer le sommelier Quid Vinum" width={96} height={96} />
                <span><b>Essayez le sommelier</b> comme vos clients : scannez ce QR code avec votre téléphone.
                  <a href={process.env.NEXT_PUBLIC_DEMO_URL || "/chez-pat"} target="_blank" rel="noopener">Ouvrir l’app de démonstration →</a></span>
              </div>
            )}
          </article>
        ))}
      </section>

      {/* Inscription : une bulle rouge, juste après les avantages en cartes. */}
      <section className={s.final} aria-labelledby="h-insc" id="demarrer">
        <ConcentrationInscription />
        <div className={s.large}>
          <div className={s.bulle} data-bulle-inscription>
            <h2 id="h-insc">Devenez restaurant fondateur.</h2>
            <p className={s.finalTexte}>Quid Vinum est offert pendant 36 mois aux 100 premiers restaurants. Votre sommelier est prêt en quelques minutes.</p>
            {/* Ce qui rassure au moment de s'inscrire. */}
            <ul className={s.garanties} aria-label="Nos engagements">
              <li>✓ 36 mois offerts</li><li>✓ Sans engagement</li><li>✓ Sans carte bancaire</li><li>✓ Prêt en quelques minutes</li>
            </ul>
            <div className={s.formulaire}><Inscription initial={resume} restaurantCree={suivi?.id ?? null} /></div>
            {/* Conditions de l'offre, dites franchement : places limitées, fin possible à tout moment, prix des restaurants suivants. */}
            <p className={s.mentionOffre}>Offre de lancement dans la limite de 100 places, pouvant prendre fin à tout moment.
              Pour les restaurants qui s’inscriront ensuite, Quid Vinum coûtera 29 € par mois.</p>
          </div>
        </div>
      </section>

      <section className={s.bande} aria-label="En bref">
        <div className={`${s.large} ${s.bandeGrille}`}>
          <div>
            <h2>Les avantages en bref</h2>
            <ul className={s.bref}>{EN_BREF.map((a) => <li key={a}><Icone nom="check" taille={16} epaisseur={2.6} />{a}</li>)}</ul>
          </div>
          <div id="comment">
            <h2>Comment ça marche</h2>
            <ol className={s.etapes}>{ETAPES.map((e, n) => <li key={e}><b>{n + 1}</b><span>{e}</span></li>)}</ol>
          </div>
        </div>
      </section>

      {/* Téléphone : l'inscription toujours à portée de pouce (cachée en haut de page et quand le formulaire est à l'écran). */}
      <BarreInscription />
      <footer className={s.pied}>
        <div className={s.large}>
          <span>© Quid Vinum · Belgique</span>
          <nav aria-label="Informations"><Link href="/conditions">Conditions d’utilisation</Link></nav>
        </div>
      </footer>
    </div>
  );
}
