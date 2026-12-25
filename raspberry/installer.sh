#!/bin/bash
# Installe le programme Quid Vinum BLE sur un Raspberry Pi (Raspberry Pi OS Lite), comme service qui démarre tout seul.
#   bash installer.sh
# Demande l'adresse du site et le jeton du boîtier (super-admin → Frigos Bluetooth → Ajouter un boîtier).
set -e
DOSSIER=/opt/quidvinum-ble
sudo apt-get install -y bluez python3-venv >/dev/null
sudo mkdir -p "$DOSSIER"
sudo cp "$(dirname "$0")/quidvinum_ble.py" "$DOSSIER/"
[ -d "$DOSSIER/venv" ] || sudo python3 -m venv "$DOSSIER/venv"
sudo "$DOSSIER/venv/bin/pip" install --quiet bleak
# Bluetooth allumé à chaque démarrage.
sudo sed -i 's/^#\?AutoEnable=.*/AutoEnable=true/' /etc/bluetooth/main.conf || true
if [ ! -f /etc/quidvinum-ble.conf ]; then
  read -r -p "Adresse du site (QV_URL, ex. https://demo.quidvinum.com/api/frigos/ble) : " URL
  read -r -p "Jeton du boîtier (QV_JETON, commence par qvb_) : " JETON
  # « QV_URL=… » ou « QV_JETON=… » collé en entier : seule la valeur est gardée (espaces autour enlevés).
  URL=$(printf '%s' "$URL" | sed -E 's/^[[:space:]]*(QV_URL=)?//; s/[[:space:]]+$//')
  JETON=$(printf '%s' "$JETON" | sed -E 's/^[[:space:]]*(QV_JETON=)?//; s/[[:space:]]+$//')
  printf 'QV_URL=%s\nQV_JETON=%s\nQV_PERIODE=30\n' "$URL" "$JETON" | sudo tee /etc/quidvinum-ble.conf >/dev/null
  sudo chmod 600 /etc/quidvinum-ble.conf
fi
sudo tee /etc/systemd/system/quidvinum-ble.service >/dev/null <<UNIT
[Unit]
Description=Quid Vinum BLE (beacons des bouteilles du frigo)
After=bluetooth.target network-online.target
Wants=network-online.target

[Service]
ExecStartPre=/usr/bin/bluetoothctl power on
ExecStart=$DOSSIER/venv/bin/python $DOSSIER/quidvinum_ble.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable quidvinum-ble
# Redémarré à chaque installation : il relit ses réglages et la nouvelle version du programme.
sudo systemctl restart quidvinum-ble
echo "Installé. Suivre le programme : journalctl -u quidvinum-ble -f"
