-- Frigos Bluetooth : délai de sortie par défaut de 300 secondes (beacons réglés sur une émission toutes les 10 secondes,
-- pour faire durer leur pile environ 5 à 6 ans). Les frigos existants gardent leur réglage.
alter table frigo alter column ble_delai_sortie_s set default 300;
