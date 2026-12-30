-- Boîtier Bluetooth installé dans l'entrepôt d'un distributeur (par exemple la cave de LVQNEP) : pas de frigo, donc ni
-- présence ni vente ; les beacons entendus alimentent l'historique des bouteilles, avec le lieu « LVQNEP · <nom du boîtier> ».
alter table boitier_ble add column if not exists distributeur_id text references distributeur(id) on delete set null;
