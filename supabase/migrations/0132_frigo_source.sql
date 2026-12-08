-- Bascule des frigos de WineMS vers Quid Vinum, frigo par frigo.
-- « winems » (au départ) : les bouteilles du frigo viennent de WineMS, comme avant.
-- « quidvinum » : elles viennent du relevé Centiloc et des tags associés dans Quid Vinum ; WineMS n'est plus lu pour ce frigo.
alter table frigo add column if not exists source text not null default 'winems' check (source in ('winems', 'quidvinum'));
