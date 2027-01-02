-- Formulaire de contact du site de LVQNEP (lvqnep.com) : même table que celui de Quid Vinum, avec le site d'où vient la
-- demande et le profil de la personne (vigneron ou restaurant). « restaurant » contient alors le nom du domaine ou du restaurant.
alter table demande_contact add column if not exists origine text not null default 'quidvinum';
alter table demande_contact add column if not exists profil text;
