-- Frigos Bluetooth : position de la bouteille dans le frigo (horizontale, verticale ou inclinée), son dernier mouvement,
-- sa température, l'alerte « manipulée sans sortir » et l'historique de la bouteille. Position et mouvements d'après
-- l'accéléromètre du beacon (MOKO, trame « 3-axis Acc »), mesurés seulement quand il est entendu dans le frigo.
alter table beacon_ble add column if not exists acc_x int;                      -- accélération, millièmes de g
alter table beacon_ble add column if not exists acc_y int;
alter table beacon_ble add column if not exists acc_z int;
alter table beacon_ble add column if not exists acc_le timestamptz;             -- dernière mesure prise dans le frigo
alter table beacon_ble add column if not exists orientation text;               -- 'horizontale' | 'verticale' | 'inclinee'
alter table beacon_ble add column if not exists orientation_angle int;          -- angle de la bouteille avec la verticale, en degrés
alter table beacon_ble add column if not exists orientation_depuis timestamptz; -- depuis quand dans cette position
alter table beacon_ble add column if not exists bouge_le timestamptz;           -- dernier mouvement dans le frigo
alter table beacon_ble add column if not exists bouge_detail text;              -- ex. « position changée de 85° », « manipulée (0,45 g) »

-- Température de la puce du beacon (trame TLM ; ±5 °C d'un beacon à l'autre, utile surtout pour ses variations) et alerte
-- « manipulée sans sortir » : mouvement ou hausse rapide de température dans le frigo, la bouteille restant dedans (balise
-- peut-être détachée et recollée sur une autre bouteille). À vérifier sur place, puis « vérifiée » dans le super-admin.
alter table beacon_ble add column if not exists temp_c numeric(5,2);
alter table beacon_ble add column if not exists temp_base numeric(5,2);          -- température de référence (lente) dans le frigo
alter table beacon_ble add column if not exists alerte_le timestamptz;
alter table beacon_ble add column if not exists alerte_detail text;
alter table beacon_ble add column if not exists alertes_nb int not null default 0;
alter table beacon_ble add column if not exists verifie_le timestamptz;
-- Arrivée dans le frigo, puis « posée » : plus aucun mouvement pendant 5 minutes (la bouteille est installée). Les
-- mouvements avant (le rangement) ne déclenchent pas d'alerte.
alter table beacon_ble add column if not exists arrivee_le timestamptz;
alter table beacon_ble add column if not exists posee_le timestamptz;
-- Beacon de référence : fixé dans le frigo (pas sur une bouteille), il donne la température du frigo.
alter table beacon_ble add column if not exists reference_frigo_id text references frigo(id) on delete set null;
alter table beacon_ble add column if not exists historique_le timestamptz;       -- dernier point d'historique enregistré

-- Historique d'une bouteille, du vigneron au frigo : un point toutes les 15 minutes par beacon entendu (par n'importe quel
-- boîtier : chez le vigneron, en transport, dans un frigo), plus chaque événement (arrivée, mouvement, alerte, sortie).
create table if not exists beacon_historique (
  id            bigserial primary key,
  mac           text not null,
  bouteille_id  text,                        -- la bouteille portée par le beacon à ce moment
  le            timestamptz not null,
  boitier_id    text references boitier_ble(id) on delete set null,
  frigo_id      text references frigo(id) on delete set null,
  lieu          text,                        -- « Restaurant · Frigo » ou nom du boîtier, au moment du relevé
  rssi          int,
  temp_c        numeric(5,2),
  angle         int,                         -- angle de la bouteille avec la verticale
  evenement     text                         -- 'arrivee' | 'posee' | 'mouvement' | 'alerte' | 'sortie' (null : point régulier)
);
create index if not exists beacon_historique_mac on beacon_historique (mac, le);
create index if not exists beacon_historique_bouteille on beacon_historique (bouteille_id, le);
create index if not exists beacon_historique_frigo on beacon_historique (frigo_id, le);
