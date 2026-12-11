-- LVQNEP : le prix d'achat de « Stock et prix » reprend, pour les vins qui n'en ont pas encore, le prix d'achat déjà saisi dans
-- le catalogue du distributeur (prix QV de sa fiche). Un prix d'achat déjà saisi dans « Stock et prix » n'est pas touché.
update distributeur_vin v set prix_achat = v.prix_qv
  from distributeur d
 where d.id = v.distributeur_id and lower(d.nom) like '%lvqnep%' and v.prix_achat is null and v.prix_qv is not null;
