import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identifiantAppareil, lireMillesime } from '../src/lib/lvqnep/envois';

test('envois : millésime saisi par le producteur', () => {
  assert.equal(lireMillesime('2022'), 2022);
  assert.equal(lireMillesime(' 2019 '), 2019);
  assert.equal(lireMillesime(''), null);
  assert.equal(lireMillesime('NM'), null);
  assert.equal(lireMillesime('22'), undefined);
  assert.equal(lireMillesime('abcd'), undefined);
});

test('envois : identifiant du capteur lu sur son QR code', () => {
  assert.equal(identifiantAppareil('MAC: 11-22-33-44-55-66'), '11:22:33:44:55:66');
  assert.equal(identifiantAppareil('112233445566'), '11:22:33:44:55:66');
  assert.equal(identifiantAppareil('SN 861234567890123'), 'SN 861234567890123');
  assert.equal(identifiantAppareil('   '), null);
});
