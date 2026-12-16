-- Portail des producteurs de LVQNEP (lvqnep.com/producteurs) : Pat invite un producteur, qui voit où sont ses bouteilles
-- (stock LVQNEP, frigos des restaurants), ce qui s'en consomme et les températures des frigos.

-- Accès : un compte peut suivre un ou plusieurs producteurs de la base de Pat.
create table if not exists acces_producteur (
  compte_id      uuid not null references compte(id) on delete cascade,
  producteur_id  text not null references producteur(id) on delete cascade,
  cree_le        timestamptz not null default now(),
  cree_par       text,
  primary key (compte_id, producteur_id)
);
create index if not exists acces_producteur_producteur on acces_producteur (producteur_id);

-- Historique des températures des frigos : un relevé par nouvelle mesure (la table frigo ne garde que la dernière).
create table if not exists frigo_temperature (
  frigo_id     text not null references frigo(id) on delete cascade,
  mesure_le    timestamptz not null,
  temperature  numeric(5,2) not null,
  primary key (frigo_id, mesure_le)
);

create or replace function frigo_temperature_garder() returns trigger language plpgsql as $$
begin
  if new.temperature is not null and new.temperature_le is not null
     and (tg_op = 'INSERT' or new.temperature_le is distinct from old.temperature_le or new.temperature is distinct from old.temperature) then
    insert into frigo_temperature (frigo_id, mesure_le, temperature) values (new.id, new.temperature_le, new.temperature)
      on conflict (frigo_id, mesure_le) do update set temperature = excluded.temperature;
  end if;
  return new;
end $$;

drop trigger if exists frigo_temperature_garder on frigo;
create trigger frigo_temperature_garder after insert or update of temperature, temperature_le on frigo
  for each row execute function frigo_temperature_garder();

-- Point de départ : la dernière mesure connue de chaque frigo.
insert into frigo_temperature (frigo_id, mesure_le, temperature)
  select id, temperature_le, temperature from frigo where temperature is not null and temperature_le is not null
  on conflict do nothing;
