import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lignesDemande } from '../src/lib/boutique/panier';

const v = (id: string, prix: number, stock: number) => ({ id, libelle: `Vin ${id}`, millesime: '2022', producteur: 'Domaine', prix, stock });

test('boutique : une demande ne garde que les vins du catalogue, en quantités positives, avec son total', () => {
  const r = lignesDemande([v('a', 20, 12), v('b', 14.5, 6), v('c', 30, 3)], { a: 2, b: 0, c: 1.9, inconnu: 5 });
  assert.deepEqual(r.lignes.map((l) => [l.id, l.quantite]), [['a', 2], ['c', 1]]);
  assert.equal(r.total, 70);
  assert.equal(r.lignes[0].libelle, 'Vin a 2022 — Domaine');
  assert.deepEqual(r.refus, []);
});

test('boutique : une quantité au-dessus du stock est refusée, avec ce qui reste', () => {
  const r = lignesDemande([v('a', 20, 2), v('b', 10, 0)], { a: 3, b: 1 });
  assert.deepEqual(r.lignes, []);
  assert.deepEqual(r.refus, ['Vin a 2022 (2 disponibles)', 'Vin b 2022 (0 disponible)']);
});
