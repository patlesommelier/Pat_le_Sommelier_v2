-- LVQNEP n'a plus de remise générale : la remise se règle pour chaque restaurant, dans la fiche du restaurant.
-- Pour que les prix des restaurants ne bougent pas, la remise générale d'aujourd'hui est d'abord recopiée chez chaque
-- restaurant qui n'avait pas la sienne, puis remise à zéro.
update fournisseur f set remise = d.remise_restaurant
  from distributeur d
 where d.id = f.distributeur_id and lower(d.nom) like '%lvqnep%' and f.remise is null and coalesce(d.remise_restaurant, 0) <> 0;
update distributeur set remise_restaurant = 0 where lower(nom) like '%lvqnep%' and coalesce(remise_restaurant, 0) <> 0;
