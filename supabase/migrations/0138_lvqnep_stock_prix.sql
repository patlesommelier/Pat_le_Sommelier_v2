-- LVQNEP est le distributeur de Pat : il y gère son stock, ses prix d'achat et ses prix de vente (restaurants, particuliers),
-- avec un inventaire qui fonctionne comme celui des restaurants (chaque inventaire gardé, stock avant et après par vin).
alter table distributeur_vin add column if not exists stock int not null default 0;          -- bouteilles en stock chez le distributeur
alter table distributeur_vin add column if not exists prix_achat numeric(10,2);              -- ce que le distributeur paie au producteur, HTVA
alter table distributeur_vin add column if not exists prix_public numeric(10,2);             -- prix de vente aux particuliers, TVAC
alter table distributeur add column if not exists inventaire_le timestamptz;

create table if not exists distributeur_inventaire (
  id              uuid primary key default gen_random_uuid(),
  distributeur_id text not null references distributeur(id) on delete cascade,
  fait_le         timestamptz not null default now(),
  par             text,
  vins            int not null default 0,   -- vins comptés
  changes         int not null default 0    -- vins dont le stock a changé
);
create index if not exists distributeur_inventaire_idx on distributeur_inventaire (distributeur_id, fait_le desc);

create table if not exists distributeur_inventaire_ligne (
  inventaire_id      uuid not null references distributeur_inventaire(id) on delete cascade,
  distributeur_vin_id text references distributeur_vin(id) on delete set null,
  avant              int not null,
  apres              int not null
);
create index if not exists distributeur_inventaire_ligne_idx on distributeur_inventaire_ligne (inventaire_id);

alter table distributeur_inventaire enable row level security;
alter table distributeur_inventaire_ligne enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on distributeur_inventaire, distributeur_inventaire_ligne from anon, authenticated;
  end if;
end $$;
