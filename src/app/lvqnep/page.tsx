// Site de LVQNEP, montré à l'accueil de lvqnep.com : achat en direct chez le vigneron, traçabilité de chaque bouteille du chai
// au restaurant (balises Bluetooth), vin en consignation payé à la consommation. Deux publics : les vignerons et les restaurants.
// Aucun prix, aucune marge ni commission n'y figure.
import Link from 'next/link';
import s from './site.module.css';
import { Sceau } from '@/components/boutique/Sceau';
import { FormulaireContactLvqnep } from '@/components/lvqnep/FormulaireContactLvqnep';

const ETAPES = [
  { statut: 'Au chai', titre: 'Pose des balises', texte: 'La solution est gratuite pour le vigneron. LVQNEP achète le vin directement au domaine et fournit les balises à coller sous chaque bouteille avant son envoi.' },
  { statut: 'En transit', titre: 'Transport monitoré', texte: 'La position, la température et l’humidité sont suivies pendant tout le voyage grâce à notre boîtier, qui voyage avec les caisses.' },
  { statut: 'En stock chez LVQNEP', titre: 'Cave de vieillissement', texte: 'Chaque bouteille qui arrive dans notre cave est suivie pendant toute la durée de vieillissement chez nous.' },
  { statut: 'Au restaurant', titre: 'Vin en consignation', texte: 'Nous fournissons gratuitement au restaurant la technologie de connexion et de monitoring de la cave ou du frigo. Chaque bouteille qui entre dans le frigo ou dans la cave est détectée automatiquement. La bouteille est uniquement facturée quand elle est consommée.' },
];

const VIGNERONS = [
  { titre: 'Qualité absolue', texte: 'Depuis leur envoi du chai, vos vins sont conservés dans des conditions optimales qui garantissent aux consommateurs d’avoir la meilleure expérience possible avec vos vins.' },
  { titre: 'Visibilité de vos bouteilles', texte: 'Vous avez accès à votre espace, qui montre en temps réel où se trouve chacune de vos bouteilles, comment elles ont été conservées depuis le moment où elles ont quitté le chai, et quand elles ont été consommées.' },
  { titre: 'Achat direct', texte: 'LVQNEP achète en direct vos vins, sans coûts supplémentaires liés à la technologie.' },
  { titre: 'Monitoring du chai', texte: 'Nous pouvons également équiper votre chai pour monitorer les bouteilles lors de leur vieillissement ou avant envoi.' },
];

const RESTAURANTS = [
  { titre: 'Un sourcing garanti', texte: 'Chaque bouteille vient en direct du domaine. Son parcours et ses conditions de conservation sont suivis du chai jusqu’à votre restaurant.' },
  { titre: 'Le vin en consignation', texte: 'Vous n’avez aucun stock à payer à l’avance. Vous ne payez une bouteille que lorsqu’elle est consommée, à un prix convenu à l’avance avec LVQNEP. Ceci vous permet de limiter les risques d’invendus et de réduire le fonds de roulement nécessaire pour le vin.' },
];

const QUID_VINUM = [
  { titre: 'Le conseil d’un expert en vin à chaque instant', texte: 'Vos clients scannent un QR code à table et sont guidés vers le vin qui accompagne leur plat. Votre équipe a les mêmes conseils pendant le service.' },
  { titre: 'La gestion du stock', texte: 'Votre cave est suivie en permanence. Vous êtes alerté quand le stock est bas, et vos commandes partent vers vos fournisseurs.' },
];

const TECHNOLOGIE = [
  { titre: 'Une balise sous chaque bouteille', texte: 'Une petite balise BLE est intégrée sous la bouteille. Elle permet de suivre la bouteille pendant toute sa vie.' },
  { titre: 'Un boîtier dans chaque envoi', texte: 'Une passerelle et un capteur de température et d’humidité voyagent avec les caisses de vin. Ils mesurent en permanence la position, les mouvements, la température et l’humidité pendant le transport.' },
  { titre: 'Un lecteur dans chaque cave et dans chaque frigo', texte: 'Nous intégrons nos lecteurs dans les caves de stockage et dans les frigos à vin. Ces lecteurs permettent de suivre chaque bouteille, d’établir les conditions de stockage, de détecter toute manipulation suspecte et de déterminer quand la bouteille est consommée.' },
];

export default function SiteLvqnep() {
  const quidVinum = process.env.URL_ADMIN?.trim().replace(/\/$/, '') || '/';
  const espaceRestaurant = `${quidVinum === '/' ? '' : quidVinum}/admin/connexion`;
  return (
    <div className={s.site} id="haut">
      <header className={s.entete}>
        <div className={s.barre}>
          <span />
          <nav className={s.acces} aria-label="Espaces réservés">
            <Link href="/producteurs">Espace producteur</Link>
            <a href={espaceRestaurant}>Espace restaurant</a>
            <Link href="/club">Club des membres</Link>
          </nav>
        </div>
        <a href="#haut" className={s.logo} aria-label="Les Vins Qui N’Existent Pas">
          <Sceau hauteur={78} />
          <span className={s.lesVins} aria-hidden="true">Les Vins</span>
          <span className={s.sousTitre} aria-hidden="true"><i />Qui N’Existent Pas<i /></span>
        </a>
        <nav className={s.menu} aria-label="Sections">
          <a href="#solution">La solution</a>
          <a href="#vignerons">Domaines</a>
          <a href="#restaurants">Restaurants</a>
          <a href="#contact">Contact</a>
        </nav>
      </header>

      <main>
        <section className={s.bandeau} aria-labelledby="h-titre">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/lvqnep/cuvee-2023/vignes.webp" alt="Rangs de vigne" className={s.bandeauImage} />
          <div className={s.bandeauTexte}>
            <h1 id="h-titre" className={s.bellota}>Chaque bouteille est suivie individuellement du chai jusqu’à sa dégustation.</h1>
            <p>LVQNEP achète le vin directement aux domaines et suit à chaque instant sa localisation et son état de conservation : pendant chaque transport, pendant son stockage dans la cave de vieillissement, et pendant son stockage dans la cave ou dans le frigo des restaurants partenaires. Cette garantie de qualité optimale permet à LVQNEP de ne facturer la bouteille au restaurant que quand elle est consommée.</p>
            <div className={s.boutons}>
              <a href="#vignerons" className={s.bouton}>Je suis vigneron</a>
              <a href="#restaurants" className={`${s.bouton} ${s.boutonClair}`}>Je suis restaurateur</a>
            </div>
          </div>
        </section>

        <section className={s.section} id="solution" aria-labelledby="h-solution">
          <h2 id="h-solution" className={s.titreSection}>La solution</h2>
          <p className={s.chapeau}>Chez les domaines partenaires, nous plaçons une petite balise sous chaque bouteille, qui mesure sa température et les accélérations qu’elle subit. À chaque envoi et dans chaque cave, notre technologie de lecture suit chaque bouteille, permettant d’avoir son historique complet et de garantir une qualité absolue lors de chaque dégustation.</p>
          <ol className={s.etapes}>
            {ETAPES.map((e, i) => (
              <li key={e.statut}>
                <span className={s.numero}>{i + 1}</span>
                <span className={s.statut}>{e.statut}</span>
                <h3 className={s.bellota}>{e.titre}</h3>
                <p>{e.texte}</p>
              </li>))}
          </ol>
        </section>

        <section className={`${s.section} ${s.fondSable}`} id="vignerons" aria-labelledby="h-vignerons">
          <div className={s.deuxColonnes}>
            <div>
              <span className={s.capitales}>Pour les domaines</span>
              <h2 id="h-vignerons" className={s.bellota}>LVQNEP donne aux clients la garantie d’une expérience de dégustation parfaite de vos vins.</h2>
              <ul className={s.avantages}>{VIGNERONS.map((a) => <li key={a.titre}><b>{a.titre}</b><span>{a.texte}</span></li>)}</ul>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/lvqnep/cuvee-2023/caisse.webp" alt="Deux bouteilles dans leur caisse en bois" className={s.photo} />
          </div>
        </section>

        <section className={s.section} id="restaurants" aria-labelledby="h-restaurants">
          <span className={s.capitales}>Pour les restaurants</span>
          <h2 id="h-restaurants" className={s.bellota}>Stockez de grands vins dont la provenance est garantie, et payez-les lorsqu’ils sont consommés, sans risques.</h2>
          <div className={s.cartesFortes}>
            {RESTAURANTS.map((a) => <article key={a.titre}><h3>{a.titre}</h3><p>{a.texte}</p></article>)}
          </div>
          <div className={s.quidVinum}>
            <h3 className={s.titreSection}>Profitez des avantages de Quid Vinum</h3>
            <div className={s.chiffres}>
              <p><small>jusqu’à</small><b>+14 %</b><span>de chiffre d’affaires vin</span></p>
              <p><small>jusqu’à</small><b>−25 %</b><span>de coûts</span></p>
            </div>
            <ul className={`${s.grille} ${s.grille2}`}>{QUID_VINUM.map((a) => <li key={a.titre}><b>{a.titre}</b><span>{a.texte}</span></li>)}</ul>
            <p className={s.lienDiscret}><a href={quidVinum}>Découvrir Quid Vinum</a></p>
          </div>
        </section>

        <section className={`${s.section} ${s.fondNoir}`} aria-labelledby="h-technologie">
          <span className={s.capitales}>La technologie de LVQNEP</span>
          <h2 id="h-technologie" className={s.bellota}>Chaque bouteille est suivie en permanence.</h2>
          <ul className={s.grille}>{TECHNOLOGIE.map((a) => <li key={a.titre}><b>{a.titre}</b><span>{a.texte}</span></li>)}</ul>
        </section>

        <section className={s.section} id="contact" aria-labelledby="h-contact">
          <div className={s.contact}>
            <div>
              <h2 id="h-contact" className={s.bellota}>Parlons-en.</h2>
              <p>Vous êtes vigneron ou restaurateur ? Laissez-nous vos coordonnées, et nous vous recontactons rapidement.</p>
            </div>
            <FormulaireContactLvqnep />
          </div>
        </section>
      </main>

      <footer className={s.pied}>
        <Sceau hauteur={40} />
        <span className={s.capitales}>Les Vins Qui N’Existent Pas</span>
        <nav aria-label="Pied de page">
          <Link href="/producteurs">Espace producteur</Link>
          <a href={espaceRestaurant}>Espace restaurant</a>
          <Link href="/club">Club des membres</Link>
          <a href={quidVinum}>Quid Vinum</a>
          <a href="#contact">Contact</a>
        </nav>
      </footer>
    </div>
  );
}
