#!/usr/bin/env python3
"""Étalonnage des frigos Bluetooth : affiche en direct les beacons (MOKO, Minew i9) entendus par le Pi, avec leur signal et leur pile.

    python3 etalonner.py                  # tous les beacons MOKO et Minew
    python3 etalonner.py 78:50:05:05:AC:6D # un seul beacon

Signal (RSSI, en dBm) : -40 = tout près, -70 = quelques mètres, -90 = presque plus entendu. « Moyenne » lisse les variations.
Ctrl + C pour arrêter.
"""
import asyncio
import sys
import time

from bleak import BleakScanner

EDDYSTONE = "0000feaa-0000-1000-8000-00805f9b34fb"
MINEW = "0000fff2-0000-1000-8000-00805f9b34fb"  # Minew i9 : [pile mV (2)] [major (2)] [minor (2)] [adresse (6)]
filtre = {a.upper() for a in sys.argv[1:]}
beacons = {}  # adresse -> {rssi, moyenne, mv, temp, vu}


def recu(appareil, annonce):
    adresse = appareil.address.upper()
    trame = annonce.service_data.get(EDDYSTONE)
    minew = annonce.service_data.get(MINEW)
    if minew is not None and (len(minew) < 12 or minew[6:12].hex().upper() != adresse.replace(":", "")):
        minew = None  # données FFF2 d'un autre appareil
    if filtre and adresse not in filtre:
        return
    if not filtre and trame is None and minew is None:
        return  # ni MOKO ni Minew (téléphone, écouteurs…)
    b = beacons.setdefault(adresse, {"rssi": None, "moyenne": None, "mv": None, "temp": None, "vu": 0.0})
    b["rssi"] = annonce.rssi
    b["moyenne"] = annonce.rssi if b["moyenne"] is None else round(0.7 * b["moyenne"] + 0.3 * annonce.rssi, 1)
    b["vu"] = time.time()
    if trame and len(trame) >= 6 and trame[0] == 0x20:  # trame TLM : pile (mV) et température
        b["mv"] = int.from_bytes(trame[2:4], "big") or None
        b["temp"] = round(int.from_bytes(trame[4:5], "big", signed=True) + trame[5] / 256, 1)
    if minew:
        b["mv"] = int.from_bytes(minew[0:2], "big") or None


async def main():
    # DuplicateData : chaque émission du beacon est signalée (BlueZ ignore sinon les annonces identiques qui se répètent).
    scanner = BleakScanner(recu, scanning_mode="active", bluez={"filters": {"DuplicateData": True}})
    await scanner.start()
    try:
        while True:
            await asyncio.sleep(2)
            print("\033[2J\033[H", end="")
            print(f"Beacons entendus ({time.strftime('%H:%M:%S')})  —  Ctrl + C pour arrêter\n")
            print(f"{'Adresse':<19}{'Signal':>8}{'Moyenne':>9}{'Pile':>9}{'Temp.':>8}{'Vu il y a':>11}")
            for adresse, b in sorted(beacons.items(), key=lambda x: -(x[1]["moyenne"] or -999)):
                age = time.time() - b["vu"]
                pile = f"{b['mv']} mV" if b["mv"] else "—"
                temp = f"{b['temp']} °C" if b["temp"] is not None else "—"
                print(f"{adresse:<19}{b['rssi']:>8}{b['moyenne']:>9}{pile:>9}{temp:>8}{age:>9.0f} s")
            if not beacons:
                print("Aucun beacon pour l'instant…")
    finally:
        await scanner.stop()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nArrêté.")
