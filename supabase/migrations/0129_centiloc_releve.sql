-- Internalisation des frigos, étape 1 : Quid Vinum lit lui-même les plaques Centiloc (toutes les minutes) et garde ce
-- qu'il voit, à côté de ce que WineMS lui envoie. Rien ici ne touche aux ventes : c'est un relevé et un journal d'écarts.

-- Une plaque par frigo. Le lien plaque–frigo est déduit des tags communs tant qu'il n'a pas été fixé à la main.
create table if not exists centiloc_plaque (
  sn                    text primary key,
  frigo_id              text references frigo(id) on delete set null,
  lien                  text not null default 'deduit' check (lien in ('deduit', 'manuel')),
  etat                  text,                     -- CONNECTED, DISCONNECTED, ON_ERROR
  derniere_connexion    timestamptz,
  derniere_deconnexion  timestamptz,
  dernier_evenement     timestamptz,
  derniere_erreur       timestamptz,
  lu_le                 timestamptz not null default now()
);

-- Chaque tag connu de Centiloc, son dernier état, et le vin auquel il est relié (repris de WineMS quand il le connaît).
create table if not exists centiloc_tag (
  uid                   text primary key,
  etat                  text not null,            -- NEW, IN, OUT, DELETED, ERROR
  plaque_sn             text,
  dernier_mouvement     timestamptz,
  distributeur_vin_id   text references distributeur_vin(id) on delete set null,
  millesime             int,
  lu_le                 timestamptz not null default now()
);
create index if not exists centiloc_tag_plaque_idx on centiloc_tag (plaque_sn);

-- Historique : une ligne à chaque changement d'état ou de plaque d'un tag.
create table if not exists centiloc_mouvement (
  id                    bigint generated always as identity primary key,
  uid                   text not null,
  etat                  text not null,
  plaque_sn             text,
  quand                 timestamptz,              -- heure du mouvement selon Centiloc
  vu_le                 timestamptz not null default now()
);
create index if not exists centiloc_mouvement_uid_idx on centiloc_mouvement (uid, vu_le desc);

-- Journal des écarts entre Centiloc et ce que Quid Vinum a retenu de WineMS. Un écart reste ouvert (fin vide) tant qu'il dure.
create table if not exists centiloc_ecart (
  id                    bigint generated always as identity primary key,
  tag                   text not null,
  nature                text not null,
  frigo_id              text,
  plaque_sn             text,
  libelle               text,                     -- restaurant, frigo et vin au moment de l'écart
  debut                 timestamptz not null default now(),
  fin                   timestamptz
);
create unique index if not exists centiloc_ecart_ouvert_idx on centiloc_ecart (tag, nature) where fin is null;
create index if not exists centiloc_ecart_debut_idx on centiloc_ecart (debut desc);

-- Dernier relevé (une seule ligne) : quand, combien, et l'erreur s'il a échoué.
create table if not exists centiloc_releve (
  id                    int primary key default 1 check (id = 1),
  tente_le              timestamptz,
  reussi_le             timestamptz,
  erreur                text,
  tags                  int,
  plaques               int
);
