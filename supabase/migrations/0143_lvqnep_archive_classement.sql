-- LVQNEP : un vin qui n'est plus actif peut être archivé (il quitte la liste, sans être effacé), et les vins se classent comme
-- la cave d'un restaurant : des catégories (au départ, les couleurs), des sous-catégories, et un ordre choisi.
alter table distributeur_vin add column if not exists archive_le timestamptz;
alter table distributeur_vin add column if not exists cave_categorie text;
alter table distributeur_vin add column if not exists cave_rubrique text;
alter table distributeur_vin add column if not exists cave_ordre int;
