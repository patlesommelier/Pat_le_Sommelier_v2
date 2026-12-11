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

test('LVQNEP : classement — vins classés d’abord dans leur ordre, les autres dans la catégorie de leur couleur', async () => {
  const { classer } = await import('../src/lib/lvqnep/calculs');
  const v = (id: string, couleur: string | null, cave_categorie: string | null = null, cave_rubrique: string | null = null) => ({ id, couleur, cave_categorie, cave_rubrique });
  const c = classer([v('a', 'rouge'), v('b', null), v('c', 'blanc', 'Italie', 'Toscane'), v('d', 'rouge', 'Italie'), v('e', 'blanc')]);
  assert.deepEqual(c.map((x) => x.nom), ['Italie', 'Blancs', 'Rouges', 'Autres']);
  assert.deepEqual(c[0].rubriques.map((r) => [r.nom, r.vins.map((x) => x.id)]), [['', ['d']], ['Toscane', ['c']]]);
});

test('LVQNEP : valeur du stock à un prix donné, avec le nombre de vins en stock sans ce prix', async () => {
  const { valeurAu } = await import('../src/lib/lvqnep/calculs');
  const vins = [{ stock: 6, p: 20 }, { stock: 3, p: null }, { stock: 0, p: null }, { stock: 2, p: 14.5 }];
  assert.deepEqual(valeurAu(vins, (v) => v.p), { total: 149, sans: 1 });
});
