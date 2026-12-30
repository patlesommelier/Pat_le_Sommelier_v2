import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dansLeFrigo, lireReleve, lisser, macDuQr, macLisible, mouvement, normaliserMac, orientation } from '../src/lib/frigos/ble';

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

test('ble : position de la bouteille d’après l’accéléromètre du beacon (mesures réelles d’un MOKO M1)', () => {
  // Sous une bouteille debout, puis à plat face en haut : la pesanteur sur Z.
  assert.deepEqual(orientation({ x: 27, y: -8, z: -984 }), { orientation: 'verticale', angle: 2 });
  assert.deepEqual(orientation({ x: 16, y: 12, z: 992 }), { orientation: 'verticale', angle: 1 });
  // Sur la tranche (bouteille couchée) : la pesanteur sur X et Y.
  assert.deepEqual(orientation({ x: 805, y: -590, z: 35 }), { orientation: 'horizontale', angle: 88 });
  assert.equal(orientation({ x: 700, y: 0, z: 700 })?.orientation, 'inclinee');
  // En plein mouvement (loin de 1 g) ou sans mesure : pas de position.
  assert.equal(orientation({ x: 1500, y: 900, z: 400 }), null);
  assert.equal(orientation(null), null);
  // Le relevé du Pi garde l'accélération quand elle est lisible.
  const r = lireReleve({ beacons: [{ mac: '78:50:05:05:AB:EF', rssi: -55, acc: { x: 28, y: 0, z: -1016 } }, { mac: 'AABBCCDDEEFF', rssi: -60, acc: { x: 'a' } }] });
  assert.deepEqual(r?.beacons, [
    { mac: '78500505ABEF', rssi: -55, batterie_mv: null, acc: { x: 28, y: 0, z: -1016 } },
    { mac: 'AABBCCDDEEFF', rssi: -60, batterie_mv: null },
  ]);
});

test('ble : mouvement de la bouteille (position changée d’au moins 15°, ou manipulée d’au moins 0,2 g)', () => {
  const debout = { x: 27, y: -8, z: -984 }, couchee = { x: 805, y: -590, z: 35 };
  assert.equal(mouvement(couchee, couchee, 20), null);
  assert.equal(mouvement(couchee, { x: 810, y: -580, z: 60 }, 15), null); // bruit du capteur au repos
  assert.equal(mouvement(couchee, debout, 0), 'position changée de 90°');
  assert.equal(mouvement(couchee, couchee, 450), 'manipulée (0,45 g)');
  assert.equal(mouvement(null, couchee, 0), null);
  const r = lireReleve({ beacons: [{ mac: '78500505ABEF', rssi: -55, acc: couchee, secousse_mg: 450 }] });
  assert.equal(r?.beacons[0].secousse_mg, 450);
});

test('ble : température de référence lente, hausse suspecte, sauf frigo entier réchauffé', async () => {
  const { temperatureDeBase, hausseTemperature } = await import('../src/lib/frigos/ble');
  assert.equal(temperatureDeBase(null, 12), 12);
  assert.equal(temperatureDeBase(12, 15), 12.06);
  assert.equal(temperatureDeBase(12, null), 12);
  assert.equal(hausseTemperature(15.2, 12), 'réchauffée de 3,2 °C');
  assert.equal(hausseTemperature(14, 12), null);
  assert.equal(hausseTemperature(15.2, 12, { temp: 15, base: 12.5 }), null); // porte ouverte : tout le frigo monte
  const r = lireReleve({ beacons: [{ mac: '78500505ABEF', rssi: -55, temp_c: 0 }, { mac: 'AABBCCDDEEFF', rssi: -60, temp_c: 200 }] });
  assert.equal(r?.beacons[0].temp_c, 0);
  assert.equal(r?.beacons[1].temp_c, undefined);
});

test('ble : graphique de l’historique (lieux, trous, température du frigo, mouvements par période)', async () => {
  const { preparerGraphique, pasDePeriode } = await import('../src/lib/frigos/ble-historique');
  const h = (min: number) => new Date(Date.UTC(2026, 11, 20, 8) + min * 60_000).toISOString();
  const points = [
    { le: h(0), lieu: 'Domaine X', frigo_id: null, temp_c: 16, evenement: null },
    { le: h(15), lieu: 'Domaine X', frigo_id: null, temp_c: 16.5, evenement: null },
    // 3 heures sans relevé (transport sans boîtier), puis le frigo
    { le: h(200), lieu: 'Chez Pat · Frigo', frigo_id: 'f1', temp_c: 18, evenement: 'arrivee' },
    { le: h(215), lieu: 'Chez Pat · Frigo', frigo_id: 'f1', temp_c: 14, evenement: null },
    { le: h(230), lieu: 'Chez Pat · Frigo', frigo_id: 'f1', temp_c: 13, evenement: 'mouvement' },
    { le: h(231), lieu: 'Chez Pat · Frigo', frigo_id: 'f1', temp_c: 16, evenement: 'alerte' },
  ];
  const refs = [{ le: h(5), frigo_id: 'f1', temp_c: 12 }, { le: h(210), frigo_id: 'f1', temp_c: 12 }, { le: h(225), frigo_id: 'f1', temp_c: 12.5 }];
  const g = preparerGraphique(points, refs, new Date(h(240)))!;
  assert.deepEqual(g.lieux.map((l) => [l.lieu, l.frigo]), [['Domaine X', false], ['Chez Pat · Frigo', true]]);
  assert.equal(g.bouteille.filter((p) => p === null).length, 1); // le transport : la courbe s'interrompt
  assert.equal(g.frigo.length, 2); // la référence d'avant l'arrivée n'est pas montrée
  assert.equal(g.pasPeriode, pasDePeriode(g.fin - g.debut));
  assert.equal(g.periodes.reduce((n, p) => n + p.mouvements, 0), 2);
  assert.equal(g.periodes.reduce((n, p) => n + p.alertes, 0), 1);
  assert.deepEqual(g.evenements.map((e) => e.type), ['arrivee', 'alerte']);
  assert.equal(preparerGraphique([], []), null);
});

test('ble : bouteille posée dans le frigo après 5 minutes sans mouvement', async () => {
  const { estPosee } = await import('../src/lib/frigos/ble');
  const t = (min: number) => new Date(Date.UTC(2026, 11, 29, 12, min));
  assert.equal(estPosee(t(0), null, t(4)), false);
  assert.equal(estPosee(t(0), null, t(5)), true);
  assert.equal(estPosee(t(0), t(3), t(6)), false); // bougée à 3 min : on recompte
  assert.equal(estPosee(t(0), t(3), t(8)), true);
  assert.equal(estPosee(null, null, t(8)), false);
});

test('ble : pourcentage approximatif de la pile d’après sa tension', async () => {
  const { pourcentagePile } = await import('../src/lib/frigos/ble');
  assert.equal(pourcentagePile(3100), 100);
  assert.equal(pourcentagePile(2968), 94);
  assert.equal(pourcentagePile(2890), 78);
  assert.equal(pourcentagePile(2650), 33);
  assert.equal(pourcentagePile(1900), 0);
  assert.equal(pourcentagePile(null), null);
});

test('ble : courbe de la pile, moyenne par heure, interrompue après 6 h sans relevé', async () => {
  const { courbePile } = await import('../src/lib/frigos/ble-historique');
  assert.equal(courbePile([]), null);
  const c = courbePile([
    { le: '2026-12-30T10:05:00Z', batterie_mv: 2930 }, { le: '2026-12-30T10:50:00Z', batterie_mv: 2920 },
    { le: '2026-12-30T11:10:00Z', batterie_mv: 2910 }, { le: '2027-01-02T09:00:00Z', batterie_mv: 2890 },
  ])!;
  assert.deepEqual(c.points.map((p) => p.mv), [2925, 2910, 2890]);
  assert.deepEqual(c.trous, [2]);
  assert.equal(c.premierJour, 2918);
  assert.equal(c.dernierJour, 2890);
});
