-- Un tag NFC est réutilisé d'une bouteille à la suivante : une vente n'est plus reconnue par son seul tag, mais par son tag
-- et le moment de la sortie. Sans cela, la seconde bouteille vendue avec le même tag n'aurait pas été enregistrée.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'frigo_vente_pkey' and conrelid = 'frigo_vente'::regclass
              and array_length(conkey, 1) = 1) then
    alter table frigo_vente drop constraint frigo_vente_pkey;
    alter table frigo_vente add primary key (bouteille_id, sortie_le);
  end if;
end $$;
