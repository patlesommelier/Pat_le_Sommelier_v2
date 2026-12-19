-- Ma cave : la photo propre d'une ligne peut être retirée. Sans étiquette dans la base, la ligne reste sans photo, marquée
-- « retiree » pour que rien (frigo connecté, partage des étiquettes) ne la remette.
alter table vin_carte drop constraint if exists vin_carte_etiquette_statut_check;
alter table vin_carte add constraint vin_carte_etiquette_statut_check
  check (etiquette_statut in ('a_demander', 'demandee', 'trouvee', 'introuvable', 'echec', 'retiree'));
