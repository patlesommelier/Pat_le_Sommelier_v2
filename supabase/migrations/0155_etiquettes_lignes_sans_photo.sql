-- Vins ajoutés depuis le catalogue d'un distributeur avant correction : reliés à un vin de la base qui a une étiquette
-- validée, mais restés sans photo (la miniature montrait le logo du distributeur, l'app aucune photo). Ils reprennent
-- l'étiquette de la base, comme un vin choisi dans la base. Les photos retirées exprès (« retiree ») ne reviennent pas.
update vin_carte v set etiquette_url = c.etiquette_url, etiquette_source = 'cuvee', etiquette_statut = 'trouvee'
  from cuvee c
 where c.id = v.cuvee_id and v.etiquette_url is null and v.etiquette_statut is distinct from 'retiree'
   and c.etiquette_url is not null and c.etiquette_source is distinct from 'restaurant';
