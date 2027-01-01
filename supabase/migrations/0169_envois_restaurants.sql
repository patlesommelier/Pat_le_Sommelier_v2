-- Envois de LVQNEP vers les restaurants : depuis le super-admin, LVQNEP choisit des bouteilles en stock dans son entrepôt
-- (cases ou scan des balises), le restaurant et le capteur de température ; les bouteilles passent « En transit ». Le Pi d'un
-- frigo du restaurant qui entend une balise au-dessus de son seuil la reçoit : la bouteille entre dans ce frigo (« Au restaurant »).
--
-- Un envoi va donc soit d'un producteur vers l'entrepôt d'un distributeur (restaurant_id null, distributeur_id = destination),
-- soit de l'entrepôt d'un distributeur vers un restaurant (producteur_id null, distributeur_id = origine, restaurant_id = destination).
alter table envoi alter column producteur_id drop not null;
alter table envoi add column if not exists restaurant_id text references restaurant(id) on delete set null;
create index if not exists envoi_restaurant on envoi (restaurant_id, envoye_le desc) where restaurant_id is not null;
create index if not exists envoi_distributeur on envoi (distributeur_id, envoye_le desc);
