-- WineMS peut porter deux fois le même vin (deux fiches, deux numéros). Une ligne du catalogue LVQNEP ne gardait qu'un numéro :
-- fondre le doublon de l'une faisait revenir celui de l'autre à la synchronisation suivante. Les autres numéros WineMS du même
-- vin sont maintenant gardés sur la ligne.
alter table distributeur_vin add column if not exists winems_vins_lies text[] not null default '{}';
