-- Frigos connectés : bons de livraison (bouteilles entrées), bouteilles vendues (sorties plus de 15 minutes),
-- bons d'achat et facture mensuelle des bouteilles vendues.

-- Une bouteille absente du frigo n'est plus effacée tout de suite : on note depuis quand elle manque ; revenue dans les
-- 15 minutes, elle n'a pas été vendue. Vue_le : première fois que Quid Vinum la voit ; livraison_id : son bon de livraison.
alter table frigo_bouteille add column if not exists vue_le timestamptz not null default now();
alter table frigo_bouteille add column if not exists absente_depuis timestamptz;
alter table frigo_bouteille add column if not exists livraison_id text;
-- Les bouteilles déjà dans les frigos à la mise en route sont considérées comme livrées (pas de bon pour elles).
update frigo_bouteille set livraison_id = 'initial' where livraison_id is null;

-- Bons des frigos : « livraison » (bouteilles entrées) et « achat » (bouteilles vendues), numérotés par restaurant.
create table if not exists frigo_bon (
  id            text primary key,
  restaurant_id text not null references restaurant(id) on delete cascade,
  type          text not null check (type in ('livraison', 'achat')),
  numero        int not null,
  cree_le       timestamptz not null default now(),
  unique (restaurant_id, type, numero)
);
create index if not exists frigo_bon_restaurant_idx on frigo_bon (restaurant_id, type, cree_le desc);

-- Factures mensuelles des bouteilles vendues (Quid Vinum, HTVA + TVA).
create table if not exists frigo_facture (
  id            text primary key,
  restaurant_id text not null references restaurant(id) on delete cascade,
  mois          date not null,                     -- premier jour du mois facturé
  numero        text not null unique,
  montant_ht    numeric(10,2) not null,
  taux_tva      numeric(5,2) not null default 21,
  cree_le       timestamptz not null default now(),
  unique (restaurant_id, mois)
);

-- Lignes des bons de livraison : une par bouteille livrée (le vin et son prix d'achat au moment de la livraison).
create table if not exists frigo_livraison_ligne (
  bon_id        text not null references frigo_bon(id) on delete cascade,
  bouteille_id  text not null,
  frigo_nom     text,
  distributeur_vin_id text,
  libelle       text not null,
  millesime     text,
  prix          numeric(10,2),
  primary key (bon_id, bouteille_id)
);

-- Bouteilles vendues (sorties du frigo plus de 15 minutes) : leur prix d'achat, leur bon d'achat et leur facture.
create table if not exists frigo_vente (
  bouteille_id  text primary key,
  restaurant_id text not null references restaurant(id) on delete cascade,
  frigo_nom     text,
  distributeur_vin_id text,
  libelle       text not null,
  millesime     text,
  prix          numeric(10,2),
  sortie_le     timestamptz not null,
  bon_id        text references frigo_bon(id) on delete set null,
  facture_id    text references frigo_facture(id) on delete set null
);
create index if not exists frigo_vente_restaurant_idx on frigo_vente (restaurant_id, sortie_le);
