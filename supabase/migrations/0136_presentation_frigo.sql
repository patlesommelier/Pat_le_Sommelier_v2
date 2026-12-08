-- Vins du frigo : un texte plus long, avec un mot sur le millésime. On garde le millésime pour lequel il a été écrit :
-- vide (null) = pas encore de texte long ; millésime changé = texte à refaire.
alter table vin_carte add column if not exists presentation_frigo_pour text;
