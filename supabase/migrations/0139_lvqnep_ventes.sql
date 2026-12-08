-- LVQNEP : chaque vin est proposé, ou non, à la vente aux restaurants et à la vente aux particuliers.
-- « Proposé aux restaurants » est le drapeau « actif » qui existe déjà (le vin est dans la liste de prix du distributeur).
-- Un vin que Pat retire de la vente aux restaurants reste dans son stock : hors_vente_restaurant le garde dans sa gestion.
alter table distributeur_vin add column if not exists hors_vente_restaurant boolean not null default false;
alter table distributeur_vin add column if not exists vente_particuliers boolean not null default false;
