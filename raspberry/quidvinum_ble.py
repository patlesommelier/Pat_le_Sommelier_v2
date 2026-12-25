#!/usr/bin/env python3
"""Frigo Bluetooth Quid Vinum : écoute les beacons (MOKO M1) des bouteilles et envoie toutes les 30 secondes au site ceux qu'il
a entendus, avec le plus fort signal (RSSI) de la période et la tension de la pile (trame Eddystone TLM).

Réglages (fichier /etc/quidvinum-ble.conf, écrit par installer.sh) :
    QV_URL=https://…/api/frigos/ble
    QV_JETON=qvb_…          (donné par le super-admin, page « Frigos Bluetooth »)
    QV_PERIODE=30           (secondes entre deux envois, facultatif)

Le site décide seul si une bouteille est dans le frigo (seuil et délai réglés par frigo). Si le site ne répond pas, le relevé
est gardé et renvoyé au passage suivant : aucune bouteille n'est notée sortie tant que le Pi ne parle pas au site.
"""
import asyncio
import json
import os
import time
import urllib.error
import urllib.request

from bleak import BleakScanner

VERSION = "1.1"
EDDYSTONE = "0000feaa-0000-1000-8000-00805f9b34fb"


def reglages():
    r = {"QV_PERIODE": "30"}
    try:
        with open("/etc/quidvinum-ble.conf", encoding="utf-8") as f:
            for ligne in f:
                if "=" in ligne and not ligne.lstrip().startswith("#"):
                    k, v = ligne.split("=", 1)
                    r[k.strip()] = v.strip()
    except FileNotFoundError:
        pass
    r.update({k: v for k, v in os.environ.items() if k.startswith("QV_")})
    return r


R = reglages()


def valeur(cle):
    """Valeur d'un réglage, même si « QV_URL=… » a été collé en entier dans le fichier."""
    v = (R.get(cle) or "").strip()
    return v[len(cle) + 1:].strip() if v.startswith(cle + "=") else v


URL, JETON, PERIODE = valeur("QV_URL"), valeur("QV_JETON"), max(5, int(R.get("QV_PERIODE", "30")))
periode = {}  # adresse -> {"rssi": plus fort de la période, "mv": tension de la pile}


def recu(appareil, annonce):
    trame = annonce.service_data.get(EDDYSTONE)
    if trame is None:
        return  # pas un beacon Eddystone (téléphone, écouteurs…)
    b = periode.setdefault(appareil.address.upper(), {"rssi": -127, "mv": None})
    b["rssi"] = max(b["rssi"], annonce.rssi)
    if len(trame) >= 4 and trame[0] == 0x20:  # trame TLM : tension de la pile en mV
        b["mv"] = int.from_bytes(trame[2:4], "big") or b["mv"]


def envoyer(beacons):
    corps = json.dumps({"version": VERSION, "beacons": beacons}).encode()
    req = urllib.request.Request(URL, data=corps, method="POST",
                                 headers={"Authorization": f"Bearer {JETON}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as rep:
        return json.loads(rep.read() or b"{}")


async def main():
    if not URL or not JETON:
        raise SystemExit("Réglages manquants : QV_URL et QV_JETON dans /etc/quidvinum-ble.conf (voir installer.sh).")
    # DuplicateData : chaque émission du beacon est signalée (BlueZ ignore sinon les annonces identiques qui se répètent).
    scanner = BleakScanner(recu, scanning_mode="active", bluez={"filters": {"DuplicateData": True}})
    await scanner.start()
    print(f"Quid Vinum BLE {VERSION} : écoute des beacons, envoi toutes les {PERIODE} s à {URL}", flush=True)
    en_attente = {}
    try:
        while True:
            await asyncio.sleep(PERIODE)
            for adresse, b in periode.items():  # relevé de la période, ajouté à ce qui n'a pas pu partir
                d = en_attente.setdefault(adresse, {"rssi": -127, "mv": None})
                d["rssi"], d["mv"] = max(d["rssi"], b["rssi"]), b["mv"] or d["mv"]
            periode.clear()
            beacons = [{"mac": a, "rssi": b["rssi"], "batterie_mv": b["mv"]} for a, b in en_attente.items()]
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
        await scanner.stop()


if __name__ == "__main__":
    asyncio.run(main())
