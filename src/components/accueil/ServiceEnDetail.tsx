'use client';
// Page d'accueil, « Le service en détail » : ce que Quid Vinum met en place, onglet par onglet. Pas de phrase coupée
// par une virgule dans les textes affichés (demande de Pat) : des phrases courtes à la place.
//   À table · Règles d'accord · Apparence de l'app (trois des neuf mises en page) · Impressions (cartes des vins, chevalet, menu) · Formation des équipes.
// Les visuels d'impression (public/accueil/service) sont produits par les vrais générateurs avec un restaurant fictif,
// « Le Comptoir » ; aucune note ni classement interne n'y figure.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import s from './service.module.css';
import { Icone } from '@/components/admin/Icone';
import { ApercuApp, type MiseEnPage } from '@/components/admin/EditeurApparence';

const PLATS = ['Croquettes de crevettes', 'Huîtres de Zélande', 'Cabillaud au beurre blanc', 'Volaille rôtie', 'Filet pur au poivre vert', 'Ris de veau'];
const COULEUR = '#8C1D2C';

/** Trois des neuf mises en page de l'app, montrées en exemple. */
const MISES: [MiseEnPage, string][] = [['creme', 'Crème et courbes'], ['edito', 'Éditorial lumineux'], ['ardoise', 'Ardoise']];
/** Trois des six designs de la carte des vins imprimée. */
const CARTES: [string, string][] = [['classique', 'Classique'], ['moderne', 'Moderne'], ['audacieux', 'Audacieux']];

function Etapes({ liste }: { liste: { icone: string; titre: string; texte: string }[] }) {
  return (
    <ol className={s.etapes}>
      {liste.map((e, n) => (
        <li key={e.titre}>
          <span className={s.pastille}><Icone nom={e.icone} taille={20} /><b>{n + 1}</b></span>
          <strong>{e.titre}</strong>
          <span>{e.texte}</span>
        </li>
      ))}
    </ol>
  );
}

const ONGLETS: { id: string; titre: string; contenu: ReactNode }[] = [
  {
    id: 'table', titre: 'À table',
    contenu: (
      <div className={s.colonnes}>
        <div className={s.texte}>
          <p>En scannant le QR code posé sur la table, vos clients sont instantanément conseillés. Ils ouvrent une application web dans laquelle ils peuvent choisir leurs plats et découvrir les vins qui les accompagnent au mieux. Chaque vin est présenté avec une explication succincte ou plus détaillée, les clients pouvant également parcourir toute la carte.</p>
          <p className={s.note}>Votre menu change ou un nouveau vin arrive sur la carte ? Les accords mets-vins sont réétablis pour les plats et les vins concernés.</p>
          {/* Le QR code de l'app de démonstration, comme sur une table de restaurant (lien sur téléphone). */}
          <div className={s.essai}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/demo-qr" alt="QR code à scanner pour essayer les conseils Quid Vinum" width={96} height={96} />
            <span><b>Essayez Quid Vinum comme vos clients</b>Scannez ce QR code avec votre téléphone.
              <a href={process.env.NEXT_PUBLIC_DEMO_URL || '/chez-pat'} target="_blank" rel="noopener">Ouvrir l’app de démonstration →</a></span>
          </div>
        </div>
        <Etapes liste={[
          { icone: 'qr', titre: 'Il scanne le QR code', texte: 'L’application s’ouvre aux couleurs de votre restaurant.' },
          { icone: 'menu', titre: 'Il choisit son plat', texte: 'Il peut aussi parcourir votre carte des vins.' },
          { icone: 'bottle', titre: 'Il reçoit les vins conseillés', texte: 'Chaque vin de votre carte est accompagné de son explication.' },
        ]} />
      </div>
    ),
  },
  {
    id: 'regles', titre: 'Règles d’accord',
    contenu: (
      <div className={s.colonnes}>
        <div className={s.texte}>
          <h3>Des conseils qui suivent votre approche</h3>
          <p>Les accords suivent des réglages préétablis par notre expert en vin, mais vous pouvez les ajuster :</p>
          <ul className={s.liste}>
            <li>Le nombre de vins proposés pour chaque plat</li>
            <li>Un vin pour les belles occasions</li>
            <li>Un vin plus accessible</li>
            <li>Vos coups de cœur de la maison mis en avant</li>
            <li>Des propositions variées en couleur et en région</li>
            <li>Un nombre limité de bulles par liste</li>
            <li>Un prix maximum avec vos suggestions du moment</li>
          </ul>
        </div>
        <div className={s.reglages} aria-hidden="true">
          {[['Nombre de vins proposés', 'De 3 à 5'], ['Un vin pour une belle occasion', 'Actif'], ['Un vin plus accessible', 'Actif'], ['Coups de cœur de la maison', 'Actif'], ['Varier les vins', 'Actif']].map(([t, v]) => (
            <span key={t} className={s.reglage}><b>{t}</b><i>{v}</i></span>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'apparence', titre: 'Apparence de la Webapp',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Une application à l’image de votre restaurant</h3>
          <p>Votre logo et vos couleurs habillent l’application, et vous pouvez choisir une mise en page parmi neuf modèles. Vous écrivez votre message d’accueil, et vous pouvez présenter les vins selon les classifications désirées : couleur, coups de cœur, vins au verre, bio ou nature.</p>
        </div>
        <div className={s.telephones}>
          {MISES.map(([mise, titre]) => (
            <figure key={mise} className={s.telephone}>
              <div className={s.reduction} aria-hidden="true">
                <ApercuApp mise={mise} couleur={COULEUR} texte="#FFFFFF" logo={null} nom="Le Comptoir" a1="Bienvenue au Comptoir" a2="je vous aide à choisir le vin" plats={PLATS} invite="Une question sur le vin ?" />
              </div>
              <figcaption>{titre}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'impressions', titre: 'Centre d’impression',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Le centre d’impression</h3>
          <p>Votre carte des vins est rédigée et mise en page pour vous aux couleurs de votre restaurant et vous pouvez choisir son design parmi plusieurs modèles. Elle s’imprime en A4 ou en A5 avec le QR code de vos conseils à table.</p>
        </div>
        <div className={s.cartes}>
          {CARTES.map(([cle, titre]) => (
            <figure key={cle} className={s.carte}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/accueil/service/carte-${cle}.webp`} alt={`Carte des vins d’exemple au design ${titre}`} loading="lazy" width={600} height={516} />
              <figcaption>{titre}</figcaption>
            </figure>
          ))}
        </div>
        <ul className={s.extras}>
          <li><Icone nom="qr" taille={20} /><span><b>Le chevalet de table</b>Votre QR code sur un chevalet aux couleurs du restaurant. Trois modèles sont proposés et quatre chevalets tiennent sur une feuille A4.</span></li>
          <li><Icone nom="menu" taille={20} /><span><b>Le menu et les suggestions</b>Votre menu et vos suggestions du moment sont imprimés avec un vin conseillé pour chaque plat.</span></li>
        </ul>
      </div>
    ),
  },
  {
    id: 'formation', titre: 'Formation des équipes',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <p>Quid Vinum aide à former le personnel en salle sur base des cartes et des menus du restaurant.</p>
          <p>Nous créons un pense-bête avec tous les accords de base des plats et qui donne les trois meilleurs accords vins avec leur prix. Votre équipe le garde au passe ou en poche pendant le service. Une formation d’une dizaine de diapositives est également prévue pour améliorer et tester les compétences de votre équipe.</p>
        </div>
        <figure className={s.penseBete}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/accueil/service/pense-bete.webp" alt="Pense-bête des accords d’un restaurant d’exemple" loading="lazy" width={900} height={350} />
        </figure>
        <div className={s.bientot}>
          <span className={s.etiquette}>Bientôt</span>
          <span><b>Une formation aux accords mets-vins</b>Une dizaine de diapositives pour améliorer et tester les compétences de votre équipe.</span>
        </div>
      </div>
    ),
  },
];

/** Onglets accessibles : flèches gauche et droite, Début et Fin pour passer d'un onglet à l'autre. */
export function ServiceEnDetail() {
  const [actif, setActif] = useState(0);
  const boutons = useRef<(HTMLButtonElement | null)[]>([]);
  // L'onglet choisi reste visible dans la rangée qui défile (téléphone).
  const montrer = (b: HTMLButtonElement | null | undefined) => b?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  const aller = (n: number) => { const k = (n + ONGLETS.length) % ONGLETS.length; setActif(k); boutons.current[k]?.focus(); montrer(boutons.current[k]); };
  const touche = (e: KeyboardEvent) => {
    const cibles: Record<string, number> = { ArrowRight: actif + 1, ArrowLeft: actif - 1, Home: 0, End: ONGLETS.length - 1 };
    if (e.key in cibles) { e.preventDefault(); aller(cibles[e.key]); }
  };
  return (
    <div className={s.service}>
      <div role="tablist" aria-label="Le service en détail" className={s.onglets} onKeyDown={touche}>
        {ONGLETS.map((o, n) => (
          <button key={o.id} ref={(b) => { boutons.current[n] = b; }} type="button" role="tab" id={`onglet-${o.id}`} aria-controls={`panneau-${o.id}`}
            aria-selected={n === actif} tabIndex={n === actif ? 0 : -1} className={s.onglet} onClick={(e) => { setActif(n); montrer(e.currentTarget); }}>{o.titre}</button>
        ))}
      </div>
      {ONGLETS.map((o, n) => (
        <div key={o.id} role="tabpanel" id={`panneau-${o.id}`} aria-labelledby={`onglet-${o.id}`} hidden={n !== actif} className={s.panneau}>{o.contenu}</div>
      ))}
    </div>
  );
}
