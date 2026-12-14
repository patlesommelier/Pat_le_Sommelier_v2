import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { composerAlertes } from '../src/lib/alertes/frigos';
import { cleP8, jetonApns, reglagesApns } from '../src/lib/alertes/apns';

test('alertes : une notification par restaurant et par sorte', () => {
  const s = (cle: string, restaurant: string, en_service: boolean, vin: string) => ({ cle, restaurant, frigo: 'Frigo 1', en_service, vin });
  const a = composerAlertes(
    [s('sortie:1', 'Un Altro Mondo', true, 'Brunello 2020'), s('sortie:2', 'Un Altro Mondo', true, 'Barolo 2019'), s('sortie:3', 'Bercuit', false, 'Etna 2021')],
    [{ cle: 'vente:x', restaurant: 'Bercuit', vin: 'Chianti 2022', prix: 24.5 }],
    [{ cle: 'connexion:f', restaurant: 'Bercuit', frigo: 'Cave', statut: 1, depuis: '2026-12-13T15:00:00Z', temperature: null }],
    [{ cle: 'temperature:f', restaurant: 'Bercuit', frigo: 'Cave', statut: 0, depuis: '2026-12-13T15:00:00Z', temperature: 23.46 }]);
  assert.equal(a.length, 5);
  assert.deepEqual(a[0], { type: 'retraits', cles: ['sortie:1', 'sortie:2'], groupe: 'retraits:Un Altro Mondo', titre: '2 bouteilles retirées · Un Altro Mondo', texte: 'Brunello 2020, Barolo 2019' });
  assert.equal(a[1].type, 'anomalies');
  assert.match(a[1].texte, /Etna 2021 \(Frigo 1, pas en service\)/);
  assert.equal(a[2].titre, 'Bouteille vendue · Bercuit');
  assert.equal(a[2].texte, 'Chianti 2022 (24,50 € HTVA)');
  assert.equal(a[3].titre, '⚠️ Frigo déconnecté · Bercuit');
  assert.equal(a[4].texte, 'Cave : 23,5 °C.');
});

test('alertes : plus de quatre vins sont résumés', () => {
  const sorties = Array.from({ length: 6 }, (_, i) => ({ cle: `sortie:${i}`, restaurant: 'R', frigo: 'F', en_service: true, vin: `Vin ${i}` }));
  assert.equal(composerAlertes(sorties, [], [], [])[0].texte, 'Vin 0, Vin 1, Vin 2, Vin 3, et 2 autres');
});

test('APNs : réglages et jeton ES256 vérifiable', () => {
  assert.equal(reglagesApns({}), null);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n');
  const r = reglagesApns({ APNS_KEY: pem, APNS_KEY_ID: 'ABC123', APNS_TEAM_ID: 'TEAM42' })!;
  assert.equal(r.sujet, 'com.lvqnep.quidvinum');
  const [h, c, sig] = jetonApns(r, 1_700_000_000_000).split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'ES256', kid: 'ABC123' });
  assert.deepEqual(JSON.parse(Buffer.from(c, 'base64url').toString()), { iss: 'TEAM42', iat: 1_700_000_000 });
  assert.ok(verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('APNs : clé collée sans retours à la ligne, ou avec guillemets', () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const attendu = cleP8(pem);
  assert.equal(cleP8(pem.replace(/\n/g, ' ')), attendu);
  assert.equal(cleP8(`"${pem.replace(/\n/g, '\\n')}"`), attendu);
  assert.equal(cleP8(pem.replace(/\n/g, '')), attendu);
  assert.equal(cleP8('  '), null);
  const r = reglagesApns({ APNS_KEY: pem.replace(/\n/g, ' '), APNS_KEY_ID: 'K', APNS_TEAM_ID: 'T' })!;
  assert.ok(jetonApns(r, 1).split('.').length === 3);
});
