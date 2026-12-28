#!/bin/bash
# Protège la carte mémoire du boîtier : le système passe en lecture seule (tout ce qui est écrit va en mémoire vive et
# disparaît au redémarrage). La carte ne s'use plus et ne s'abîme pas si on débranche le boîtier brutalement.
# Les réglages (Wi-Fi, jeton) restent enregistrés sur /boot/firmware/quidvinum, laissée modifiable exprès.
#
#   bash proteger.sh on     protège (puis redémarre)
#   bash proteger.sh off    enlève la protection, par exemple avant une mise à jour (puis redémarre)
#   bash proteger.sh        dit si la carte est protégée
set -e
etat() { grep -q "boot=overlay" /proc/cmdline && echo "protégée (lecture seule)" || echo "non protégée"; }

case "$1" in
  on)
    command -v raspi-config >/dev/null || { echo "raspi-config introuvable : Raspberry Pi OS requis."; exit 1; }
    sudo apt-get install -y overlayroot >/dev/null 2>&1 || true
    sudo raspi-config nonint do_overlayfs 0
    # La partition de démarrage doit rester modifiable : la page de configuration y enregistre Wi-Fi et jeton.
    sudo sed -i -E '/[[:space:]]\/boot\/firmware[[:space:]]/ s/(defaults),ro\b/\1/; /[[:space:]]\/boot\/firmware[[:space:]]/ s/,ro([,[:space:]])/\1/' /etc/fstab
    echo "Protection activée : redémarrage."
    sudo reboot
    ;;
  off)
    command -v raspi-config >/dev/null || { echo "raspi-config introuvable : Raspberry Pi OS requis."; exit 1; }
    sudo raspi-config nonint do_overlayfs 1
    echo "Protection enlevée : redémarrage. Penser à la remettre après la mise à jour (bash proteger.sh on)."
    sudo reboot
    ;;
  *)
    echo "Carte $(etat). Partition des réglages : $(findmnt -no OPTIONS /boot/firmware | cut -d, -f1)"
    ;;
esac
