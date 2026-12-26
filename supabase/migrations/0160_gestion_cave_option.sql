-- Gestion de cave (Ma cave, inventaire, commandes, distributeurs) : une option du restaurant, activée par le super-admin.
-- Un nouveau restaurant (inscrit en ligne ou créé) ne l'a pas ; les restaurants existants la gardent.
alter table restaurant add column if not exists gestion_cave boolean;
update restaurant set gestion_cave = true where gestion_cave is null;
alter table restaurant alter column gestion_cave set default false;
alter table restaurant alter column gestion_cave set not null;
