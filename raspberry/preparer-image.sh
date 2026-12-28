#!/bin/bash
# Prépare ce boîtier pour en faire le modèle des suivants : on copiera ensuite sa carte mémoire en « image » à écrire
# sur la carte de chaque nouveau boîtier (voir README, « Carte toute prête »).
# À lancer sur un boîtier installé (installer.sh) et NON protégé (bash proteger.sh off). Il :
#   - efface le jeton et les Wi-Fi enregistrés (chaque restaurant donnera les siens depuis son téléphone),
#   - garde l'adresse du site,
#   - renomme le boîtier « quidvinum » (chaque copie prendra au démarrage un nom à elle, ex. frigo-3f2a),
#   - efface l'identifiant du système et les journaux, puis éteint le boîtier.
set -e
grep -q "boot=overlay" /proc/cmdline && { echo "Carte protégée : d'abord « bash proteger.sh off »."; exit 1; }
read -r -p "Le Wi-Fi et le jeton de ce boîtier vont être effacés, puis il s'éteindra. Continuer ? (oui/non) " OK
[ "$OK" = "oui" ] || exit 0

REGLAGES=/boot/firmware/quidvinum
URL=$(sudo sed -n 's/^QV_URL=//p' "$REGLAGES/quidvinum-ble.conf" /etc/quidvinum-ble.conf 2>/dev/null | head -n1)
printf 'QV_URL=%s\nQV_JETON=\nQV_PERIODE=30\n' "$URL" | sudo tee "$REGLAGES/quidvinum-ble.conf" >/dev/null
sudo rm -f "$REGLAGES/wifi.json" /etc/quidvinum-ble.conf
sudo hostnamectl set-hostname quidvinum
sudo sed -i -E 's/^(127\.0\.1\.1[[:space:]]+).*/\1quidvinum/' /etc/hosts
sudo truncate -s 0 /etc/machine-id
sudo journalctl --rotate >/dev/null 2>&1 || true
sudo journalctl --vacuum-time=1s >/dev/null 2>&1 || true
rm -f ~/.bash_history
echo "Boîtier prêt à servir de modèle : il oublie ses Wi-Fi puis s'éteint (la connexion SSH va se couper)."
echo "Quand le voyant vert ne clignote plus, retirer la carte et la copier depuis le Mac (README)."
# En dernier et détaché de la session : effacer le Wi-Fi coupe la connexion SSH qui a lancé ce script.
sudo setsid bash -c '
  sleep 3
  nmcli -t -f NAME,TYPE connection show | awk -F: "\$2 ~ /wireless/ {print \$1}" | while read -r NOM; do
    nmcli connection delete "$NOM" >/dev/null 2>&1 || true
  done
  sync
  poweroff
' </dev/null >/dev/null 2>&1 &
