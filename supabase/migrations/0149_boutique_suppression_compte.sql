-- Boutique : un compte de client peut être supprimé. Ses commandes envoyées restent (historique, stock déjà sorti) : elles
-- gardent le nom et l'e-mail du client, et ne sont plus reliées à un compte.
alter table commande_boutique add column if not exists client_nom text;
alter table commande_boutique add column if not exists client_email text;
alter table commande_boutique alter column compte_id drop not null;
alter table commande_boutique drop constraint if exists commande_boutique_compte_id_fkey;
alter table commande_boutique add constraint commande_boutique_compte_id_fkey foreign key (compte_id) references compte(id) on delete set null;
