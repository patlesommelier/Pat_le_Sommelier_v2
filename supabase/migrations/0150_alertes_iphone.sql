-- Alertes de l'app iPhone (notifications) : les iPhone inscrits, ce qu'ils veulent recevoir, et ce qui a déjà été envoyé.
create table if not exists app_appareil (
  token          text primary key,                 -- jeton APNs de l'iPhone (hexadécimal)
  acces_id       bigint references acces_app(id) on delete cascade,
  environnement  text not null default 'production' check (environnement in ('production', 'sandbox')),
  retraits       boolean not null default true,    -- chaque bouteille retirée d'un frigo en service
  ventes         boolean not null default true,    -- chaque bouteille vendue (sortie depuis 30 minutes)
  anomalies      boolean not null default true,    -- frigo déconnecté, température, sortie d'un frigo hors service
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now()
);

-- Une alerte n'est envoyée qu'une fois : sa clé (ex. vente:<tag>:<heure>) est notée ici.
create table if not exists alerte_envoyee (
  cle        text primary key,
  envoye_le  timestamptz not null default now()
);
create index if not exists alerte_envoyee_le_idx on alerte_envoyee (envoye_le);
