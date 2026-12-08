-- Un Altro Mondo : son frigo n'est pas encore en service, ses bons de consignation ont été émis trop tôt. Ils sont retirés ;
-- les bouteilles du frigo n'ont plus de bon et recevront le leur quand le frigo passera « en service ».
-- Par prudence, rien n'est fait si le restaurant n'est pas trouvé sans ambiguïté ou s'il a plus de deux bons de consignation.
do $$
declare
  resto text;
  bons int;
begin
  if (select count(*) from restaurant where lower(nom) like '%altro mondo%') <> 1 then
    raise notice 'Un Altro Mondo : restaurant introuvable ou ambigu, rien n''est retiré';
    return;
  end if;
  select id into resto from restaurant where lower(nom) like '%altro mondo%';
  select count(*) into bons from frigo_bon where restaurant_id = resto and type = 'livraison';
  if bons > 2 then
    raise notice 'Un Altro Mondo : % bons de consignation (2 attendus), rien n''est retiré', bons;
    return;
  end if;
  delete from frigo_bon where restaurant_id = resto and type = 'livraison';   -- leurs lignes partent avec eux
  update frigo_bouteille set livraison_id = null where restaurant_id = resto;
  raise notice 'Un Altro Mondo : % bon(s) de consignation retiré(s)', bons;
end $$;
