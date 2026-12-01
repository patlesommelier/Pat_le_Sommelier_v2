'use client';
// Page d'accueil, « Le service en détail » : ce que Quid Vinum met en place, onglet par onglet.
//   À table · Mise en place (lecture de la carte et du menu, règles d'accord, accords) · Règles d'accord ·
//   Apparence de l'app (trois des neuf mises en page) · Impressions (cartes des vins, chevalet, menu) · Formation des équipes.
// Les visuels d'impression (public/accueil/service) sont produits par les vrais générateurs avec un restaurant fictif,
// « Le Comptoir » ; aucune note ni classement interne n'y figure.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import s from './service.module.css';
import { Icone } from '@/components/admin/Icone';
import { ApercuApp, type MiseEnPage } from '@/components/admin/EditeurApparence';

const PLATS = ['Croquettes de crevettes', 'Huîtres de Zélande', 'Cabillaud, beurre blanc', 'Volaille rôtie', 'Filet pur, poivre vert', 'Ris de veau'];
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
          <h3>Vos clients scannent, choisissent, sont conseillés</h3>
          <p>Le QR code posé sur la table ouvre une application web, sans rien à télécharger. Votre client y choisit son plat et découvre les vins de votre carte qui l’accompagnent le mieux, chacun avec une explication claire.</p>
          <p>Il peut aussi parcourir votre carte des vins, avec une présentation de chaque vin, ou poser sa question sur le vin.</p>
          <p className={s.note}>Votre menu change, un vin arrive sur la carte ? Les accords mets-vins sont réétablis pour les plats et les vins concernés.</p>
        </div>
        <Etapes liste={[
          { icone: 'qr', titre: 'Il scanne le QR code', texte: 'L’application s’ouvre aux couleurs de votre restaurant.' },
          { icone: 'menu', titre: 'Il choisit son plat', texte: 'Ou il parcourt votre carte des vins.' },
          { icone: 'bottle', titre: 'Il reçoit les vins conseillés', texte: 'Les vins de votre carte, chacun avec son explication.' },
        ]} />
      </div>
    ),
  },
  {
    id: 'mise-en-place', titre: 'Mise en place',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Votre restaurant est prêt en quelques minutes</h3>
          <p>Vous déposez votre carte des vins et votre menu, en photo ou en PDF. Quid Vinum s’occupe du reste, sans saisie de votre part.</p>
        </div>
        <Etapes liste={[
          { icone: 'bottle', titre: 'Lecture de la carte des vins', texte: 'Chaque vin est reconnu : producteur, appellation, millésime, prix.' },
          { icone: 'menu', titre: 'Lecture du menu', texte: 'Chaque plat est repris avec sa description.' },
          { icone: 'sliders', titre: 'Application des règles d’accord', texte: 'Les principes d’accord et vos propres règles sont appliqués.' },
          { icone: 'check', titre: 'Génération des accords mets-vins', texte: 'Chaque plat reçoit ses vins ; votre QR code est prêt.' },
        ]} />
        <p className={s.note}>Vous relisez ensuite chaque accord depuis votre espace : vous validez, ajustez ou réécrivez un commentaire.</p>
      </div>
    ),
  },
  {
    id: 'regles', titre: 'Règles d’accord',
    contenu: (
      <div className={s.colonnes}>
        <div className={s.texte}>
          <h3>Des conseils qui suivent votre façon de servir le vin</h3>
          <p>Les accords suivent des réglages établis par notre expert en vin. Vous les ajustez à votre service, et le réglage d’origine se rétablit d’un clic.</p>
          <ul className={s.liste}>
            <li>Le nombre de vins proposés pour chaque plat</li>
            <li>Un vin pour les belles occasions, et un vin plus accessible</li>
            <li>Vos coups de cœur de la maison mis en avant</li>
            <li>Des propositions variées : couleurs, régions, cépages</li>
            <li>Le nombre de bulles par liste, le prix maximum avec vos suggestions du moment</li>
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
    id: 'apparence', titre: 'Apparence de l’app',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Une application à l’image de votre restaurant</h3>
          <p>Votre logo, votre couleur, votre message d’accueil, et une mise en page choisie parmi neuf modèles. En voici trois, aux couleurs d’un restaurant d’exemple.</p>
        </div>
        <div className={s.telephones}>
          {MISES.map(([mise, titre]) => (
            <figure key={mise} className={s.telephone}>
              <div className={s.reduction} aria-hidden="true">
                <ApercuApp mise={mise} couleur={COULEUR} texte="#FFFFFF" logo={null} nom="Le Comptoir" a1="Bienvenue au Comptoir," a2="je vous aide à choisir le vin" plats={PLATS} invite="Une question sur le vin ?" />
              </div>
              <figcaption>{titre}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'impressions', titre: 'Impressions',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Le centre d’impression</h3>
          <p>Votre carte des vins est rédigée et mise en page pour vous, aux couleurs de votre restaurant, dans le design de votre choix parmi six. Elle s’imprime en A4 ou en A5, avec le QR code de vos conseils à table.</p>
        </div>
        <div className={s.cartes}>
          {CARTES.map(([cle, titre]) => (
            <figure key={cle} className={s.carte}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/accueil/service/carte-${cle}.webp`} alt={`Carte des vins d’exemple, design ${titre}`} loading="lazy" width={600} height={516} />
              <figcaption>{titre}</figcaption>
            </figure>
          ))}
        </div>
        <ul className={s.extras}>
          <li><Icone nom="qr" taille={20} /><span><b>Le chevalet de table</b>Votre QR code sur un chevalet aux couleurs du restaurant, en trois modèles, quatre par feuille A4.</span></li>
          <li><Icone nom="menu" taille={20} /><span><b>Le menu et les suggestions</b>Votre menu et vos suggestions du moment imprimés, avec un vin conseillé pour chaque plat.</span></li>
        </ul>
      </div>
    ),
  },
  {
    id: 'formation', titre: 'Formation des équipes',
    contenu: (
      <div className={s.pile}>
        <div className={s.texte}>
          <h3>Votre équipe en salle, à l’aise avec le vin</h3>
          <p>Le pense-bête des accords tient sur une page : pour chaque plat, les trois vins proposés en premier, avec leur prix. À garder au passe ou en poche pendant le service.</p>
        </div>
        <figure className={s.penseBete}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/accueil/service/pense-bete.webp" alt="Pense-bête des accords d’un restaurant d’exemple" loading="lazy" width={900} height={350} />
        </figure>
        <div className={s.bientot}>
          <span className={s.etiquette}>Bientôt</span>
          <span><b>Une formation aux accords mets-vins</b>Quelques diapositives sur les principes d’accord, à parcourir avec votre personnel en salle.</span>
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
