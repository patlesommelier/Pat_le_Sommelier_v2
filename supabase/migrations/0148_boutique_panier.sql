-- Boutique des particuliers : même mécanique que les restaurants. Le client met des bouteilles dans son panier ; le panier
-- validé devient un bon de commande (PDF) à approuver ; approuvé, il est envoyé à LVQNEP, qui le valide.
create table if not exists panier_boutique (
  compte_id           uuid not null references compte(id) on delete cascade,
  distributeur_vin_id text not null references distributeur_vin(id) on delete cascade,
  quantite            int not null check (quantite > 0),
  maj_le              timestamptz not null default now(),
  primary key (compte_id, distributeur_vin_id)
);

-- « brouillon » : bon de commande créé depuis le panier, pas encore approuvé par le client (LVQNEP ne le voit pas).
alter table commande_boutique drop constraint if exists commande_boutique_statut_check;
alter table commande_boutique add constraint commande_boutique_statut_check check (statut in ('brouillon', 'nouvelle', 'confirmee', 'livree', 'annulee'));
alter table commande_boutique add column if not exists approuvee_le timestamptz;

alter table panier_boutique enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on panier_boutique from anon, authenticated;
  end if;
end $$;
