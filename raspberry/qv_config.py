#!/usr/bin/env python3
"""Configuration du boîtier Quid Vinum depuis un téléphone (Wi-Fi et jeton), sans clavier ni écran.

Au démarrage, et ensuite toutes les 30 secondes :
  - remet en place les Wi-Fi enregistrés (utile quand la carte est protégée en lecture seule : NetworkManager oublie tout
    au redémarrage, mais nos fichiers sur /boot/firmware restent) ;
  - si le boîtier n'a pas d'Internet depuis 2 minutes, ou s'il n'a pas encore de jeton, il ouvre son propre réseau Wi-Fi
    « QuidVinum-XXXX ». Sur le téléphone, on rejoint ce réseau : une page s'ouvre toute seule (sinon http://10.42.0.1),
    on choisit le Wi-Fi du restaurant, on tape son mot de passe et le jeton du boîtier (super-admin → Frigos Bluetooth).

Fichiers (partition /boot/firmware, lisible et modifiable aussi depuis un ordinateur en y branchant la carte) :
  /boot/firmware/quidvinum/quidvinum-ble.conf   QV_URL, QV_JETON, QV_PERIODE…  (lu par quidvinum_ble.py)
  /boot/firmware/quidvinum/wifi.json             [{"ssid": "...", "mdp": "..."}]  (Wi-Fi connus, le plus récent en tête)
Réglages propres à cette page (dans quidvinum-ble.conf, facultatifs) :
  QV_HOTSPOT_MDP=…   mot de passe du réseau « QuidVinum-XXXX » (8 caractères au moins ; défaut : quidvinum)
"""
import html
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DOSSIER = "/boot/firmware/quidvinum"
CONF = f"{DOSSIER}/quidvinum-ble.conf"
WIFI = f"{DOSSIER}/wifi.json"
INTERFACE = "wlan0"
HOTSPOT = "qv-hotspot"
ATTENTE_SANS_INTERNET = 120  # secondes sans connexion avant d'ouvrir le réseau de configuration
DUREE_PORTAIL = 600          # le réseau de configuration se referme après 10 min pour réessayer les Wi-Fi connus


def journal(texte):
    print(f"{time.strftime('%H:%M:%S')} {texte}", flush=True)


def nmcli(*args, delai=60):
    r = subprocess.run(["nmcli", *args], capture_output=True, text=True, timeout=delai)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


# ---------- fichiers ----------

def lire_conf():
    r = {}
    for chemin in ("/etc/quidvinum-ble.conf", CONF):
        try:
            with open(chemin, encoding="utf-8") as f:
                for ligne in f:
                    if "=" in ligne and not ligne.lstrip().startswith("#"):
                        k, v = ligne.split("=", 1)
                        if v.strip():
                            r[k.strip()] = v.strip()
        except (FileNotFoundError, PermissionError):
            pass
    return r


def ecrire_conf(valeurs):
    os.makedirs(DOSSIER, exist_ok=True)
    conf = lire_conf()
    conf.update({k: v for k, v in valeurs.items() if v})
    conf.setdefault("QV_PERIODE", "30")
    tmp = CONF + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("".join(f"{k}={v}\n" for k, v in conf.items()))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, CONF)


def lire_wifi():
    try:
        with open(WIFI, encoding="utf-8") as f:
            return [w for w in json.load(f) if w.get("ssid")]
    except (FileNotFoundError, ValueError):
        return []


def ecrire_wifi(ssid, mdp):
    connus = [w for w in lire_wifi() if w["ssid"] != ssid]
    os.makedirs(DOSSIER, exist_ok=True)
    tmp = WIFI + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump([{"ssid": ssid, "mdp": mdp}] + connus[:4], f, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, WIFI)


# ---------- Wi-Fi ----------

def nom_connexion(ssid):
    return "qv-" + re.sub(r"[^A-Za-z0-9_-]", "_", ssid)[:40]


def installer_wifi(ssid, mdp):
    """Crée (ou recrée) la connexion NetworkManager de ce Wi-Fi, en connexion automatique."""
    nom = nom_connexion(ssid)
    nmcli("connection", "delete", nom)
    args = ["connection", "add", "type", "wifi", "ifname", INTERFACE, "con-name", nom, "ssid", ssid,
            "connection.autoconnect", "yes", "connection.autoconnect-priority", "10"]
    if mdp:
        args += ["wifi-sec.key-mgmt", "wpa-psk", "wifi-sec.psk", mdp]
    code, sortie = nmcli(*args)
    if code:
        journal(f"Wi-Fi « {ssid} » non enregistré : {sortie.strip()}")
    return nom


def remettre_wifi_connus():
    _, existantes = nmcli("-t", "-f", "NAME", "connection", "show")
    noms = set(existantes.split("\n"))
    for w in lire_wifi():
        if nom_connexion(w["ssid"]) not in noms:
            installer_wifi(w["ssid"], w.get("mdp", ""))


def en_ligne():
    _, etat = nmcli("-t", "-f", "STATE,CONNECTIVITY", "general")
    etat, _, connectivite = etat.strip().rpartition(":")
    if connectivite in ("full", "limited"):
        return True
    # Vérification d'Internet désactivée dans NetworkManager (« unknown ») : connecté à un Wi-Fi suffit.
    return connectivite == "unknown" and etat.startswith("connected")


def reseaux_visibles():
    """Wi-Fi alentour, le plus fort d'abord (à lire avant d'ouvrir le réseau de configuration, qui occupe l'antenne)."""
    _, sortie = nmcli("-t", "-f", "SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes")
    vus = {}
    for ligne in sortie.splitlines():
        champs = [c.replace("\\:", ":") for c in re.split(r"(?<!\\):", ligne)]
        if len(champs) >= 3 and champs[0] and not champs[0].startswith("QuidVinum-"):
            ssid, signal, securite = champs[0], int(champs[1] or 0), champs[2]
            if signal > vus.get(ssid, (-1, ""))[0]:
                vus[ssid] = (signal, securite)
    return sorted(((s, sig, sec) for s, (sig, sec) in vus.items()), key=lambda x: -x[1])


def suffixe():
    """4 derniers caractères du numéro de série du Pi : chaque boîtier a son propre nom de réseau."""
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as f:
            serie = re.search(r"Serial\s*:\s*([0-9a-fA-F]+)", f.read())
            return serie.group(1)[-4:].upper() if serie else "0000"
    except OSError:
        return "0000"


def ouvrir_hotspot(mdp):
    nmcli("connection", "delete", HOTSPOT)
    code, sortie = nmcli("device", "wifi", "hotspot", "ifname", INTERFACE, "con-name", HOTSPOT,
                         "ssid", f"QuidVinum-{suffixe()}", "password", mdp)
    if code:
        journal(f"Réseau de configuration impossible à ouvrir : {sortie.strip()}")
    return code == 0


def fermer_hotspot():
    nmcli("connection", "down", HOTSPOT)
    nmcli("connection", "delete", HOTSPOT)


# ---------- page de configuration ----------

PAGE = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Boîtier Quid Vinum</title>
<style>body{{font-family:-apple-system,system-ui,sans-serif;max-width:28rem;margin:1.5rem auto;padding:0 1rem;color:#222}}
h1{{font-size:1.3rem;color:#680021}}label{{display:block;margin:1rem 0 .3rem;font-weight:600}}
input,select{{width:100%;padding:.7rem;font-size:1rem;box-sizing:border-box;border:1px solid #bbb;border-radius:.4rem}}
button{{margin-top:1.4rem;width:100%;padding:.9rem;font-size:1.05rem;background:#680021;color:#fff;border:0;border-radius:.4rem}}
.aide{{color:#666;font-size:.9rem}}.erreur{{background:#fde8e8;color:#8a1c1c;padding:.7rem;border-radius:.4rem}}</style></head>
<body><h1>Boîtier Quid Vinum {suffixe}</h1>{message}
<form method="post" action="/enregistrer">
<label for="ssid">Wi-Fi du restaurant</label>
<select id="ssid" name="ssid">{options}<option value="">Autre (taper le nom ci-dessous)…</option></select>
<input name="ssid_autre" placeholder="Nom du Wi-Fi s'il n'est pas dans la liste" style="margin-top:.5rem">
<label for="mdp">Mot de passe du Wi-Fi</label>
<input id="mdp" name="mdp" type="password" autocomplete="off">
<label for="jeton">Jeton du boîtier</label>
<input id="jeton" name="jeton" autocomplete="off" placeholder="{jeton_aide}">
<p class="aide">Donné par Quid Vinum (super-admin → Frigos Bluetooth). Laisser vide pour garder le jeton actuel.</p>
<label for="url">Adresse du site</label>
<input id="url" name="url" value="{url}" placeholder="https://…/api/frigos/ble">
<button type="submit">Enregistrer et se connecter</button></form></body></html>"""

MERCI = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Boîtier Quid Vinum</title></head>
<body style="font-family:-apple-system,system-ui,sans-serif;max-width:28rem;margin:2rem auto;padding:0 1rem">
<h1 style="color:#680021;font-size:1.3rem">C'est enregistré</h1>
<p>Le boîtier se connecte au Wi-Fi « {ssid} ». Ce réseau « QuidVinum » va disparaître : votre téléphone retrouvera
son Wi-Fi habituel.</p><p>Si le mot de passe était faux, le réseau « QuidVinum » réapparaîtra dans 2 à 3 minutes :
recommencez.</p></body></html>"""


class Portail:
    def __init__(self):
        self.reseaux = []
        self.message = ""
        self.recu = threading.Event()
        self.choix = None

    def page(self):
        conf = lire_conf()
        options = "".join(
            f'<option value="{html.escape(s, quote=True)}">{html.escape(s)} ({sig} %{", ouvert" if not sec else ""})</option>'
            for s, sig, sec in self.reseaux)
        jeton = conf.get("QV_JETON", "")
        return PAGE.format(
            suffixe=suffixe(), message=f'<p class="erreur">{html.escape(self.message)}</p>' if self.message else "",
            options=options, url=html.escape(conf.get("QV_URL", ""), quote=True),
            jeton_aide=html.escape(f"déjà enregistré (…{jeton[-4:]})" if jeton else "qvb_…", quote=True))


def gestionnaire(portail):
    class Gestionnaire(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def repondre(self, corps, code=200):
            donnees = corps.encode()
            self.send_response(code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(donnees)))
            self.end_headers()
            self.wfile.write(donnees)

        def do_GET(self):
            # Toute adresse renvoie la page : le téléphone l'ouvre tout seul en rejoignant le réseau (portail captif).
            self.repondre(portail.page())

        def do_POST(self):
            longueur = min(int(self.headers.get("Content-Length") or 0), 8192)
            champs = {k: v[0].strip() for k, v in urllib.parse.parse_qs(self.rfile.read(longueur).decode()).items()}
            ssid = champs.get("ssid_autre") or champs.get("ssid", "")
            jeton, url = champs.get("jeton", ""), champs.get("url", "")
            if not ssid:
                portail.message = "Choisissez ou tapez le nom du Wi-Fi."
                return self.repondre(portail.page())
            if jeton and not jeton.startswith("qvb_"):
                portail.message = "Le jeton doit commencer par qvb_."
                return self.repondre(portail.page())
            if not (jeton or lire_conf().get("QV_JETON")):
                portail.message = "Il manque le jeton du boîtier."
                return self.repondre(portail.page())
            if url and not url.startswith("https://"):
                portail.message = "L'adresse du site doit commencer par https://"
                return self.repondre(portail.page())
            ecrire_conf({"QV_JETON": jeton, "QV_URL": url})
            ecrire_wifi(ssid, champs.get("mdp", ""))
            portail.choix = ssid
            self.repondre(MERCI.format(ssid=html.escape(ssid)))
            portail.recu.set()

    return Gestionnaire


def session_portail():
    """Ouvre le réseau de configuration jusqu'à ce que le formulaire soit rempli (ou 10 min), puis tente le Wi-Fi choisi."""
    portail = Portail()
    portail.reseaux = reseaux_visibles()
    conf = lire_conf()
    mdp = conf.get("QV_HOTSPOT_MDP", "quidvinum")
    if len(mdp) < 8:
        mdp = "quidvinum"
    if not ouvrir_hotspot(mdp):
        return
    journal(f"Réseau de configuration « QuidVinum-{suffixe()} » ouvert")
    serveur = ThreadingHTTPServer(("0.0.0.0", 80), gestionnaire(portail))
    threading.Thread(target=serveur.serve_forever, daemon=True).start()
    try:
        portail.recu.wait(DUREE_PORTAIL)
        time.sleep(3)  # laisse la page « C'est enregistré » arriver jusqu'au téléphone
    finally:
        serveur.shutdown()
        serveur.server_close()
        fermer_hotspot()
    if portail.choix:
        journal(f"Formulaire rempli : connexion à « {portail.choix} »")
        w = next(w for w in lire_wifi() if w["ssid"] == portail.choix)
        nom = installer_wifi(w["ssid"], w.get("mdp", ""))
        nmcli("connection", "up", nom, delai=90)
        subprocess.run(["systemctl", "restart", "quidvinum-ble"], check=False)
    else:
        journal("Réseau de configuration refermé sans réponse : nouvel essai des Wi-Fi connus")


def nommer_boitier():
    """Carte copiée depuis l'image (nom « quidvinum ») : chaque boîtier prend un nom à lui, ex. frigo-3f2a.local."""
    nom = f"frigo-{suffixe().lower()}"
    try:
        actuel = open("/etc/hostname", encoding="utf-8").read().strip()
    except OSError:
        return
    if actuel == "quidvinum":
        subprocess.run(["hostnamectl", "set-hostname", nom], check=False)
        subprocess.run(["sed", "-i", f"s/\\bquidvinum\\b/{nom}/g", "/etc/hosts"], check=False)
        journal(f"Nom du boîtier : {nom}")


def main():
    journal("Configuration Quid Vinum : démarrage")
    nommer_boitier()
    remettre_wifi_connus()
    hors_ligne_depuis = time.time()
    while True:
        if en_ligne() and lire_conf().get("QV_JETON"):
            hors_ligne_depuis = time.time()
        elif not lire_conf().get("QV_JETON") or time.time() - hors_ligne_depuis >= ATTENTE_SANS_INTERNET:
            session_portail()
            remettre_wifi_connus()
            hors_ligne_depuis = time.time()
        time.sleep(30)


if __name__ == "__main__":
    main()
