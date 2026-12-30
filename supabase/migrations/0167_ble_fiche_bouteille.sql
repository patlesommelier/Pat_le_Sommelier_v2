-- Fiche de chaque bouteille à beacon, de son appairage à sa sortie (vente, libération) : son historique (températures,
-- mouvements, lieux) reste consultable après, même quand le beacon porte une autre bouteille. Fenêtre de l'historique :
-- beacon_historique de ce mac entre appaire_le et fin_le.
create table if not exists beacon_bouteille (
  id                   text primary key,
  mac                  text not null,
  distributeur_vin_id  text,
  libelle              text,
  millesime            int,
  appaire_le           timestamptz not null,
  fin_le               timestamptz,
  fin_motif            text
);
create index if not exists beacon_bouteille_mac on beacon_bouteille (mac, appaire_le);
create index if not exists beacon_bouteille_fin on beacon_bouteille (fin_le desc) where fin_le is not null;

-- Bouteilles en stock à l'entrepôt : elles reçoivent aussi leur identifiant dès l'appairage.
update beacon_ble set bouteille_id = 'ble-' || mac || '-' || floor(extract(epoch from appaire_le))::bigint
 where distributeur_vin_id is not null and bouteille_id is null and appaire_le is not null;

-- Bouteilles appairées aujourd'hui.
insert into beacon_bouteille (id, mac, distributeur_vin_id, libelle, millesime, appaire_le)
select b.bouteille_id, b.mac, b.distributeur_vin_id, dv.libelle, b.millesime, b.appaire_le
  from beacon_ble b left join distributeur_vin dv on dv.id = b.distributeur_vin_id
 where b.distributeur_vin_id is not null and b.bouteille_id is not null and b.appaire_le is not null
on conflict (id) do nothing;

-- Bouteilles à beacon déjà vendues (identifiant « ble-<mac>-<appairage en secondes> »).
insert into beacon_bouteille (id, mac, distributeur_vin_id, libelle, millesime, appaire_le, fin_le, fin_motif)
select v.bouteille_id, split_part(v.bouteille_id, '-', 2), v.distributeur_vin_id, v.libelle,
       case when v.millesime ~ '^[0-9]{4}$' then v.millesime::int end,
       to_timestamp(split_part(v.bouteille_id, '-', 3)::bigint), v.sortie_le, 'vendue'
  from frigo_vente v
 where v.bouteille_id ~ '^ble-[0-9A-F]{12}-[0-9]+$'
on conflict (id) do nothing;
