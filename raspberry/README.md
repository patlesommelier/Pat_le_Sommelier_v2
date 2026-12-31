# Frigo Bluetooth — Raspberry Pi

Un Raspberry Pi par frigo. Son **lecteur Bluetooth USB est dans le frigo** (le câble passe par le joint de la porte) ; il écoute
les beacons **MOKO M1** (ou **Minew i9**) collés sous les bouteilles et envoie au site, toutes les 30 secondes, ceux qu'il entend avec la force
du signal et la pile. Le site décide si chaque bouteille est dans le frigo (seuil et délai réglés par frigo, super-admin →
**Frigos Bluetooth**).

## 1. Préparer le Pi (une fois)

1. **Raspberry Pi Imager** → *Raspberry Pi OS (other)* → **Raspberry Pi OS Lite (64-bit)** ; réglages : nom d'hôte
   (`frigo-pi-1`), utilisateur et mot de passe, Wi-Fi (pays BE), **SSH activé**.
2. Se connecter depuis le Mac : `ssh pat@frigo-pi-1.local`.
3. Mettre à jour : `sudo apt update && sudo apt full-upgrade -y && sudo apt install -y bluez python3-venv git`.
4. Avec un lecteur Bluetooth USB : désactiver le Bluetooth intégré, pour que tout passe par le lecteur du frigo :
   `echo "dtoverlay=disable-bt" | sudo tee -a /boot/firmware/config.txt && sudo reboot`.
   Vérifier ensuite : `bluetoothctl list` ne montre qu'un seul contrôleur.
   **Sans lecteur USB** (ex. Pi Zero 2 W dans un frigo vitré, Wi-Fi correct) : garder le Bluetooth intégré, sauter cette étape.
   S'il est bloqué (`rfkill list` : « Soft blocked: yes ») : `sudo rfkill unblock bluetooth` ; `installer.sh` le fait aussi.

## 2. Étalonner (facultatif)

```
python3 -m venv ~/qv-ble && ~/qv-ble/bin/pip install bleak
~/qv-ble/bin/python etalonner.py                    # tous les beacons, signal et pile en direct
~/qv-ble/bin/python etalonner.py 78:50:05:05:AC:6D  # un seul beacon
```
Mesures de référence (lecteur dans le frigo, M1 à 0 dBm) : -54 à -57 dBm dans le frigo porte fermée, -85 à -88 juste devant
→ seuil -75 dBm. Beacons réglés sur une émission toutes les 10 s (trame TLM seule, 0 dBm, pile ≈ 5 à 6 ans) : délai de sortie 300 s.

## 3. Installer le service

1. Super-admin → **Frigos Bluetooth** → *Ajouter un boîtier* (frigo existant ou nouveau) : noter **QV_URL** et **QV_JETON**
   (le jeton n'est affiché qu'une fois).
2. Sur le Pi, dans ce dossier : `bash installer.sh`, puis coller l'adresse et le jeton.
3. Suivre le programme : `journalctl -u quidvinum-ble -f` (une ligne toutes les 30 secondes : beacons envoyés, frigo, seuil).

Réglages : `/boot/firmware/quidvinum/quidvinum-ble.conf` (l'ancien `/etc/quidvinum-ble.conf` est recopié là à la mise à
jour). Ce fichier se lit aussi depuis un ordinateur, carte branchée (dossier `quidvinum` de la partition « bootfs »).
Après une modification : `sudo systemctl restart quidvinum-ble`.

## 4. Appairer les bouteilles

Super-admin → **Frigos Bluetooth** → *Appairer un beacon* : l'adresse du beacon (QR code ou étiquette, ex. `78500505AC6D`),
le vin, le millésime et le frigo. Bientôt depuis l'app iPhone, en scannant le QR code.

### Beacons Minew i9

Le Pi reconnaît aussi les **Minew i9** (code FCC 2ABU6-I9) : ils n'envoient pas de trame Eddystone, mais des données de
service **FFF2** = tension de la pile en mV (2 octets), major, minor, puis l'adresse du beacon (6 octets). Livrés non
connectables et réglés sur une émission toutes les ~0,55 s : la pile durera moins longtemps qu'un MOKO réglé à 10 s.

### Écoute passive (piles des beacons)

Le Pi peut écouter les beacons **sans les interroger** (écoute passive, `QV_ECOUTE=passive` dans le fichier de
réglages). En écoute active (par défaut), chaque annonce reçoit une question à laquelle le beacon répond par une émission
de plus. `installer.sh` active le moniteur d'annonces de BlueZ (`Experimental = true` dans `/etc/bluetooth/main.conf`).
Si l'écoute passive est refusée, ou n'entend rien pendant 2 minutes, le Pi repasse tout seul en écoute active.
**Pas encore par défaut** : sur le premier boîtier (BlueZ 5.82), le moniteur s'enregistre mais ne signale aucune annonce.

Le site garde aussi la tension de la pile toutes les 15 minutes environ : courbe dans la page « Détail » de la bouteille.

### Grand frigo : plusieurs dongles

Brancher un dongle Bluetooth USB par zone du frigo (Pi 3/4/5 : prises USB du Pi ; Pi Zero : petit hub USB), chacun au bout
de sa rallonge (5 m au plus). Le Bluetooth intégré reste désactivé (étape 1.4). Vérifier : `bluetoothctl list` montre un
contrôleur par dongle. Le programme les écoute tous et garde, pour chaque beacon, le meilleur signal sur les 30 secondes.
Pour n'en écouter que certains : `QV_ADAPTATEURS=hci0,hci1` dans `/etc/quidvinum-ble.conf`, puis
`sudo systemctl restart quidvinum-ble`. Après avoir ajouté un dongle, redémarrer le service et refaire l'étalonnage :
avec deux lecteurs, le signal relevé est plus fort, le seuil du frigo peut devoir être ajusté.

## 5. Configuration depuis un téléphone (Wi-Fi et jeton)

Le service `qv-config` (installé par `installer.sh`) remplace le clavier et l'écran :

- Boîtier sans jeton, ou sans Internet depuis 2 minutes → il ouvre son propre Wi-Fi **« QuidVinum-XXXX »**
  (mot de passe `quidvinum`, modifiable avec `QV_HOTSPOT_MDP=` dans les réglages ; XXXX = fin du numéro de série du Pi).
- Sur le téléphone : rejoindre ce réseau. La page s'ouvre toute seule (sinon taper `http://10.42.0.1`).
  Choisir le Wi-Fi du restaurant, taper son mot de passe et le **jeton du boîtier** (super-admin → Frigos Bluetooth),
  puis *Enregistrer*. Le réseau « QuidVinum » disparaît et le boîtier rejoint le Wi-Fi choisi.
- Mot de passe faux, ou Wi-Fi changé plus tard : le réseau « QuidVinum » revient au bout de 2 à 3 minutes.
  Sans réponse, il se referme après 10 minutes pour réessayer les Wi-Fi connus, puis revient.
- Les Wi-Fi donnés (5 au plus) sont gardés dans `/boot/firmware/quidvinum/wifi.json`.

Suivre : `journalctl -u qv-config -f`. Demande Raspberry Pi OS Bookworm ou plus récent (NetworkManager).
Pendant que le réseau « QuidVinum » est ouvert, le boîtier n'envoie rien au site (le Wi-Fi sert à la configuration).

## 6. Protéger la carte mémoire

`bash proteger.sh on` : le système passe en lecture seule (la carte ne s'use plus, et une coupure de courant brutale ne
l'abîme pas). Les réglages restent modifiables, ils sont sur `/boot/firmware/quidvinum`. Le boîtier redémarre.

- Voir l'état : `bash proteger.sh`.
- **Avant une mise à jour** (`git pull`, `installer.sh`, `apt`) : `bash proteger.sh off` (redémarrage), faire la mise à
  jour, puis `bash proteger.sh on`. Sinon tout ce qui est installé disparaît au redémarrage suivant.
- Les journaux (`journalctl`) repartent de zéro à chaque redémarrage.

## 7. Carte toute prête pour les boîtiers suivants

Une fois, sur un boîtier qui marche (installé, **non protégé**) :

1. `bash preparer-image.sh` : efface le jeton et les Wi-Fi (garde l'adresse du site), renomme le boîtier `quidvinum`,
   puis l'éteint.
2. Carte dans le Mac. Dans Terminal : `diskutil list` (repérer la carte, ex. `/dev/disk4`, **vérifier la taille**), puis
   `diskutil unmountDisk /dev/disk4` et `sudo dd if=/dev/rdisk4 of=~/quidvinum-frigo.img bs=4m status=progress`.
   L'image fait la taille de la carte : utiliser une petite carte (16 Go) pour le modèle.
3. Remettre la carte dans le boîtier modèle et le reconfigurer depuis un téléphone (section 5).

Pour chaque nouveau boîtier : **Raspberry Pi Imager** → *Choisir l'OS* → *Utiliser une image personnalisée* →
`quidvinum-frigo.img` → écrire sur une carte au moins aussi grande (refuser les réglages personnalisés proposés).
Carte dans le Pi, dongle branché, courant : au démarrage il prend un nom à lui (`frigo-xxxx.local`) et ouvre son réseau
« QuidVinum-XXXX ». Créer son jeton dans le super-admin (*Ajouter un boîtier*) et le donner depuis le téléphone.
Puis, pour la durée : `ssh pat@frigo-xxxx.local` et `bash proteger.sh on` (dossier du projet, `raspberry`).

### Position de la bouteille (accéléromètre MOKO)

Le MOKO M1 a un accéléromètre. Dans **BeaconX Pro**, mettre un slot libre en **« 3-axis Acc »** : le Pi lit cette trame
(données de service FEAB, type 0x60, adresse du beacon à la fin) et envoie X, Y, Z au site. Beacon collé à plat sous le fond :
bouteille debout, la pesanteur est sur Z ; couchée, sur X et Y. Le site en déduit la position (**horizontale**, **verticale**
ou inclinée), affichée dans super-admin → Frigos Bluetooth, et ne la mesure que quand le beacon est dans le frigo (signal
au-dessus du seuil). Le site note aussi le **dernier mouvement** de la bouteille dans le frigo : position changée d'au
moins 15° entre deux mesures au repos, ou manipulée (une mesure s'écarte d'au moins 0,2 g de la pesanteur). Pour la pile : émission lente (ou Trigger sur mouvement), la trame TLM restant à 10 s.

### Alerte « manipulée sans sortir » et historique des bouteilles

- Le Pi envoie aussi la **température de la puce** du beacon (trame TLM ; ±5 °C d'un beacon à l'autre, fiable surtout pour
  ses variations). Une hausse rapide d'au moins 3 °C dans le frigo (beacon tenu en main) ou un mouvement, la bouteille
  restant ensuite dans le frigo, déclenche l'alerte (seulement une fois la bouteille **posée** : arrivée dans le frigo puis
  immobile pendant 5 minutes ; les mouvements d'avant sont le rangement) **« À vérifier : manipulée sans sortir »** dans super-admin → Frigos
  Bluetooth (balise peut-être détachée et mise sur une autre bouteille). Bouton *Vérifiée* une fois contrôlé sur place.
- **Beacon de référence** : un beacon fixé dans le frigo (pas sur une bouteille) donne la température du frigo ; si tout
  le frigo se réchauffe (porte ouverte), ce n'est pas pris pour une manipulation.
- **Historique** de chaque bouteille (bouton *Historique*) : lieux, températures de la bouteille et du frigo, mouvements par
  période. Un point toutes les 15 minutes et chaque événement, pour tout boîtier qui entend le beacon. Pour suivre la
  bouteille **depuis le vigneron**, installer un boîtier chez lui (ou dans la camionnette) : *Ajouter un boîtier* → frigo
  « Aucun » ; ailleurs, la bouteille n'est pas entendue et la courbe s'interrompt.
