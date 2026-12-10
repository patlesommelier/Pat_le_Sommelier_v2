-- Un Altro Mondo : le bon de consignation de 9 bouteilles était un essai. Il est retiré. Ses bouteilles encore présentes dans
-- le frigo n'ont plus de bon (elles en recevront un nouveau au passage suivant) ; celles qui n'y sont plus sont effacées, sans
-- être comptées comme vendues. Par prudence, rien n'est fait si le restaurant ou ce bon ne sont pas trouvés sans ambiguïté.
do $$
declare
  resto text;
  bon text;
begin
  if (select count(*) from restaurant where lower(nom) like '%altro mondo%') <> 1 then
    raise notice 'Un Altro Mondo : restaurant introuvable ou ambigu, rien n''est retiré';
    return;
  end if;
  select id into resto from restaurant where lower(nom) like '%altro mondo%';
  if (select count(*) from frigo_bon b where b.restaurant_id = resto and b.type = 'livraison'
        and (select count(*) from frigo_livraison_ligne l where l.bon_id = b.id) = 9) <> 1 then
    raise notice 'Un Altro Mondo : pas de bon de consignation de 9 bouteilles (ou plusieurs), rien n''est retiré';
    return;
  end if;
  select b.id into bon from frigo_bon b where b.restaurant_id = resto and b.type = 'livraison'
     and (select count(*) from frigo_livraison_ligne l where l.bon_id = b.id) = 9;
  delete from frigo_bouteille where restaurant_id = resto and livraison_id = bon and absente_depuis is not null;
  update frigo_bouteille set livraison_id = null where restaurant_id = resto and livraison_id = bon;
  delete from frigo_bon where id = bon;   -- ses lignes partent avec lui
  raise notice 'Un Altro Mondo : bon de consignation d''essai retiré';
end $$;
