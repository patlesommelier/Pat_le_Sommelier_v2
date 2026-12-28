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

Réglages : `/etc/quidvinum-ble.conf`. Après une modification : `sudo systemctl restart quidvinum-ble`.

## 4. Appairer les bouteilles

Super-admin → **Frigos Bluetooth** → *Appairer un beacon* : l'adresse du beacon (QR code ou étiquette, ex. `78500505AC6D`),
le vin, le millésime et le frigo. Bientôt depuis l'app iPhone, en scannant le QR code.

### Beacons Minew i9

Le Pi reconnaît aussi les **Minew i9** (code FCC 2ABU6-I9) : ils n'envoient pas de trame Eddystone, mais des données de
service **FFF2** = tension de la pile en mV (2 octets), major, minor, puis l'adresse du beacon (6 octets). Livrés non
connectables et réglés sur une émission toutes les ~0,55 s : la pile durera moins longtemps qu'un MOKO réglé à 10 s.

### Grand frigo : plusieurs dongles

Brancher un dongle Bluetooth USB par zone du frigo (Pi 3/4/5 : prises USB du Pi ; Pi Zero : petit hub USB), chacun au bout
de sa rallonge (5 m au plus). Le Bluetooth intégré reste désactivé (étape 1.4). Vérifier : `bluetoothctl list` montre un
contrôleur par dongle. Le programme les écoute tous et garde, pour chaque beacon, le meilleur signal sur les 30 secondes.
Pour n'en écouter que certains : `QV_ADAPTATEURS=hci0,hci1` dans `/etc/quidvinum-ble.conf`, puis
`sudo systemctl restart quidvinum-ble`. Après avoir ajouté un dongle, redémarrer le service et refaire l'étalonnage :
avec deux lecteurs, le signal relevé est plus fort, le seuil du frigo peut devoir être ajusté.
