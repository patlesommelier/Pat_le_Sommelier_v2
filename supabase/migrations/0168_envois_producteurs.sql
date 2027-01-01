-- Envois des producteurs : le vigneron associe lui-même les balises Bluetooth (MOKO M1) à ses bouteilles, depuis son espace
-- (lvqnep.com/producteurs/envois), puis envoie les bouteilles associées à l'entrepôt d'un distributeur, avec le capteur de
-- température (SM05) du carton. La passerelle (MKGW4) voyage aussi dans le carton : elle sera reconnue d'après les balises
-- qu'elle entend. À l'entrepôt, le boîtier Bluetooth entend les balises : chaque bouteille passe « reçue », l'envoi est reçu
-- quand toutes le sont.

-- Producteur qui a associé la balise à la bouteille (null : associée par LVQNEP, dans l'app ou le super-admin).
alter table beacon_bouteille add column if not exists producteur_id text references producteur(id) on delete set null;
create index if not exists beacon_bouteille_producteur on beacon_bouteille (producteur_id) where producteur_id is not null;

create table if not exists envoi (
  id               text primary key,
  producteur_id    text not null references producteur(id) on delete cascade,
  distributeur_id  text not null references distributeur(id) on delete restrict,   -- entrepôt de destination
  cree_par         uuid references compte(id) on delete set null,
  envoye_le        timestamptz not null default now(),
  recu_le          timestamptz,            -- toutes les bouteilles entendues à l'entrepôt
  capteur          text,                   -- capteur de température (SM05) : adresse lue sur son QR code
  passerelle       text,                   -- passerelle (MKGW4) : reconnue plus tard d'après les balises qu'elle entend
  note             text
);
create index if not exists envoi_producteur on envoi (producteur_id, envoye_le desc);

create table if not exists envoi_bouteille (
  envoi_id     text not null references envoi(id) on delete cascade,
  bouteille_id text not null references beacon_bouteille(id) on delete cascade,
  mac          text not null,
  recue_le     timestamptz,
  primary key (envoi_id, bouteille_id)
);
create index if not exists envoi_bouteille_attendue on envoi_bouteille (mac) where recue_le is null;
create index if not exists envoi_bouteille_bouteille on envoi_bouteille (bouteille_id);
