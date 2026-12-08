-- Appairage tag–vin dans Quid Vinum (internalisation des frigos, étape 2).
-- 1. Catalogue LVQNEP : une case « peut aller dans le frigo » par vin. Au départ : les vins déjà reliés à un vin du frigo.
alter table distributeur_vin add column if not exists frigo boolean not null default false;
update distributeur_vin set frigo = true
 where not frigo and (winems_vin_id is not null or id in (select distributeur_vin_id from frigo_bouteille where distributeur_vin_id is not null));

-- 2. Un tag associé à la main dans Quid Vinum : quand et par qui. Ce choix passe avant celui repris de WineMS.
alter table centiloc_tag add column if not exists appaire_le timestamptz;
alter table centiloc_tag add column if not exists appaire_par text;
create index if not exists centiloc_tag_vin_idx on centiloc_tag (distributeur_vin_id);
