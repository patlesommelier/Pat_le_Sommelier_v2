-- Historique de la pile des beacons : tension relevée avec chaque point d'historique (toutes les 15 minutes environ),
-- pour suivre l'usure dans le temps (page « Détail » d'une bouteille, super-admin).
alter table beacon_historique add column if not exists batterie_mv int;
create index if not exists beacon_historique_pile on beacon_historique (mac, le) where batterie_mv is not null;
