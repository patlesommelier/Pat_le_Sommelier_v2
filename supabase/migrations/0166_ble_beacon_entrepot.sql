-- Beacon appairé dans l'entrepôt d'un distributeur (la cave de LVQNEP) : la bouteille y est en stock, sans frigo de
-- destination ; elle sera envoyée à un restaurant plus tard. Comptage du stock par beacons : étape suivante.
alter table beacon_ble add column if not exists entrepot_id text references distributeur(id) on delete set null;
create index if not exists beacon_ble_entrepot on beacon_ble (entrepot_id) where distributeur_vin_id is not null;
