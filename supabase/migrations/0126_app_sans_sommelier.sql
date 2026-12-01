-- App des clients : le restaurant peut proposer seulement la carte des vins (sans le sommelier : ni choix des plats, ni
-- accords), et retirer la barre « Demandez à Pat… » (questions libres).
alter table restaurant drop constraint if exists restaurant_page_accueil_check;
alter table restaurant add constraint restaurant_page_accueil_check check (page_accueil in ('menu', 'carte', 'carte_seule'));
alter table restaurant add column if not exists demander_pat boolean not null default true;
