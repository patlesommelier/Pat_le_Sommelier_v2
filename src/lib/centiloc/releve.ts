// Relevé Centiloc (internalisation des frigos, étape 1) : toutes les minutes, Quid Vinum lit les plaques, enregistre l'état
// de chaque tag et de chaque plaque, garde l'historique des mouvements et tient le journal des écarts avec ce qu'il a
// retenu de WineMS. Rien ici ne touche aux ventes ni aux bouteilles reçues de WineMS.
// Sans « server-only » : la base est passée en paramètre, le relevé est testé seul.
import type { PlaqueCentiloc, TagCentiloc } from './client';
import { inverserUid, normaliserUid } from './appairage';
import { comparer, type BouteilleQV, type FrigoControle } from './controle';

export type Base = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

export const BOUTEILLES_SQL = `select fb.id, fb.frigo_id, f.nom as frigo, r.nom as restaurant, f.cycle, f.statut, coalesce(dv.libelle, fb.nom) as vin, fb.millesime, fb.absente_depuis::text
  from frigo_bouteille fb join frigo f on f.id = fb.frigo_id join restaurant r on r.id = fb.restaurant_id
  left join distributeur_vin dv on dv.id = fb.distributeur_vin_id`;

/** Le relevé a échoué : on le note, l'état précédent est gardé tel quel. */
export async function noterEchec(q: Base, erreur: string): Promise<void> {
  await q(`insert into centiloc_releve (id, tente_le, erreur) values (1, now(), $1)
           on conflict (id) do update set tente_le = now(), erreur = excluded.erreur`, [erreur.slice(0, 500)]);
}

/** Enregistre un relevé réussi. Renvoie le nombre de mouvements nouveaux et d'écarts ouverts ou refermés. */
export async function enregistrerReleve(q: Base, tags: TagCentiloc[], plaques: PlaqueCentiloc[]): Promise<{ mouvements: number; ecartsOuverts: number; ecartsFermes: number }> {
  // 1. Les mouvements : un tag nouveau, ou dont l'état, la plaque ou l'heure du dernier mouvement a changé.
  const [{ n: mouvements }] = await q<{ n: number }>(
    `with lu as (select * from jsonb_to_recordset($1::jsonb) as t(uid text, etat text, plaque text, "dernierMouvement" timestamptz)),
          neufs as (insert into centiloc_mouvement (uid, etat, plaque_sn, quand)
            select lu.uid, lu.etat, lu.plaque, lu."dernierMouvement" from lu left join centiloc_tag t on t.uid = lu.uid
             where t.uid is null or t.etat is distinct from lu.etat or t.plaque_sn is distinct from lu.plaque or t.dernier_mouvement is distinct from lu."dernierMouvement"
            returning 1)
     select count(*)::int as n from neufs`, [JSON.stringify(tags)]);
  // 2. L'état courant des tags et des plaques.
  await q(`insert into centiloc_tag (uid, etat, plaque_sn, dernier_mouvement, lien, lu_le)
           select uid, etat, plaque, "dernierMouvement", lien, now() from jsonb_to_recordset($1::jsonb) as t(uid text, etat text, plaque text, "dernierMouvement" timestamptz, lien text)
           on conflict (uid) do update set etat = excluded.etat, plaque_sn = excluded.plaque_sn, dernier_mouvement = excluded.dernier_mouvement, lien = excluded.lien, lu_le = now()`, [JSON.stringify(tags)]);
  await q(`insert into centiloc_plaque (sn, etat, derniere_connexion, derniere_deconnexion, dernier_evenement, derniere_erreur, lu_le)
           select sn, etat, "derniereConnexion", "derniereDeconnexion", "dernierEvenement", "derniereErreur", now()
             from jsonb_to_recordset($1::jsonb) as p(sn text, etat text, "derniereConnexion" timestamptz, "derniereDeconnexion" timestamptz, "dernierEvenement" timestamptz, "derniereErreur" timestamptz)
           on conflict (sn) do update set etat = excluded.etat, derniere_connexion = excluded.derniere_connexion, derniere_deconnexion = excluded.derniere_deconnexion,
             dernier_evenement = excluded.dernier_evenement, derniere_erreur = excluded.derniere_erreur, lu_le = now()`, [JSON.stringify(plaques)]);
  // 2b. Un tag associé dans Quid Vinum avant que Centiloc ne l'ait vu est gardé tel que l'iPhone l'a lu (majuscules, sans
  //     séparateur). Centiloc peut écrire le même tag autrement : en minuscules, avec des séparateurs, ou octets à l'envers
  //     (« 04…4EA0197F » lu par l'iPhone, « 7f19a04e…04 » chez Centiloc). Ce sont alors deux lignes : l'association passe sur
  //     la ligne de Centiloc (celle que lisent les frigos) et la ligne en double disparaît. Sinon la bouteille resterait
  //     invisible : présente chez Centiloc sans vin, et associée sous un identifiant que Centiloc ne donne jamais.
  const vus = new Map<string, string>();
  for (const t of tags) { const n = normaliserUid(t.uid); if (n) vus.set(n, t.uid); }
  for (const t of tags) { const n = normaliserUid(t.uid); const inv = n && inverserUid(n); if (inv && !vus.has(inv)) vus.set(inv, t.uid); }
  const orphelins = await q<{ uid: string; distributeur_vin_id: string; millesime: number | null; appaire_le: string; appaire_par: string | null }>(
    `select uid, distributeur_vin_id, millesime, appaire_le::text, appaire_par from centiloc_tag
      where appaire_le is not null and distributeur_vin_id is not null and plaque_sn is null and dernier_mouvement is null`);
  for (const o of orphelins) {
    const cible = vus.get(normaliserUid(o.uid) ?? o.uid);
    if (!cible || cible === o.uid) continue;
    await q(`update centiloc_tag set distributeur_vin_id = $2, millesime = $3, appaire_le = $4, appaire_par = $5
              where uid = $1 and (appaire_le is null or appaire_le < $4::timestamptz)`, [cible, o.distributeur_vin_id, o.millesime, o.appaire_le, o.appaire_par]);
    await q('delete from centiloc_tag where uid = $1', [o.uid]);
  }
  // 3. Le lien tag–vin, repris de WineMS pour les tags qu'il connaît (jamais effacé s'il ne les envoie plus).
  //    Un tag associé à la main dans Quid Vinum garde son vin.
  await q(`update centiloc_tag t set distributeur_vin_id = fb.distributeur_vin_id, millesime = fb.millesime
             from frigo_bouteille fb where fb.id = t.uid and fb.distributeur_vin_id is not null and t.appaire_le is null
              and (t.distributeur_vin_id is distinct from fb.distributeur_vin_id or t.millesime is distinct from fb.millesime)`);
  // 4. Le lien plaque–frigo : déduit des tags communs, sauf s'il a été fixé à la main.
  const bouteilles = await q<BouteilleQV>(BOUTEILLES_SQL);
  const manuels = await q<{ sn: string; frigo_id: string }>(`select sn, frigo_id from centiloc_plaque where lien = 'manuel' and frigo_id is not null`);
  const blocs = comparer(tags, plaques, bouteilles, new Map(manuels.map((m) => [m.frigo_id, m.sn])));
  const liens = blocs.filter((b) => b.frigoId && b.plaqueSn).map((b) => ({ sn: b.plaqueSn, frigo: b.frigoId }));
  await q(`update centiloc_plaque p set frigo_id = l.frigo from jsonb_to_recordset($1::jsonb) as l(sn text, frigo text)
            where p.sn = l.sn and p.lien = 'deduit' and p.frigo_id is distinct from l.frigo`, [JSON.stringify(liens)]);
  // 5. Le journal des écarts : ouvrir ceux qui apparaissent, refermer ceux qui ont disparu.
  const courants = blocs.flatMap((b) => b.lignes.filter((l) => l.ecart).map((l) => ({ tag: l.tag, nature: l.ecart, frigo: b.frigoId, plaque: b.plaqueSn,
    libelle: [b.restaurant, b.frigo, l.vin ? `${l.vin}${l.millesime ? ` ${l.millesime}` : ''}` : null].filter(Boolean).join(' · ') })));
  const [{ n: ecartsFermes }] = await q<{ n: number }>(
    `with fermes as (update centiloc_ecart e set fin = now() where e.fin is null
        and not exists (select 1 from jsonb_to_recordset($1::jsonb) as c(tag text, nature text) where c.tag = e.tag and c.nature = e.nature) returning 1)
     select count(*)::int as n from fermes`, [JSON.stringify(courants)]);
  const [{ n: ecartsOuverts }] = await q<{ n: number }>(
    `with ouverts as (insert into centiloc_ecart (tag, nature, frigo_id, plaque_sn, libelle)
        select tag, nature, frigo, plaque, libelle from jsonb_to_recordset($1::jsonb) as c(tag text, nature text, frigo text, plaque text, libelle text)
        on conflict (tag, nature) where fin is null do nothing returning 1)
     select count(*)::int as n from ouverts`, [JSON.stringify(courants)]);
  await q(`insert into centiloc_releve (id, tente_le, reussi_le, erreur, tags, plaques) values (1, now(), now(), null, $1, $2)
           on conflict (id) do update set tente_le = now(), reussi_le = now(), erreur = null, tags = excluded.tags, plaques = excluded.plaques`, [tags.length, plaques.length]);
  return { mouvements, ecartsOuverts, ecartsFermes };
}

export interface EtatReleve { tente_le: string | null; reussi_le: string | null; erreur: string | null; tags: number | null; plaques: number | null }
export interface EcartJournal { id: number; tag: string; nature: string; libelle: string | null; debut: string; fin: string | null; minutes: number }

/** Ce que l'écran de contrôle affiche : le dernier relevé enregistré, la comparaison frigo par frigo et le journal des écarts. */
export async function lireControle(q: Base): Promise<{ releve: EtatReleve | null; blocs: FrigoControle[]; journal: EcartJournal[]; tagsPresents: number; bouteillesPresentes: number }> {
  const [releve] = await q<EtatReleve>(`select tente_le::text, reussi_le::text, erreur, tags, plaques from centiloc_releve where id = 1`);
  const tags = await q<TagCentiloc>(`select uid, etat, plaque_sn as plaque, dernier_mouvement::text as "dernierMouvement", lien from centiloc_tag`);
  const plaques = await q<PlaqueCentiloc & { frigo_id: string | null; lien: string }>(
    `select sn, etat, derniere_connexion::text as "derniereConnexion", derniere_deconnexion::text as "derniereDeconnexion",
            dernier_evenement::text as "dernierEvenement", derniere_erreur::text as "derniereErreur", frigo_id, lien from centiloc_plaque`);
  const bouteilles = await q<BouteilleQV>(BOUTEILLES_SQL);
  const liens = new Map(plaques.filter((p) => p.frigo_id).map((p) => [p.frigo_id!, p.sn]));
  const journal = await q<EcartJournal>(
    `select id::int, tag, nature, libelle, debut::text, fin::text, (extract(epoch from coalesce(fin, now()) - debut) / 60)::int as minutes
       from centiloc_ecart where fin is null or debut > now() - interval '14 days' order by (fin is null) desc, debut desc limit 200`);
  return { releve: releve ?? null, blocs: comparer(tags.map((t) => ({ ...t, etiquettes: [] })), plaques, bouteilles, liens), journal,
    tagsPresents: tags.filter((t) => t.etat === 'IN').length, bouteillesPresentes: bouteilles.filter((b) => !b.absente_depuis).length };
}
