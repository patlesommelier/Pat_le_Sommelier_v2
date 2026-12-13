// Relances de la mise en route (e-mails le lendemain puis 3 jours après l'inscription) et rappels d'inventaire du lundi :
// vérifiés toutes les heures.
import { envoyerRelances } from './lib/inscription/relances';
import { envoyerRappelsInventaire } from './lib/inscription/rappel-inventaire';
import { catalogueDepuisWineMS, synchroniserFrigos } from './lib/frigos/winems';
import { traiterFrigos } from './lib/frigos/mouvements';
import { releverCentiloc } from './lib/centiloc/tache';
import { envoyerAlertesFrigos } from './lib/alertes/frigos';
import { requete } from './lib/db';

const passer = () => {
  envoyerRelances()
    .then((n) => { if (n) console.log(`[relances] ${n} e-mail(s) de relance envoyé(s)`); })
    .catch((e) => console.error('[relances]', e));
  // Rappels d'inventaire du lundi matin (fréquence choisie dans les Paramètres du restaurant).
  envoyerRappelsInventaire()
    .then((n) => { if (n) console.log(`[inventaire] ${n} rappel(s) d'inventaire envoyé(s)`); })
    .catch((e) => console.error('[inventaire]', e));
};
setTimeout(passer, 5 * 60 * 1000); // après le démarrage (migrations faites, serveur prêt)
setInterval(passer, 60 * 60 * 1000);

// Frigos connectés WineMS : bouteilles présentes et état des frigos, relus toutes les 3 minutes (sans configuration : rien).
const frigos = () => synchroniserFrigos().catch((e) => console.error('[frigos]', (e as Error).message));
setTimeout(frigos, 60 * 1000);
setInterval(frigos, 3 * 60 * 1000);
// Vins ajoutés dans WineMS, même pas encore dans un frigo : dans le catalogue LVQNEP, à valider ; relus toutes les 15 minutes.
const catalogueWineMS = () => catalogueDepuisWineMS().catch((e) => console.error('[frigos] catalogue', (e as Error).message));
setTimeout(catalogueWineMS, 90 * 1000);
setInterval(catalogueWineMS, 15 * 60 * 1000);

// Frigos connectés, toutes les 10 minutes : bons de livraison (bouteilles arrivées), bons d'achat (bouteilles vendues),
// puis, le mois terminé, la facture des bouteilles vendues.
const bonsFrigos = () => traiterFrigos().catch((e) => console.error('[frigos] bons', (e as Error).message));
setTimeout(bonsFrigos, 2 * 60 * 1000);
setInterval(bonsFrigos, 10 * 60 * 1000);

// Relevé direct des plaques Centiloc, toutes les minutes (internalisation des frigos, étape 1) : état des tags et des
// plaques, journal des écarts avec WineMS. Ne touche pas aux ventes. Sans réglages CENTILOC_* : rien.
const centiloc = () => releverCentiloc().catch((e) => console.error('[centiloc]', (e as Error).message));
setTimeout(centiloc, 75 * 1000);
setInterval(centiloc, 60 * 1000);

// Alertes des frigos pour l'app iPhone (retraits, ventes, anomalies), toutes les minutes, juste après le relevé Centiloc.
// Sans réglages APNS_* : rien.
const alertes = () => envoyerAlertesFrigos(requete)
  .then((n) => { if (n) console.log(`[alertes] ${n} notification(s) envoyée(s)`); })
  .catch((e) => console.error('[alertes]', (e as Error).message));
setTimeout(alertes, 105 * 1000);
setInterval(alertes, 60 * 1000);
