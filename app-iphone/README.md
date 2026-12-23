# Quid Vinum — app iPhone

Remplace l'app WineMS. Onglets :

- **Associer** : on choisit un vin du frigo et son millésime, puis on scanne les tags NFC des bouteilles l'un après l'autre.
  Pour un **frigo Bluetooth** (Raspberry Pi), on choisit en plus le frigo, puis « Scanner les QR codes des beacons » : l'appareil photo lit le QR code du beacon MOKO collé sous chaque bouteille. (Depuis l'ajout de l'appareil photo, l'app doit être réinstallée une fois avec `npx expo run:ios --device --configuration Release`.)
- **Frigos** : l'état de chaque frigo (en service, au dépôt, en maintenance), sa connexion, sa température et ses bouteilles. On change l'état en touchant la pastille.
- **Retours** : « Rendre à LVQNEP » une bouteille reprise dans un frigo (scan de son tag NFC, ou du QR code de son beacon) : elle n'est pas facturée au restaurant et revient dans le stock de LVQNEP. « Réinitialiser des tags » : les tags récupérés sur des bouteilles bues sont libérés pour de nouvelles bouteilles.

L'app parle au site (`https://quidvinum.com` par défaut) avec un **code d'accès** créé dans l'admin, page « Tags et bouteilles ».

## 1. Le compte Apple Developer (une seule fois)

1. Sur l'iPhone, installer l'app **Apple Developer**, onglet « Compte », « S'inscrire maintenant ».
   Ou sur le Mac : https://developer.apple.com/programs/enroll/
2. Le compte Apple doit avoir l'authentification à deux facteurs.
3. Coût : 99 USD par an. Validation en général sous 24 à 48 heures.

## 2. Préparer le Mac (une seule fois)

1. Installer **Xcode** depuis l'App Store, l'ouvrir une fois et accepter la licence.
2. Xcode → Réglages → Comptes → « + » → ajouter le compte Apple Developer.
3. Installer **Node.js** (version LTS) : https://nodejs.org
4. Dans le Terminal : `sudo gem install cocoapods` (ou `brew install cocoapods`).

## 3. Installer l'app sur l'iPhone depuis le Mac

```bash
git clone https://github.com/patlesommelier/Pat_le_Sommelier_v2.git
cd Pat_le_Sommelier_v2/app-iphone
npm install
npx expo run:ios --device --configuration Release
```

- Brancher l'iPhone au Mac avec un câble et le déverrouiller. Choisir l'iPhone dans la liste.
- La première fois, Xcode demande l'équipe (« Team ») : choisir le compte développeur.
- Sur l'iPhone : Réglages → Confidentialité et sécurité → **Mode développeur** → activer, puis redémarrer.
- Si l'app ne s'ouvre pas : Réglages → Général → VPN et gestion de l'appareil → faire confiance au développeur.

## 4. Premier lancement

1. Dans l'admin Quid Vinum, « Tags et bouteilles », créer un code d'accès.
2. Le copier, l'envoyer sur l'iPhone (AirDrop, Notes), le coller dans l'app.

## 5. Alertes (notifications)

L'onglet **Alertes** choisit ce que l'iPhone reçoit : bouteille retirée, bouteille vendue, anomalies (frigo déconnecté,
température hors 4–20 °C, bouteille sortie d'un frigo qui n'est pas en service). Le site vérifie toutes les minutes.

Réglage une seule fois, sur le compte Apple Developer :

1. https://developer.apple.com/account → « Certificates, IDs & Profiles » → **Keys** → « + ».
2. Nom : « Quid Vinum notifications ». Cocher **Apple Push Notifications service (APNs)**, « Configure » :
   environnement **Sandbox & Production**, restriction **Team Scoped (All Topics)**. Continuer, enregistrer.
3. **Télécharger** le fichier `AuthKey_XXXXXXXXXX.p8` (une seule fois possible : le garder en lieu sûr).
   Noter le **Key ID** (10 caractères) et le **Team ID** (en haut à droite de la page, ou dans « Membership »).
4. Dans Coolify, variables de l'application :
   - `APNS_KEY` : tout le contenu du fichier .p8 (ouvert avec TextEdit), lignes BEGIN et END comprises ;
   - `APNS_KEY_ID` : le Key ID ;
   - `APNS_TEAM_ID` : le Team ID.
   Puis « Deploy ».
5. Dans l'app, onglet Alertes : « Envoyer une alerte d'essai ».

Après l'ajout des alertes, l'app doit être réinstallée depuis le Mac (nouveau téléchargement, puis étapes 3 et la
« Team » dans Xcode si elle est redemandée).

## 6. Plus tard : TestFlight

Pour installer l'app sans câble ni Mac, il faudra la publier sur TestFlight (App Store Connect, identifiant `com.lvqnep.quidvinum`). À faire une fois le compte développeur actif.

## Pour le développeur

- Ne pas modifier `ios/` à la main : la configuration native est dans `app.json` (plugins NFC et SecureStore).
- Vérifier : `npx tsc --noEmit`.
- API utilisées : `GET /api/app/vins`, `POST /api/app/tags`, `GET /api/app/frigos`, `POST /api/app/frigos/<id>` (`{cycle: 0|1|2}`).
