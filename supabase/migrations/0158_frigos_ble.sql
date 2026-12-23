-- Frigos Bluetooth (BLE) : un Raspberry Pi dans le frigo écoute les beacons collés sur les bouteilles (MOKO M1) et envoie
-- au site, toutes les 30 secondes, ceux qu'il entend avec la force du signal (RSSI). Le site en déduit les bouteilles
-- présentes ou sorties (frigo suivi par Quid Vinum) ; le reste suit comme pour les autres frigos (ventes, bons, factures).

-- Le boîtier (Raspberry Pi) : relié à un frigo, il s'identifie par un jeton secret (seule son empreinte est gardée).
create table if not exists boitier_ble (
  id            text primary key,
  frigo_id      text references frigo(id) on delete set null,
  nom           text not null,
  jeton         text not null unique,      -- empreinte SHA-256 du jeton
  cree_le       timestamptz not null default now(),
  vu_le         timestamptz,               -- dernier relevé reçu
  version       text,                      -- version du programme du Pi
  beacons_vus   int                        -- beacons entendus au dernier relevé
);

-- Le beacon d'une bouteille : identifié par son adresse MAC (12 chiffres hexadécimaux, celle de son QR code).
-- Appairé : relié à un vin du catalogue LVQNEP (et un millésime) et à un frigo ; « bouteille_id » est la bouteille de cet
-- appairage (frigo_bouteille.id), libérée quand la bouteille est vendue.
create table if not exists beacon_ble (
  mac                 text primary key,
  qr                  text,
  distributeur_vin_id text references distributeur_vin(id) on delete set null,
  millesime           int,
  frigo_id            text references frigo(id) on delete set null,
  bouteille_id        text,
  appaire_le          timestamptz,
  vu_le               timestamptz,         -- dernière fois entendu (n'importe quel signal)
  fort_le             timestamptz,         -- dernière fois entendu au-dessus du seuil du frigo (« dans le frigo »)
  vu_par              text references boitier_ble(id) on delete set null,
  rssi                int,                 -- dernier signal, en dBm
  rssi_lisse          int,                 -- signal lissé (moyenne glissante)
  batterie_mv         int                  -- tension de la pile (Eddystone TLM), en millivolts
);
create index if not exists beacon_ble_frigo on beacon_ble (frigo_id) where distributeur_vin_id is not null;

-- Réglages de détection, frigo par frigo : seuil de signal (dBm) et délai avant de déclarer une bouteille sortie. Étalonnage
-- (lecteur USB dans le frigo, MOKO M1 à 0 dBm) : -54 à -57 dans le frigo porte fermée, -85 à -88 juste devant : seuil -75.
alter table frigo add column if not exists ble_seuil_rssi int not null default -75;
alter table frigo add column if not exists ble_delai_sortie_s int not null default 120;
