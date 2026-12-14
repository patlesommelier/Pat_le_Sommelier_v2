// Page d'accueil de quidvinum.com (décision du 2 décembre 2026) : une introduction à l'ensemble des services, sans détails,
// sans prix et sans inscription, à montrer à des partenaires et aux premiers restaurants.
//   1. bandeau : la promesse (la solution vin pour les restaurants) ; 2. le constat ; 3. les trois services ;
//   4. ce que le restaurant y gagne ; 5. pourquoi Quid Vinum ; 6. formulaire de contact.
// Le lien « Espace restaurant » reste toujours visible : c'est là que le restaurant gère son frigo, ses mises en dépôt
// et sa facturation. Message simple, adressé aux restaurateurs : ni nom du fondateur, ni LVQNEP, ni « sommelier ».
// Textes : repris tels quels du document « Quid Vinum — textes de la page d’accueil » (version du 6 décembre 2026).
// L'ancienne page (offre fondateurs, inscription) est archivée dans la branche archive-page-accueil-2026-12-01.
import Link from 'next/link';
import s from './introduction.module.css';
import { FormulaireContact } from './FormulaireContact';
import { Icone } from '@/components/admin/Icone';
import { ApercuApp } from '@/components/admin/EditeurApparence';

const CONSTAT: { titre: string; texte: string }[] = [
  { titre: 'Le vin représente une part importante de vos chiffres.', texte: 'La marge sur le vin constitue un énorme levier de rentabilité.' },
  { titre: 'Un stock mal géré coûte cher.', texte: 'Des bouteilles invendues et un stock dormant immobilisent votre argent. Une partie est parfois perdue.' },
  { titre: 'Un client mal conseillé dépense moins.', texte: 'Des vins manquants. Une carte peu engageante. Une équipe peu formée. Les ventes peuvent baisser nettement.' },
];

const PLATS = ['Croquettes de crevettes', 'Huîtres de Zélande', 'Cabillaud au beurre blanc', 'Volaille rôtie', 'Filet pur au poivre vert', 'Ris de veau'];

/** Illustration du stock : quelques vins d'un restaurant fictif, leur stock et le réassort proposé. */
const STOCK: { vin: string; stock: number; etat: string; alerte?: boolean }[] = [
  { vin: 'Sancerre 2022', stock: 14, etat: 'En stock' },
  { vin: 'Chablis Vieilles Vignes 2021', stock: 3, etat: 'Réassort proposé', alerte: true },
  { vin: 'Côtes du Rhône 2022', stock: 22, etat: 'En stock' },
  { vin: 'Moulin-à-Vent 2014', stock: 2, etat: 'Commande envoyée', alerte: true },
];

// Les chiffres mis en avant (demande du 14 décembre 2026) : un grand nombre en tête de chaque carte, « jusqu'à » au-dessus.
const GAINS: { titre: string; icone: string; chiffre: string; mesure: string; points: string[] }[] = [
  { titre: 'Vos revenus vin qui augmentent', icone: 'coeur', chiffre: '+15 %', mesure: 'de chiffre d’affaires vin',
    points: ['Des clients mieux conseillés', 'Une offre mieux présentée', 'Une équipe formée au vin', 'Des vins d’exception à la carte'] },
  { titre: 'Moins de coûts', icone: 'stock', chiffre: '−25 %', mesure: 'de coûts',
    points: ['Une carte des vins mieux construite', 'Moins de stock qui dort', 'Moins d’argent immobilisé', 'Des commandes plus simples'] },
];

const RAISONS: { titre: string; texte: string }[] = [
  { titre: 'Trois expertises réunies', texte: 'Le vin avec un expert diplômé du WSET (DipWSET). La technologie. La gestion d’entreprise.' },
  { titre: 'Un conseil adapté à votre restaurant', texte: 'Il tient compte de votre équipe et de vos plats.' },
  { titre: 'Vous gardez la main', texte: 'Vous décidez de ce qui est conseillé à vos clients.' },
];

/** Étiquettes d'un service. « accent » ajoute à la fin une étiquette orange à part (ex. « Gratuit » : tout le service 1 l'est). */
function Puces({ liste, accent }: { liste: string[]; accent?: string }) {
  return <ul className={s.puces}>{liste.map((p) => <li key={p}>{p}</li>)}{accent && <li className={s.puceAccent}>{accent}</li>}</ul>;
}

/** « illustration » : image affichée à droite du titre dans le bandeau (une bouteille) ; sans elle, le titre reste centré. */
export function PageIntroduction({ illustration }: { illustration?: string }) {
  return (
    <main className={s.page}>
      <section className={s.bandeau} aria-labelledby="h-titre">
        <header className={s.entete}>
          <Link href="/" aria-label="Accueil Quid Vinum">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/quidvinum/logo-clair.png" alt="Quid Vinum" height={44} />
          </Link>
          <nav aria-label="Navigation" className={s.liens}>
            <a href="#services" className={s.lienSecondaire}>Les services</a>
            <a href="#pourquoi" className={s.lienSecondaire}>Pourquoi Quid Vinum</a>
            <Link href="/admin/connexion" className={s.espace}>Espace restaurant</Link>
            <a href="#contact" className={`${s.btn} ${s.btnPetit}`}>Prendre contact</a>
          </nav>
        </header>
        <div className={illustration ? s.duo : undefined}>
          <div className={s.centre}>
            <h1 id="h-titre">La solution vin pour votre restaurant<span>.</span></h1>
            <p className={s.accroche}>Le vin est un produit d’émotion. C’est aussi une mine d’or que nous aidons à révéler, en vendant mieux et en réduisant vos coûts.</p>
            <a href="#contact" className={`${s.btn} ${s.btnBandeau}`}>Prendre contact</a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {illustration && <img src={illustration} alt="" className={s.illustration} />}
        </div>
      </section>

      <section className={`${s.large} ${s.constat}`} aria-label="Le constat">
        {CONSTAT.map((c) => (
          <article key={c.titre} className={s.carteConstat}>
            {/* Le point final du titre en orange, un peu plus grand (comme celui du titre principal). */}
            <h2>{c.titre.replace(/\.$/, '')}<span className={s.point}>.</span></h2>
            <p>{c.texte}</p>
          </article>
        ))}
      </section>

      <section className={s.section} id="services" aria-labelledby="h-services">
        <div className={s.tete}>
          <h2 id="h-services">Nos services</h2>
        </div>

        <article className={`${s.large} ${s.service}`}>
          <div className={s.texte}>
            <span className={s.num}>1</span>
            <h3>Le conseil d’un expert à chaque instant</h3>
            <p>Vos clients scannent un QR code à table. Ils sont guidés vers le vin qui accompagne parfaitement leur plat. Votre équipe est formée à votre carte et aux accords. Elle dispose des mêmes conseils pendant le service.</p>
            <Puces liste={['Conseils à table', 'Accords mets-vins', 'Carte des vins analysée et imprimée', 'Formation de l’équipe']} accent="Gratuit" />
          </div>
          <div className={`${s.visuel} ${s.visuelTelephone}`} aria-hidden="true">
            <div className={s.reduction}>
              <ApercuApp mise="creme" couleur="#8C1D2C" texte="#FFFFFF" logo={null} nom="Le Comptoir" a1="Bienvenue au Comptoir" a2="je vous aide à choisir le vin" plats={PLATS} invite="Une question sur le vin ?" />
            </div>
          </div>
        </article>

        <article className={`${s.large} ${s.service} ${s.inverse}`}>
          <div className={s.texte}>
            <span className={s.num}>2</span>
            <h3>La gestion du stock</h3>
            <p>Le stock de votre cave est suivi en permanence. Vous êtes alerté quand les stocks sont bas. Vos commandes partent vers vos distributeurs et vers nos partenaires à des prix préférentiels.</p>
            <Puces liste={['Suivi du stock', 'Commandes regroupées', 'Réassort automatique', 'Analyses de votre cave']} />
          </div>
          <div className={s.visuel} aria-hidden="true">
            <div className={s.ecran}>
              <div className={s.ecranBarre}><i /><i /><i /><span>Espace restaurant · Les vins</span></div>
              <div className={s.lignes}>
                {STOCK.map((l) => (
                  <div key={l.vin} className={s.ligne}>
                    <span className={s.vin}><Icone nom="bottle" taille={16} />{l.vin}</span>
                    <b>{l.stock}</b>
                    <i className={l.alerte ? s.alerte : undefined}>{l.etat}</i>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </article>

        <article className={`${s.large} ${s.service}`}>
          <div className={s.texte}>
            <span className={s.num}>3</span>
            <h3>Le vin en consignation</h3>
            <p>Quid Vinum installe chez vous une cave à vin connectée avec une sélection de vins exclusifs en consignation. Vous ne payez une bouteille qu’une fois vendue.</p>
            <Puces liste={['Aucun loyer', 'Vins en consignation', 'Suivi en temps réel', 'Réassort et facturation automatiques']} />
          </div>
          <div className={`${s.visuel} ${s.visuelFrigo}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/accueil/intro/frigo.webp" alt="Cave à vin connectée Quid Vinum" loading="lazy" width={481} height={1200} />
          </div>
        </article>
      </section>

      <section className={`${s.section} ${s.sectionCreme}`} aria-labelledby="h-gains">
        <div className={s.tete}><h2 id="h-gains">Vos bénéfices</h2></div>
        <div className={`${s.large} ${s.gains}`}>
          {GAINS.map((g) => (
            <article key={g.titre} className={s.gain}>
              <div className={s.chiffreBloc}>
                <span className={s.jusqua}>jusqu’à</span>
                <span className={s.chiffre}>
                  {g.chiffre}
                </span>
                <span className={s.mesure}>{g.mesure}</span>
              </div>
              <h3>{g.titre}</h3>
              <ul>{g.points.map((p) => <li key={p}>{p}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>

      <section className={s.section} id="pourquoi" aria-labelledby="h-pourquoi">
        <div className={s.tete}><h2 id="h-pourquoi">Pourquoi Quid Vinum</h2></div>
        <div className={`${s.large} ${s.raisons}`}>
          {RAISONS.map((r) => (
            <article key={r.titre} className={s.raison}>
              <h3>{r.titre}</h3>
              <p>{r.texte}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={s.large} id="contact" aria-labelledby="h-contact">
        <div className={s.contact}>
          <div className={s.contactTexte}>
            <h2 id="h-contact">Parlons-en</h2>
            <p>Laissez-nous vos coordonnées. Nous vous recontactons rapidement pour vous présenter Quid Vinum.</p>
          </div>
          <FormulaireContact />
        </div>
      </section>

      <footer className={`${s.large} ${s.pied}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/quidvinum/logo.png" alt="Quid Vinum" height={30} />
        <nav aria-label="Pied de page">
          <Link href="/admin/connexion">Espace restaurant</Link>
          <a href="#contact">Prendre contact</a>
        </nav>
      </footer>
    </main>
  );
}
