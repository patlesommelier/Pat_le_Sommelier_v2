-- Cave LVQNEP : un millésime ajouté avec « + » copiait le texte de la boutique de l'autre millésime (et son réglage
-- « corrigé à la main », qui empêchait de le réécrire). Ces textes copiés sont effacés : Pat en écrit un nouveau pour ce
-- millésime. Un texte est « copié » s'il est identique à celui d'une autre ligne du même vin, écrit pour un autre millésime.
update distributeur_vin v set presentation_boutique = null, presentation_boutique_auto = true, presentation_boutique_pour = null
 where v.presentation_boutique is not null
   and v.presentation_boutique_pour is distinct from coalesce(nullif(v.millesime, 'NM'), '')
   and exists (select 1 from distributeur_vin x
                where x.distributeur_id = v.distributeur_id and x.id <> v.id and x.presentation_boutique = v.presentation_boutique
                  and coalesce(x.cuvee_id, x.libelle) = coalesce(v.cuvee_id, v.libelle)
                  and x.presentation_boutique_pour = coalesce(nullif(x.millesime, 'NM'), ''));
