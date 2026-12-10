-- Un Altro Mondo : le bon d'achat de 9 bouteilles vient d'un essai (bouteilles connues de WineMS, absentes à la mise en service).
-- Il est retiré avec ses 9 ventes, qui ne seront donc pas facturées. Par prudence, rien n'est fait si le restaurant n'est pas
-- trouvé sans ambiguïté, s'il n'a pas exactement un bon d'achat de 9 bouteilles, ou si une de ces ventes est déjà facturée.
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
  if (select count(*) from frigo_bon b where b.restaurant_id = resto and b.type = 'achat'
        and (select count(*) from frigo_vente v where v.bon_id = b.id) = 9) <> 1 then
    raise notice 'Un Altro Mondo : pas de bon d''achat de 9 bouteilles (ou plusieurs), rien n''est retiré';
    return;
  end if;
  select b.id into bon from frigo_bon b where b.restaurant_id = resto and b.type = 'achat'
     and (select count(*) from frigo_vente v where v.bon_id = b.id) = 9;
  if exists (select 1 from frigo_vente where bon_id = bon and facture_id is not null) then
    raise notice 'Un Altro Mondo : une vente de ce bon est déjà facturée, rien n''est retiré';
    return;
  end if;
  delete from frigo_vente where bon_id = bon;
  delete from frigo_bon where id = bon;
  raise notice 'Un Altro Mondo : bon d''achat d''essai retiré, avec ses 9 ventes';
end $$;
