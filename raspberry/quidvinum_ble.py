#!/usr/bin/env python3
"""Frigo Bluetooth Quid Vinum : écoute les beacons des bouteilles (MOKO M1, Minew i9) et envoie toutes les 30 secondes au site
ceux qu'il a entendus, avec le plus fort signal (RSSI) de la période et la tension de la pile (trame Eddystone TLM pour les
MOKO, données de service FFF2 pour les Minew).

Réglages (fichier /boot/firmware/quidvinum/quidvinum-ble.conf, écrit par installer.sh ou par la page de configuration
du boîtier, qv_config.py ; il reste modifiable même quand la carte est protégée en lecture seule. Ancien emplacement
/etc/quidvinum-ble.conf encore lu) :
    QV_URL=https://…/api/frigos/ble
    QV_JETON=qvb_…          (donné par le super-admin, page « Frigos Bluetooth »)
    QV_PERIODE=30           (secondes entre deux envois, facultatif)
    QV_ADAPTATEURS=hci0,hci1 (lecteurs Bluetooth à écouter, facultatif : tous ceux branchés par défaut)
    QV_ECOUTE=active        (active par défaut ; passive pour essayer l'écoute passive, voir ci-dessous)

Écoute passive : le Pi écoute sans interroger les beacons. En écoute active, chaque annonce entendue reçoit une question
(scan request) à laquelle le beacon répond par une émission de plus (scan response) qui use sa pile pour rien : toutes les
données utiles (pile, température, accélération) sont dans l'annonce elle-même. Si l'écoute passive est refusée par BlueZ
ou n'entend rien pendant 2 minutes, le Pi repasse tout seul en écoute active. Pas encore par défaut : sur le premier
boîtier (BlueZ 5.82), le moniteur d'annonces s'enregistre mais ne signale aucune annonce.

Grand frigo : plusieurs dongles USB à différents endroits ; le Pi les écoute tous et garde le meilleur signal de chaque beacon.

Le site décide seul si une bouteille est dans le frigo (seuil et délai réglés par frigo). Si le site ne répond pas, le relevé
est gardé et renvoyé au passage suivant : aucune bouteille n'est notée sortie tant que le Pi ne parle pas au site.
"""
import asyncio
import glob
import json
import os
import time
import urllib.error
import urllib.request

from bleak import BleakScanner
from bleak.assigned_numbers import AdvertisementDataType

VERSION = "1.8"
EDDYSTONE = "0000feaa-0000-1000-8000-00805f9b34fb"
# Minew i9 : [pile en mV (2 octets)] [major (2)] [minor (2)] [adresse du beacon (6)]
MINEW = "0000fff2-0000-1000-8000-00805f9b34fb"
# MOKO, trame « 3-axis Acc » (BeaconX Pro, données de service FEAB, type 0x60) :
# [0x60] [puissance à 0 m] [intervalle] [fréquence de mesure] [plage : 0=±2g 1=±4g 2=±8g 3=±16g] [seuil de mouvement]
# [X (2)] [Y (2)] [Z (2)] … [adresse du beacon (6 derniers octets)]. Axes sur 16 bits signés, alignés à gauche (12 bits utiles).
MOKO_ACC = "0000feab-0000-1000-8000-00805f9b34fb"
MG_PAR_POINT = {0: 1, 1: 2, 2: 4, 3: 12}


FICHIERS_REGLAGES = ["/etc/quidvinum-ble.conf", "/boot/firmware/quidvinum/quidvinum-ble.conf"]  # le second l'emporte


def reglages():
    r = {"QV_PERIODE": "30"}
    for chemin in FICHIERS_REGLAGES:
        try:
            with open(chemin, encoding="utf-8") as f:
                for ligne in f:
                    if "=" in ligne and not ligne.lstrip().startswith("#"):
                        k, v = ligne.split("=", 1)
                        if v.strip():
                            r[k.strip()] = v.strip()
        except (FileNotFoundError, PermissionError):
            pass
    r.update({k: v for k, v in os.environ.items() if k.startswith("QV_")})
    return r


R = reglages()


def valeur(cle):
    """Valeur d'un réglage, même si « QV_URL=… » a été collé en entier dans le fichier."""
    v = (R.get(cle) or "").strip()
    return v[len(cle) + 1:].strip() if v.startswith(cle + "=") else v


URL, JETON, PERIODE = valeur("QV_URL"), valeur("QV_JETON"), max(5, int(R.get("QV_PERIODE", "30")))
ECOUTE = R.get("QV_ECOUTE", "active").strip().lower()
# Écoute passive : BlueZ ne signale que les annonces qui portent nos données de service (UUID 16 bits, petit-boutiste).
MOTIFS_PASSIFS = [(0, AdvertisementDataType.SERVICE_DATA_UUID16, bytes.fromhex(u)) for u in ("aafe", "abfe", "f2ff")]
dernier_recu = 0.0  # heure de la dernière annonce reçue (contrôle de l'écoute passive)
periode = {}  # adresse -> {"rssi": plus fort de la période (tous lecteurs confondus), "mv": tension de la pile}


def adaptateurs():
    """Lecteurs Bluetooth à écouter : QV_ADAPTATEURS, sinon tous ceux que le système voit (hci0, hci1…)."""
    choisis = [a.strip() for a in valeur("QV_ADAPTATEURS").split(",") if a.strip()]
    return choisis or sorted(os.path.basename(p) for p in glob.glob("/sys/class/bluetooth/hci*")) or [None]


def mv_minew(appareil, trame):
    """Tension de la pile d'un Minew i9, ou None si la trame n'est pas la sienne (l'adresse y est répétée)."""
    if len(trame) < 12 or trame[6:12].hex().upper() != appareil.address.replace(":", "").upper():
        return None
    mv = int.from_bytes(trame[0:2], "big")
    return mv if 1500 <= mv <= 3700 else 0


def acc_moko(appareil, trame):
    """Accélération (X, Y, Z en millièmes de g) d'une trame MOKO « 3-axis Acc », ou None (autre trame, autre beacon)."""
    if len(trame) < 18 or trame[0] != 0x60 or trame[-6:].hex().upper() != appareil.address.replace(":", "").upper():
        return None
    mg = MG_PAR_POINT.get(trame[4], 1)
    return {axe: (int.from_bytes(trame[6 + 2 * i:8 + 2 * i], "big", signed=True) >> 4) * mg for i, axe in enumerate("xyz")}


def recu(appareil, annonce):
    global dernier_recu
    dernier_recu = time.monotonic()
    acc = acc_moko(appareil, annonce.service_data[MOKO_ACC]) if MOKO_ACC in annonce.service_data else None
    if acc:  # position de la bouteille : la dernière mesure de la période prise au repos (proche de 1 g)
        b = periode.setdefault(appareil.address.upper(), {"rssi": -127, "mv": None})
        norme = (acc["x"] ** 2 + acc["y"] ** 2 + acc["z"] ** 2) ** 0.5
        au_repos = 700 <= norme <= 1300
        b["secousse"] = max(b.get("secousse", 0), round(abs(norme - 1000)))  # écart à 1 g : bouteille manipulée
        if au_repos or not b.get("acc_repos"):
            b["acc"], b["acc_repos"] = acc, au_repos
    mv = temp = None
    trame = annonce.service_data.get(EDDYSTONE)
    if trame is not None:
        if len(trame) >= 4 and trame[0] == 0x20:  # trame TLM : tension de la pile en mV
            mv = int.from_bytes(trame[2:4], "big")
        if len(trame) >= 6 and trame[0] == 0x20 and trame[4:6] != b"\x80\x00":  # température de la puce (°C, 8.8 signé)
            temp = round(int.from_bytes(trame[4:6], "big", signed=True) / 256, 2)
    else:
        trame = annonce.service_data.get(MINEW)
        mv = mv_minew(appareil, trame) if trame is not None else None
        if mv is None and not acc:
            return  # ni MOKO ni Minew (téléphone, écouteurs…)
    b = periode.setdefault(appareil.address.upper(), {"rssi": -127, "mv": None})
    b["rssi"] = max(b["rssi"], annonce.rssi)
    b["mv"] = mv or b["mv"]
    if temp is not None:
        b["temp"] = temp


def envoyer(beacons):
    corps = json.dumps({"version": VERSION, "beacons": beacons}).encode()
    req = urllib.request.Request(URL, data=corps, method="POST",
                                 headers={"Authorization": f"Bearer {JETON}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as rep:
        return json.loads(rep.read() or b"{}")


async def demarrer(mode):
    """Lance un scanner par lecteur Bluetooth (tous remplissent le même relevé, qui garde le meilleur signal de chaque
    beacon). Écoute passive si possible, sinon active. Rend (scanners, mode réellement utilisé)."""
    scanners, noms = [], []
    for hci in adaptateurs():
        adaptateur = {"adapter": hci} if hci else {}
        scanner = None
        if mode == "passive":
            try:
                scanner = BleakScanner(recu, scanning_mode="passive", bluez={"or_patterns": MOTIFS_PASSIFS, **adaptateur})
                await scanner.start()
            except Exception as e:  # BlueZ trop ancien ou sans le moniteur d'annonces : écoute active
                print(f"Écoute passive refusée sur {hci or 'le lecteur'} ({e}) : écoute active.", flush=True)
                scanner, mode = None, "active"
        if scanner is None:
            # DuplicateData : chaque émission du beacon est signalée (BlueZ ignore sinon les annonces identiques).
            try:
                scanner = BleakScanner(recu, scanning_mode="active", bluez={"filters": {"DuplicateData": True}, **adaptateur})
                await scanner.start()
            except Exception as e:  # dongle débranché ou éteint : on écoute les autres
                print(f"Lecteur {hci} inutilisable : {e}", flush=True)
                continue
        scanners.append(scanner)
        noms.append(hci or "par défaut")
    if not scanners:
        raise SystemExit("Aucun lecteur Bluetooth utilisable.")
    print(f"Quid Vinum BLE {VERSION} : écoute {mode} de {', '.join(noms)}, envoi toutes les {PERIODE} s à {URL}", flush=True)
    return scanners, mode


async def main():
    if not URL or not JETON:
        # Pas encore configuré : la page de configuration du boîtier (qv_config.py) relancera le service une fois remplie.
        print("Réglages manquants (QV_URL, QV_JETON) : en attente de la page de configuration du boîtier.", flush=True)
        await asyncio.sleep(300)
        raise SystemExit(1)
    scanners, mode = await demarrer(ECOUTE)
    debut = time.monotonic()
    en_attente = {}
    try:
        while True:
            await asyncio.sleep(PERIODE)
            if mode == "passive" and time.monotonic() - max(dernier_recu, debut) > 120:
                # Écoute passive muette depuis 2 minutes (moniteur d'annonces inactif dans BlueZ) : écoute active.
                print("Écoute passive : rien entendu depuis 2 minutes, passage en écoute active.", flush=True)
                for scanner in scanners:
                    await scanner.stop()
                scanners, mode = await demarrer("active")
            for adresse, b in periode.items():  # relevé de la période, ajouté à ce qui n'a pas pu partir
                d = en_attente.setdefault(adresse, {"rssi": -127, "mv": None})
                d["rssi"], d["mv"] = max(d["rssi"], b["rssi"]), b["mv"] or d["mv"]
                d["acc"] = b.get("acc") or d.get("acc")
                d["temp"] = b["temp"] if b.get("temp") is not None else d.get("temp")
                if "secousse" in b:
                    d["secousse"] = max(d.get("secousse", 0), b["secousse"])
            periode.clear()
            beacons = [{"mac": a, "rssi": b["rssi"], "batterie_mv": b["mv"],
                        **({"temp_c": b["temp"]} if b.get("temp") is not None else {}), **({"acc": b["acc"], "secousse_mg": b.get("secousse", 0)} if b.get("acc") else {})}
                       for a, b in en_attente.items()]
            try:
                rep = await asyncio.to_thread(envoyer, beacons)
                en_attente.clear()
                print(f"{time.strftime('%H:%M:%S')} {len(beacons)} beacon(s) envoyé(s) · frigo « {rep.get('frigo')} », seuil {rep.get('seuil')} dBm", flush=True)
            except urllib.error.HTTPError as e:
                print(f"{time.strftime('%H:%M:%S')} refusé par le site ({e.code}) : {e.read()[:200]!r}", flush=True)
                if e.code in (400, 401):
                    en_attente.clear()  # jeton inconnu ou relevé illisible : inutile de le renvoyer
            except Exception as e:  # réseau coupé : le relevé est renvoyé au passage suivant
                print(f"{time.strftime('%H:%M:%S')} site injoignable : {e}", flush=True)
    finally:
        for scanner in scanners:
            await scanner.stop()


if __name__ == "__main__":
    asyncio.run(main())
