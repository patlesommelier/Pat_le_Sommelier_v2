-- Club LVQNEP : une carte de membre libre scannée propose de demander l'accès. Le numéro de la carte est noté avec la
-- demande ; il devient le numéro du membre quand Pat valide l'accès (s'il est encore libre).
alter table client_boutique add column if not exists numero_demande int check (numero_demande between 1 and 999);
