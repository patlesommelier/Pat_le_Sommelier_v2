-- Bouteille rendue à LVQNEP : sortie d'un frigo par LVQNEP (app iPhone), remise dans le stock de LVQNEP, sans vente ni facture
-- pour le restaurant. Gardée ici (historique), et pour que la lecture de WineMS ne la remette pas dans le frigo tant que la
-- plaque la voit encore (quelques minutes).
create table if not exists frigo_retour (
  bouteille_id        text not null,
  restaurant_id       text references restaurant(id) on delete cascade,
  frigo_nom           text,
  distributeur_vin_id text references distributeur_vin(id) on delete set null,
  libelle             text not null,
  millesime           text,
  consignee           boolean not null default false,   -- déjà sur un bon de consignation
  retour_le           timestamptz not null default now(),
  par                 text
);
create index if not exists frigo_retour_bouteille on frigo_retour (bouteille_id, retour_le desc);
create index if not exists frigo_retour_restaurant on frigo_retour (restaurant_id, retour_le desc);
