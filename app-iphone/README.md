# Quid Vinum — app iPhone

Remplace l'app WineMS. Deux onglets :

- **Associer** : on choisit un vin du frigo et son millésime, puis on scanne les tags NFC des bouteilles l'un après l'autre.
- **Frigos** : l'état de chaque frigo (en service, au dépôt, en maintenance), sa connexion, sa température et ses bouteilles. On change l'état en touchant la pastille.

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

## 5. Plus tard : TestFlight

Pour installer l'app sans câble ni Mac, il faudra la publier sur TestFlight (App Store Connect, identifiant `com.lvqnep.quidvinum`). À faire une fois le compte développeur actif.

## Pour le développeur

- Ne pas modifier `ios/` à la main : la configuration native est dans `app.json` (plugins NFC et SecureStore).
- Vérifier : `npx tsc --noEmit`.
- API utilisées : `GET /api/app/vins`, `POST /api/app/tags`, `GET /api/app/frigos`, `POST /api/app/frigos/<id>` (`{cycle: 0|1|2}`).
