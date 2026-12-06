-- App des clients : le titre de la carte des vins (« Carte des vins ») et la question du bandeau (« Que voulez-vous boire ? »),
-- modifiables dans Apparence. Vides : les textes par défaut.
alter table restaurant add column if not exists titre_carte text;
alter table restaurant add column if not exists question_carte text;
