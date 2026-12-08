import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aEcrire } from '../src/lib/frigos/reprise';

test('commentaires du frigo : un vin essayé récemment attend, les autres sont écrits, quatre au plus par passage', () => {
  const h = 60 * 60 * 1000, t = 100 * h;
  const essais = new Map([['recent', t - h], ['ancien', t - 7 * h]]);
  assert.deepEqual(aEcrire(['recent', 'ancien', 'nouveau'], t, (id) => essais.get(id)), ['ancien', 'nouveau']);
  assert.equal(aEcrire(Array.from({ length: 10 }, (_, i) => `v${i}`), t, () => undefined).length, 4);
});

test('vins du frigo : texte long, avec le millésime demandé ; les autres vins gardent le format court', async () => {
  const { construirePrompt, verifierPresentation, LONGUEUR_MIN_FRIGO } = await import('../src/lib/generation/presentations');
  const vin = { id: 'v', nom: 'Brunello', producteur: 'Il Marroneto', millesime: '2019', couleur: 'rouge', region: 'Toscana', cepages: null, descriptif: null, commentaires: null };
  assert.match(construirePrompt([vin], 'Resto', [], true), /millésime indiqué/);
  assert.doesNotMatch(construirePrompt([vin], 'Resto'), /millésime indiqué/);
  const long = 'Un vin de colline. '.repeat(35).trim();
  assert.ok(long.length > LONGUEUR_MIN_FRIGO);
  assert.deepEqual(verifierPresentation(long, true), []);
  assert.ok(verifierPresentation(long).some((p) => p.startsWith('trop longue')));
});
