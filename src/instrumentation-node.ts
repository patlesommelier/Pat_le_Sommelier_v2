// Relances de la mise en route (e-mails le lendemain puis 3 jours après l'inscription) et rappels d'inventaire du lundi :
// vérifiés toutes les heures.
import { envoyerRelances } from './lib/inscription/relances';
import { envoyerRappelsInventaire } from './lib/inscription/rappel-inventaire';
import { catalogueDepuisWineMS, synchroniserFrigos } from './lib/frigos/winems';
import { traiterFrigos } from './lib/frigos/mouvements';
import { releverCentiloc } from './lib/centiloc/tache';
import { envoyerAlertesFrigos } from './lib/alertes/frigos';
import { requete } from './lib/db';
import { modeDemo, remettreDemo, simulerFrigo } from './lib/demo';

const demo = modeDemo();

const passer = () => {
  envoyerRelances()
    .then((n) => { if (n) console.log(`[relances] ${n} e-mail(s) de relance envoyé(s)`); })
    .catch((e) => console.error('[relances]', e));
  // Rappels d'inventaire du lundi matin (fréquence choisie dans les Paramètres du restaurant).
  envoyerRappelsInventaire()
    .then((n) => { if (n) console.log(`[inventaire] ${n} rappel(s) d'inventaire envoyé(s)`); })
    .catch((e) => console.error('[inventaire]', e));
};
if (!demo) setTimeout(passer, 5 * 60 * 1000); // après le démarrage (migrations faites, serveur prêt)
if (!demo) setInterval(passer, 60 * 60 * 1000);

// Frigos connectés WineMS : bouteilles présentes et état des frigos, relus toutes les 3 minutes (sans configuration : rien).
const frigos = () => synchroniserFrigos().catch((e) => console.error('[frigos]', (e as Error).message));
if (!demo) setTimeout(frigos, 60 * 1000);
if (!demo) setInterval(frigos, 3 * 60 * 1000);
// Vins ajoutés dans WineMS, même pas encore dans un frigo : dans le catalogue LVQNEP, à valider ; relus toutes les 15 minutes.
const catalogueWineMS = () => catalogueDepuisWineMS().catch((e) => console.error('[frigos] catalogue', (e as Error).message));
if (!demo) setTimeout(catalogueWineMS, 90 * 1000);
if (!demo) setInterval(catalogueWineMS, 15 * 60 * 1000);

// Frigos connectés, toutes les 10 minutes : bons de livraison (bouteilles arrivées), bons d'achat (bouteilles vendues),
// puis, le mois terminé, la facture des bouteilles vendues.
const bonsFrigos = () => traiterFrigos().catch((e) => console.error('[frigos] bons', (e as Error).message));
setTimeout(bonsFrigos, 2 * 60 * 1000);
setInterval(bonsFrigos, 10 * 60 * 1000);

// Relevé direct des plaques Centiloc, toutes les minutes (internalisation des frigos, étape 1) : état des tags et des
// plaques, journal des écarts avec WineMS. Ne touche pas aux ventes. Sans réglages CENTILOC_* : rien.
const centiloc = () => releverCentiloc().catch((e) => console.error('[centiloc]', (e as Error).message));
if (!demo) setTimeout(centiloc, 75 * 1000);
if (!demo) setInterval(centiloc, 60 * 1000);

// Alertes des frigos pour l'app iPhone (retraits, ventes, anomalies), toutes les minutes, juste après le relevé Centiloc.
// Sans réglages APNS_* : rien.
const alertes = () => envoyerAlertesFrigos(requete)
  .then((n) => { if (n) console.log(`[alertes] ${n} notification(s) envoyée(s)`); })
  .catch((e) => console.error('[alertes]', (e as Error).message));
if (!demo) setTimeout(alertes, 105 * 1000);
if (!demo) setInterval(alertes, 60 * 1000);

// Plateforme de démonstration (MODE_DEMO=1) : le frigo simulé toutes les 10 minutes, et la base remise à zéro chaque nuit
// (à 4 h, heure de Bruxelles). Aucun service extérieur n'est appelé (voir plus haut).
if (demo) {
  const simuler = () => simulerFrigo().catch((e) => console.error('[démo] frigo', (e as Error).message));
  setTimeout(simuler, 45 * 1000);
  setInterval(simuler, 10 * 60 * 1000);
  let faiteLe = '';
  setInterval(() => {
    const maintenant = new Date();
    const jour = maintenant.toLocaleDateString('fr-CA', { timeZone: 'Europe/Brussels' });
    const heure = Number(new Intl.DateTimeFormat('fr-BE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Brussels' }).format(maintenant));
    if (heure === 4 && faiteLe !== jour) { faiteLe = jour; remettreDemo().catch((e) => console.error('[démo] remise à zéro', (e as Error).message)); }
  }, 5 * 60 * 1000);
}
