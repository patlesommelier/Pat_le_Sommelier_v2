import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htva, marge, valeurStock } from '../src/lib/lvqnep/calculs';

test('LVQNEP : marge sur le prix de vente hors TVA, prix public ramené hors TVA', () => {
  assert.equal(marge(10, 20), 50);
  assert.equal(marge(14, 20), 30);
  assert.equal(marge(null, 20), null);
  assert.equal(marge(10, 0), null);
  assert.equal(htva(24.2), 20);
  assert.equal(marge(10, htva(24.2)), 50);
});

test('LVQNEP : valeur du stock au prix d’achat, sans les vins sans prix d’achat', () => {
  assert.equal(valeurStock([{ stock: 6, prix_achat: 12.5 }, { stock: 3, prix_achat: null }, { stock: 0, prix_achat: 40 }]), 75);
});
