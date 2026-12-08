-- App iPhone de scan des tags : elle se relie à Quid Vinum avec un code d'accès créé dans le super-admin, collé une fois
-- dans l'app. Seule l'empreinte du code est gardée ; un accès se retire d'un clic.
create table if not exists acces_app (
  id          bigint generated always as identity primary key,
  nom         text not null,
  empreinte   text not null unique,
  cree_le     timestamptz not null default now(),
  cree_par    text,
  utilise_le  timestamptz,
  retire_le   timestamptz
);
