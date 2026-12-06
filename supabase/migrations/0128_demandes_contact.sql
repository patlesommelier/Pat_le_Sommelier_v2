-- Page d'accueil de quidvinum.com : demandes de contact des restaurateurs et des partenaires (formulaire sans inscription).
-- Chaque demande est gardée ici, même si l'e-mail d'avertissement ne part pas.
create table if not exists demande_contact (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  contact text not null,
  restaurant text not null,
  email text not null,
  telephone text not null,
  email_envoye boolean not null default false
);
create index if not exists demande_contact_cree_le on demande_contact (cree_le desc);
