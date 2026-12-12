-- Boutique LVQNEP pour les particuliers : un compte (e-mail et mot de passe) demande l'accès, Pat le valide, puis la personne
-- voit le catalogue (vins de LVQNEP proposés aux particuliers, avec un prix public) et envoie des demandes de commande.
create table if not exists client_boutique (
  compte_id  uuid primary key references compte(id) on delete cascade,
  nom        text not null,
  telephone  text,
  adresse    text,
  statut     text not null default 'attente' check (statut in ('attente', 'valide', 'refuse')),
  cree_le    timestamptz not null default now(),
  decide_le  timestamptz
);

create table if not exists commande_boutique (
  id         uuid primary key default gen_random_uuid(),
  numero     serial,
  compte_id  uuid not null references compte(id) on delete cascade,
  statut     text not null default 'nouvelle' check (statut in ('nouvelle', 'confirmee', 'livree', 'annulee')),
  message    text,                       -- mot du client (livraison, retrait, question)
  total      numeric(10,2) not null,     -- TVAC, aux prix du jour de la demande
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index if not exists commande_boutique_idx on commande_boutique (cree_le desc);

create table if not exists commande_boutique_ligne (
  commande_id         uuid not null references commande_boutique(id) on delete cascade,
  distributeur_vin_id text references distributeur_vin(id) on delete set null,
  libelle             text not null,     -- nom, millésime et producteur au moment de la demande
  quantite            int not null check (quantite > 0),
  prix                numeric(10,2) not null   -- prix public TVAC de la bouteille
);
create index if not exists commande_boutique_ligne_idx on commande_boutique_ligne (commande_id);

alter table client_boutique enable row level security;
alter table commande_boutique enable row level security;
alter table commande_boutique_ligne enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on client_boutique, commande_boutique, commande_boutique_ligne from anon, authenticated;
  end if;
end $$;
