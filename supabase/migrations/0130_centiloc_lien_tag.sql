-- Appairage par l'iPhone : chaque tag ouvre un lien quand on en approche un téléphone. Centiloc garde ce lien ; Quid Vinum
-- le relève, et peut le remplacer par sa propre adresse (/t/<tag>) pour reconnaître le tag qu'on vient de scanner.
alter table centiloc_tag add column if not exists lien text;            -- lien ouvert aujourd'hui, selon Centiloc
alter table centiloc_tag add column if not exists lien_precedent text;  -- lien d'avant le passage à Quid Vinum, pour y revenir
