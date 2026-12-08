import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aEcrire } from '../src/lib/frigos/reprise';

test('commentaires du frigo : un vin essayé récemment attend, les autres sont écrits, six au plus par passage', () => {
  const h = 60 * 60 * 1000, t = 100 * h;
  const essais = new Map([['recent', t - h], ['ancien', t - 7 * h]]);
  assert.deepEqual(aEcrire(['recent', 'ancien', 'nouveau'], t, (id) => essais.get(id)), ['ancien', 'nouveau']);
  assert.equal(aEcrire(Array.from({ length: 10 }, (_, i) => `v${i}`), t, () => undefined).length, 6);
});
