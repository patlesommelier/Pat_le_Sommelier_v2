-- Boutique des particuliers : chaque vin du catalogue a un texte. Repris d'un texte long déjà écrit pour ce vin (frigo d'un
-- restaurant), sinon écrit par Pat. « auto » : écrit ou repris automatiquement (refait si le millésime change) ; un texte
-- corrigé à la main n'est plus jamais remplacé.
alter table distributeur_vin add column if not exists presentation_boutique text;
alter table distributeur_vin add column if not exists presentation_boutique_auto boolean not null default true;
alter table distributeur_vin add column if not exists presentation_boutique_pour text;   -- millésime pour lequel il a été écrit
