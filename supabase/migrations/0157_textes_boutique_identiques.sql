-- Cave LVQNEP : deux millésimes d'un même vin portaient le même texte de boutique (texte d'un restaurant, commun à la cuvée,
-- repris pour chacun). Le texte automatique est effacé sur les millésimes les plus récents : Pat en écrit un propre à
-- chacun, avec un mot sur le millésime. Le millésime le plus ancien garde le sien ; un texte corrigé à la main n'est pas touché.
update distributeur_vin v set presentation_boutique = null, presentation_boutique_pour = null
 where v.presentation_boutique is not null and v.presentation_boutique_auto
   and exists (select 1 from distributeur_vin x
                where x.distributeur_id = v.distributeur_id and x.id <> v.id and x.presentation_boutique = v.presentation_boutique
                  and coalesce(x.cuvee_id, x.libelle) = coalesce(v.cuvee_id, v.libelle)
                  and coalesce(nullif(x.millesime, 'NM'), '0') < coalesce(nullif(v.millesime, 'NM'), '0'));
