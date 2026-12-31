#!/bin/bash
# Installe le programme Quid Vinum BLE sur un Raspberry Pi (Raspberry Pi OS Lite), comme service qui démarre tout seul.
#   bash installer.sh
# Demande l'adresse du site et le jeton du boîtier (super-admin → Frigos Bluetooth → Ajouter un boîtier) ; on peut les
# laisser vides et les donner plus tard depuis un téléphone (réseau « QuidVinum-XXXX », voir qv_config.py).
set -e
DOSSIER=/opt/quidvinum-ble
sudo apt-get install -y bluez python3-venv >/dev/null
sudo mkdir -p "$DOSSIER"
REGLAGES=/boot/firmware/quidvinum
sudo cp "$(dirname "$0")/quidvinum_ble.py" "$(dirname "$0")/qv_config.py" "$DOSSIER/"
[ -d "$DOSSIER/venv" ] || sudo python3 -m venv "$DOSSIER/venv"
sudo "$DOSSIER/venv/bin/pip" install --quiet bleak
# Bluetooth allumé à chaque démarrage. Raspberry Pi OS le bloque parfois au premier démarrage (rfkill « soft blocked »,
# vu sur un Pi Zero 2 W) : on le débloque, et à chaque démarrage du service.
sudo rfkill unblock bluetooth 2>/dev/null || true
sudo sed -i 's/^#\?AutoEnable=.*/AutoEnable=true/' /etc/bluetooth/main.conf || true
# Écoute passive (le Pi n'interroge pas les beacons, leurs piles durent plus longtemps) : moniteur d'annonces de BlueZ,
# encore « expérimental » sur Raspberry Pi OS.
if grep -q '^#\? *Experimental *=' /etc/bluetooth/main.conf; then
  sudo sed -i 's/^#\? *Experimental *=.*/Experimental = true/' /etc/bluetooth/main.conf
else
  sudo sed -i '/^\[General\]/a Experimental = true' /etc/bluetooth/main.conf
fi
sudo systemctl restart bluetooth || true
# Réglages sur la partition de démarrage : ils restent modifiables quand la carte est protégée (proteger.sh).
sudo mkdir -p "$REGLAGES"
if [ ! -f "$REGLAGES/quidvinum-ble.conf" ] && [ -f /etc/quidvinum-ble.conf ]; then
  sudo cp /etc/quidvinum-ble.conf "$REGLAGES/quidvinum-ble.conf"
fi
if [ ! -f "$REGLAGES/quidvinum-ble.conf" ]; then
  echo "Laisser vide pour configurer plus tard depuis un téléphone (réseau Wi-Fi « QuidVinum-… »)."
  read -r -p "Adresse du site (QV_URL, ex. https://demo.quidvinum.com/api/frigos/ble) : " URL
  read -r -p "Jeton du boîtier (QV_JETON, commence par qvb_) : " JETON
  # « QV_URL=… » ou « QV_JETON=… » collé en entier : seule la valeur est gardée (espaces autour enlevés).
  URL=$(printf '%s' "$URL" | sed -E 's/^[[:space:]]*(QV_URL=)?//; s/[[:space:]]+$//')
  JETON=$(printf '%s' "$JETON" | sed -E 's/^[[:space:]]*(QV_JETON=)?//; s/[[:space:]]+$//')
  printf 'QV_URL=%s\nQV_JETON=%s\nQV_PERIODE=30\n' "$URL" "$JETON" | sudo tee "$REGLAGES/quidvinum-ble.conf" >/dev/null
fi
sudo tee /etc/systemd/system/quidvinum-ble.service >/dev/null <<UNIT
[Unit]
Description=Quid Vinum BLE (beacons des bouteilles du frigo)
After=bluetooth.target network-online.target
Wants=network-online.target

[Service]
ExecStartPre=-/usr/sbin/rfkill unblock bluetooth
ExecStartPre=/usr/bin/bluetoothctl power on
ExecStart=$DOSSIER/venv/bin/python $DOSSIER/quidvinum_ble.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
# Page de configuration depuis un téléphone (Wi-Fi et jeton), avec NetworkManager (Raspberry Pi OS Bookworm et plus récent).
if command -v nmcli >/dev/null; then
  # Dans le réseau « QuidVinum-XXXX », toute adresse mène au boîtier : le téléphone ouvre la page tout seul.
  sudo mkdir -p /etc/NetworkManager/dnsmasq-shared.d
  echo "address=/#/10.42.0.1" | sudo tee /etc/NetworkManager/dnsmasq-shared.d/qv-portail.conf >/dev/null
  sudo tee /etc/systemd/system/qv-config.service >/dev/null <<UNIT
[Unit]
Description=Quid Vinum : configuration du boîtier depuis un téléphone (Wi-Fi, jeton)
After=NetworkManager.service
Wants=NetworkManager.service

[Service]
ExecStart=/usr/bin/python3 $DOSSIER/qv_config.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
  QV_CONFIG=1
else
  echo "NetworkManager absent : pas de configuration depuis un téléphone (Wi-Fi à régler à la main)."
fi
sudo systemctl daemon-reload
sudo systemctl enable quidvinum-ble
if [ -n "$QV_CONFIG" ]; then sudo systemctl enable qv-config && sudo systemctl restart qv-config; fi
# Redémarré à chaque installation : il relit ses réglages et la nouvelle version du programme.
sudo systemctl restart quidvinum-ble
echo "Installé. Suivre le programme : journalctl -u quidvinum-ble -f  (configuration : journalctl -u qv-config -f)"
