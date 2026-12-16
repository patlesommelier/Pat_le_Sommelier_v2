-- Club LVQNEP : chaque membre a un numéro (« 37/50 »), imprimé sur sa carte. Un numéro n'appartient qu'à un membre.
alter table client_boutique add column if not exists numero_membre int check (numero_membre between 1 and 999);
create unique index if not exists client_boutique_numero_membre on client_boutique (numero_membre) where numero_membre is not null;
