import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ligneDuVinWineMS } from '../src/lib/frigos/winems-donnees';

const ligne = (id: string, libelle: string, w: string | null, lies: string[] = [], actif = true) => ({ id, libelle, winems_vin_id: w, winems_vins_lies: lies, actif });

test('un vin WineMS retrouve sa ligne par son numéro, principal ou gardé à côté', () => {
  const c = [ligne('a', 'Rasteau Les Marnes Bleues', '12', ['37']), ligne('b', 'Perarmando', '5')];
  assert.deepEqual(ligneDuVinWineMS(c, '12', 'Autre nom'), { ligne: c[0], lien: null });
  assert.deepEqual(ligneDuVinWineMS(c, '37', 'Autre nom'), { ligne: c[0], lien: null });
});

test('deux fiches WineMS du même vin : la seconde rejoint la ligne déjà reliée, sans doublon', () => {
  const c = [ligne('a', 'Rasteau Les Marnes Bleues', '12')];
  assert.deepEqual(ligneDuVinWineMS(c, '37', 'Rasteau Marnes bleues'), { ligne: c[0], lien: 'autre' });
});

test('une ligne du même nom pas encore reliée reçoit le vin WineMS', () => {
  const c = [ligne('a', 'Rasteau Les Marnes Bleues', null)];
  assert.deepEqual(ligneDuVinWineMS(c, '12', 'Rasteau Marnes bleues'), { ligne: c[0], lien: 'principal' });
});

test('un vin inconnu, ou seulement sur une ligne à valider, ne trouve pas de ligne', () => {
  const c = [ligne('a', 'Molino a Vento', '8', [], false)];
  assert.equal(ligneDuVinWineMS(c, '9', 'Molino a Vento'), undefined);
  assert.equal(ligneDuVinWineMS(c, '9', 'Tout autre vin'), undefined);
});
