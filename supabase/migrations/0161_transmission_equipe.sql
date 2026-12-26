-- Transmission à l'équipe : les membres de l'équipe de salle d'un restaurant, sa formation (diapositives) et son examen
-- (questionnaire), créés depuis sa carte des vins et ses accords, et les liens envoyés à chaque membre (suivi et résultats).
create table if not exists equipe_membre (
  id            text primary key,
  restaurant_id text not null references restaurant(id) on delete cascade,
  prenom        text not null,
  nom           text,
  email         text not null,
  role          text,
  cree_le       timestamptz not null default now(),
  unique (restaurant_id, email)
);

-- Formation et examen du restaurant : le dernier créé de chaque sorte (contenu figé jusqu'à sa mise à jour).
create table if not exists equipe_support (
  restaurant_id text not null references restaurant(id) on delete cascade,
  type          text not null check (type in ('formation', 'examen')),
  contenu       jsonb not null,
  cree_le       timestamptz not null default now(),
  primary key (restaurant_id, type)
);

-- Un lien envoyé à un membre : la formation, ou l'examen (ses questions copiées à l'envoi, pour noter ce qu'il a reçu).
create table if not exists equipe_envoi (
  jeton         text primary key,
  restaurant_id text not null references restaurant(id) on delete cascade,
  membre_id     text references equipe_membre(id) on delete set null,
  email         text not null,
  prenom        text,
  type          text not null check (type in ('formation', 'examen')),
  contenu       jsonb,
  envoye_le     timestamptz not null default now(),
  email_parti   boolean not null default false,
  ouvert_le     timestamptz,
  termine_le    timestamptz,
  score         int,
  total         int,
  reponses      jsonb
);
create index if not exists equipe_envoi_restaurant on equipe_envoi (restaurant_id, envoye_le desc);
