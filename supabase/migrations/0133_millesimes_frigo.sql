-- Vins du frigo : un vin se choisit sans millésime, puis on précise le millésime des bouteilles scannées.
-- Les millésimes connus d'un vin (ceux que WineMS lui donne) sont gardés sur sa ligne du catalogue LVQNEP.
alter table distributeur_vin add column if not exists millesimes_frigo int[] not null default '{}';
