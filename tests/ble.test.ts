import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dansLeFrigo, lireReleve, lisser, macDuQr, macLisible, normaliserMac } from '../src/lib/frigos/ble';

test('ble : adresse MAC normalisée et lue sur un QR code ou une étiquette', () => {
  assert.equal(normaliserMac('78:50:05:05:ac:6d'), '78500505AC6D');
  assert.equal(normaliserMac('78500505AC6D'), '78500505AC6D');
  assert.equal(normaliserMac('7850'), null);
  assert.equal(macLisible('78500505AC6D'), '78:50:05:05:AC:6D');
  assert.equal(macDuQr('78500505AC6D'), '78500505AC6D');
  assert.equal(macDuQr('MAC: 78-50-05-05-AC-6D; SN 123'), '78500505AC6D');
  assert.equal(macDuQr('https://moko.example/d?id=78500505AC6D&x=1'), '78500505AC6D');
  assert.equal(macDuQr('pas une adresse'), null);
});

test('ble : relevé du Pi lu, plus fort signal gardé par beacon, valeurs absurdes écartées', () => {
  const r = lireReleve({ version: '1.0', beacons: [
    { mac: '78:50:05:05:AC:6D', rssi: -80, batterie_mv: 3073 }, { mac: '78500505ac6d', rssi: -55 },
    { mac: 'xx', rssi: -50 }, { mac: '112233445566', rssi: 'n/a' }, { mac: 'AABBCCDDEEFF', rssi: -60, batterie_mv: 99999 },
  ] });
  assert.deepEqual(r?.beacons, [
    { mac: '78500505AC6D', rssi: -55, batterie_mv: 3073 },
    { mac: 'AABBCCDDEEFF', rssi: -60, batterie_mv: null },
  ]);
  assert.equal(r?.version, '1.0');
  assert.equal(lireReleve({ rien: true }), null);
});

test('ble : dans le frigo tant que le signal fort date de moins que le délai de sortie', () => {
  const t = new Date('2026-12-23T10:00:00Z');
  assert.equal(dansLeFrigo(new Date('2026-12-23T09:59:00Z'), t, 120), true);
  assert.equal(dansLeFrigo(new Date('2026-12-23T09:57:00Z'), t, 120), false);
  assert.equal(dansLeFrigo(null, t, 120), false);
  assert.equal(lisser(null, -60), -60);
  assert.equal(lisser(-55, -85), -64);
});
