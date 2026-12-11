-- LVQNEP : un seul prix d'achat par vin, saisi dans « Stock et prix ».
-- 1. Les vins qui n'en ont pas encore reprennent le prix déjà saisi dans le catalogue du distributeur (« Prix QV » de sa fiche).
update distributeur_vin v set prix_achat = v.prix_qv
  from distributeur d
 where d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%' and v.prix_achat is null and v.prix_qv is not null;
-- 2. Le « Prix QV » de la fiche devient ce prix d'achat (là où un prix d'achat existe) : la fiche l'affiche, les calculs l'utilisent.
update distributeur_vin v set prix_qv = v.prix_achat
  from distributeur d
 where d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%' and v.prix_achat is not null and v.prix_qv is distinct from v.prix_achat;
