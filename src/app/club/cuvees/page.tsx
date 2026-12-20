// Cuvées exclusives du club LVQNEP : la cuvée de chaque année, faite avec un vigneron, attribuée aux membres.
// La cuvée 2023 (Meursault « Les Clous », WineGlobe et fût de chêne) : textes de Pat, photos dans public/lvqnep/cuvee-2023.
import { porteClub, type ParamsClub } from '../porte';
import { EnteteBoutique, TitreSection } from '@/components/boutique/Entete';

const P = '/lvqnep/cuvee-2023';

/** Chapitre : un surtitre « Thème ❘ Sujet », un titre, le texte ; une image à côté quand il y en a une. */
function Chapitre({ theme, sujet, image, alt, cote = 'droite', large = false, children }: {
  theme: string; sujet: string; image?: string; alt?: string; cote?: 'droite' | 'gauche'; large?: boolean; children: React.ReactNode;
}) {
  return (
    <section className={`lv-chapitre${image ? ` lv-chapitre-image lv-chapitre-${cote}` : ''}${large ? ' lv-chapitre-large' : ''}`}>
      <div className="lv-chapitre-texte">
        <span className="lv-dispo">{theme}</span>
        <h2 className="lv-bellota">{sujet}</h2>
        {children}
      </div>
      {image && <figure className="lv-chapitre-figure"><img src={image} alt={alt ?? ''} loading="lazy" /></figure>}
    </section>
  );
}

export default async function Cuvees({ searchParams }: { searchParams: Promise<ParamsClub> }) {
  const p = await porteClub(await searchParams);
  if (!p.ok) return p.ecran;
  return (
    <div className="bo"><EnteteBoutique email={p.compte.email} actif="cuvees" />
      <main className="pile lv-page lv-cuvee-page" style={{ gap: 0 }}>
        <TitreSection>Les cuvées exclusives</TitreSection>
        <p className="lv-cuvee-intro">De temps en temps, nous proposons une cuvée exclusive développée avec un grand vigneron. Chaque projet est unique et n’est pas destiné à la vente : elle n’est accessible qu’aux membres du club.</p>

        {/* Ouverture : la caisse, les deux bouteilles */}
        <header className="lv-cuvee-ouverture">
          <figure className="lv-cuvee-caisse"><img src={`${P}/caisse.webp`} alt="La caisse de la cuvée 2023 : deux bouteilles de Meursault Les Clous" /></figure>
          <div className="lv-cuvee-ouverture-texte">
            <span className="lv-dispo">La cuvée LVQNEP 2023</span>
            <h1 className="lv-bellota">Meursault « Les Clous »</h1>
            <p className="lv-cuvee-sous-titre">Un même vin mais deux élevages différents : le WineGlobe et le fût de chêne.</p>
            <a href="#allocation" className="lv-rubrique-lien">Votre allocation ↓</a>
          </div>
        </header>

        <Chapitre theme="Le projet" sujet="Le Chardonnay" image={`${P}/wineglobe.webp`} alt="Un WineGlobe, globe de verre d’élevage" cote="droite">
          <p>Le chardonnay est un cépage mis à toutes les sauces, de la pire à la meilleure : du vin bon marché sud-africain au Montrachet, des bulles de Champagne au Jura ouillé. On dit que c’est un cépage peu aromatique, qui ne goûte pas grand-chose, et qu’il faut l’arrondir et le vinifier magistralement pour révéler toute sa complexité.</p>
          <p>La cuvée 2023 des Vins Qui N’Existent Pas essaie de retrouver l’essence même de ce cépage, et de faire un chardonnay le plus pur possible. Pour cela, une moitié du vin a fermenté et vieilli dans un WineGlobe, un contenant en verre totalement neutre ; l’autre moitié dans un fût de chêne, pour pouvoir comparer.</p>
        </Chapitre>

        <Chapitre theme="La parcelle" sujet="Meursault" image={`${P}/vignes.webp`} alt="Les vignes de Meursault" cote="gauche" large>
          <p>Le nom de Meursault évoque un vin de Bourgogne blanc ample, gras, concentré sur des saveurs de noisette, de tilleul et d’aubépine, et qui vieillit avec bonheur. Image d’une très grande tradition, Meursault a évolué, a changé comme toute la Bourgogne : le village et ses vins sont ancrés dans le présent autant qu’ils puisent dans le passé.</p>
          <p>Le terroir de Meursault est très étendu : environ 360 hectares de vignes entre Puligny-Montrachet, Auxey-Duresses et Volnay. Cette étroite bande de terre est comprise entre 260 et 300 mètres d’altitude, dans une zone où la pente va de modérée à très forte dans certaines parties des premiers crus.</p>
        </Chapitre>

        <Chapitre theme="Le lieu-dit" sujet="Les Clous">
          <p>Les lieux-dits de niveau village portent en eux une part de l’esprit des vins de la commune. Certains de ces vins très qualitatifs sont isolés et donnent leur nom à des bouteilles très recherchées, un fait quasiment unique dans la Côte de Beaune. C’est le cas du lieu-dit « Les Clous ». Faisant suite aux Gorges de Narvaux, il est exposé plein est, sur des terres hautes remises en valeur dans l’entre-deux-guerres.</p>
          <p>Les sols de marnes confèrent au Meursault Les Clous des allures de Corton-Charlemagne : les vins sont puissants, et leurs arômes complexes d’épices sont originaux. Ils possèdent une distinction naturelle qui peut aller vers des sommets. Des vins souvent assez longs à se faire, tendus, et possédant une énergie rare.</p>
        </Chapitre>

        <Chapitre theme="Vinification" sujet="Fût de chêne et WineGlobe">
          <p>Nous avons eu la chance d’avoir accès à une pièce de l’un des plus grands vignerons de Bourgogne, perfectionniste et discret. La parcelle a été vendangée à la main, en ne gardant que le meilleur du raisin, avec des rendements extrêmement bas.</p>
          <p>Nous avons fermenté et élevé la moitié du vin dans un fût de chêne classique, et l’autre moitié dans un WineGlobe, un contenant en verre d’une très grande neutralité, avec une nano-oxygénation parfaitement contrôlée. Le vin évolue ainsi sans les arômes apportés par le bois, ni l’oxydation liée à la perméabilité du fût. En vinifiant le même vin de deux manières, l’idée est d’isoler l’aromatique du chardonnay, et de permettre à chacun de comparer.</p>
        </Chapitre>

        <Chapitre theme="L’œnologue" sujet="Benjamin Beauné">
          <p>Benjamin Beauné, œnologue bourguignon renommé, qui travaille entre autres avec Arnaud Ente et Jules Desjourneys, nous aide à prendre les bonnes décisions. Benjamin a une très grande expérience du vieillissement du vin et des nouveaux types de contenants.</p>
        </Chapitre>

        {/* Les deux vins, côte à côte */}
        <section className="lv-cuvee-vins">
          <div className="lv-cuvee-vins-titre"><span className="lv-dispo">Les vins</span><h2 className="lv-bellota">Deux lectures du même raisin</h2></div>
          <div className="lv-cuvee-duo">
            <article className="lv-cuvee-vin">
              <figure><img src={`${P}/bouteille-wineglobe.webp`} alt="Meursault Les Clous 2023, élevage en WineGlobe" loading="lazy" /></figure>
              <span className="lv-dispo">Élevage en WineGlobe</span>
              <h3 className="lv-bellota">Meursault « Les Clous » 2023</h3>
              <p>Les Clous domine le village de Meursault, à près de 300 mètres, sur des marnes et des calcaires exposés à l’est. Un terroir d’altitude, qui donne au chardonnay sa tension plus que sa rondeur. Sur ce millésime 2023, chaud et généreux, c’est justement cette tension que nous avons voulu garder intacte.</p>
              <p>Le WineGlobe est un globe de verre soufflé. Il n’apporte rien au vin : ni tanin, ni arôme de bois. La lente respiration qui patine les blancs élevés en fût est remplacée par une nano-oxygénation parfaitement contrôlée. Le vin y reste tel que le raisin l’a fait.</p>
              <p>La robe est or pâle, presque argentée, aux reflets verts. Le nez est d’une grande netteté : citron frais, poire blanche, fleur d’acacia, puis la pierre à fusil et une pointe de craie. La noisette est là, mais discrète, en retrait derrière le fruit.</p>
              <p>En bouche, l’attaque est droite, presque cristalline. Le vin est tendu, salin, avec un toucher plus brut, sans la patine du bois. La minéralité domine du début à la fin : pierre mouillée, zeste de citron, une amertume fine et noble. La finale est longue, vibrante, et laisse la bouche fraîche.</p>
              <p>C’est le Meursault dans sa version la plus pure, celle du terroir sans intermédiaire. À servir frais, vers 10–11 °C, sur des huîtres, un carpaccio de Saint-Jacques, un bar en croûte de sel.</p>
              <p className="lv-cuvee-garde"><b>Garde</b> — Il faut l’attendre : il s’ouvrira avec le temps. À boire de 2028 à 2040.</p>
            </article>
            <article className="lv-cuvee-vin">
              <figure><img src={`${P}/bouteille-fut.webp`} alt="Meursault Les Clous 2023, élevage en fût de chêne" loading="lazy" /></figure>
              <span className="lv-dispo">Élevage en fût de chêne</span>
              <h3 className="lv-bellota">Meursault « Les Clous » 2023</h3>
              <p>Même terroir, même raisin. Mais ici, l’élevage suit la tradition de Meursault : le fût de chêne, où le vin respire lentement sur ses lies pendant de longs mois. Le bois ne doit pas se faire entendre ; il donne au vin sa patine, sa chair et sa profondeur.</p>
              <p>La robe est or clair, plus soutenue. Le nez est chaleureux et enveloppant : poire mûre, pêche blanche, noisette grillée, amande fraîche, une touche de brioche et de beurre frais. Derrière, la trame minérale du lieu reste perceptible, avec cette note de silex propre aux Clous.</p>
              <p>En bouche, l’attaque est ample, ronde, soyeuse. Le gras est présent sans lourdeur, porté par une acidité qui garde l’ensemble en équilibre. Les notes grillées et beurrées se mêlent au fruit mûr, puis la finale s’allonge, saline et noisettée, avec une légère vanille qui s’estompe sur la pierre.</p>
              <p>C’est le Meursault classique, généreux et profond, celui des grandes tables bourguignonnes. À servir vers 12–13 °C, sur une volaille de Bresse à la crème, un homard au beurre blanc, des ris de veau ou un comté de 24 mois.</p>
              <p className="lv-cuvee-garde"><b>Garde</b> — Il se goûte déjà bien ; sa complexité se révélera pleinement entre 2028 et 2035.</p>
            </article>
          </div>
          <p className="lv-cuvee-conclusion lv-bellota">Dégustées côte à côte, les deux versions racontent le même raisin avec deux caractères : la tension et la pureté d’un côté, la rondeur et la profondeur de l’autre.</p>
        </section>

        {/* Allocation */}
        <section id="allocation" className="carte-bo lv-cuvee lv-cuvee-allocation">
          <span className="lv-dispo">Disponibilité ❘ sur allocation</span>
          <h2 className="lv-bellota">Allocation</h2>
          <p>Les bouteilles ne sont disponibles que sur allocation, et réservées aux membres. Chaque membre a accès à une seule caisse de six bouteilles : trois élevées en fût de chêne, et trois en WineGlobe.</p>
          <p className="lv-cuvee-prix"><b>600 € HTVA</b> la caisse de six, envoi compris en Belgique et en France.</p>
        </section>
      </main>
    </div>
  );
}
