import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adressePour, cote, redirectionDomaine } from '../src/lib/domaines';

const env = { URL_ADMIN: 'https://quidvinum.com', URL_PUBLIQUE: 'https://patlesommelier.com/' };

test('domaines : chaque page de son côté', () => {
  assert.equal(cote('/t/04A2B3C4'), 'admin');
  assert.equal(cote('/club'), 'boutique');
  assert.equal(cote('/club/inscription'), 'boutique');
  assert.equal(cote('/clubs'), 'client');
  assert.equal(cote('/'), 'admin');
  assert.equal(cote('/admin/lola/carte'), 'admin');
  assert.equal(cote('/lola'), 'client');
  assert.equal(cote('/lola/plat/12'), 'client');
  assert.equal(cote('/pat/connexion'), 'client');
  assert.equal(cote('/administration'), 'client'); // un restaurant pourrait s'appeler ainsi
  for (const c of ['/api/sante', '/connexion/lien', '/conditions', '/pat/pat-logo-rouge.svg', '/.netlify/functions/x']) assert.equal(cote(c), 'commun', c);
});

test('domaines : renvois entre quidvinum.com et patlesommelier.com', () => {
  const r = (host: string, chemin: string) => redirectionDomaine(host, chemin, env);
  assert.equal(r('patlesommelier.com', '/'), 'https://quidvinum.com');
  assert.equal(r('patlesommelier.com', '/admin/lola'), 'https://quidvinum.com');
  assert.equal(r('patlesommelier.com', '/lola'), null);
  assert.equal(r('quidvinum.com', '/lola'), 'https://patlesommelier.com');
  assert.equal(r('quidvinum.com', '/pat'), 'https://patlesommelier.com');
  assert.equal(r('quidvinum.com', '/admin'), null);
  assert.equal(r('quidvinum.com', '/api/sante'), null);
  assert.equal(r('patlesommelier.com', '/connexion/lien'), null);
  assert.equal(r('www.quidvinum.com', '/admin'), 'https://quidvinum.com');
  assert.equal(r('www.patlesommelier.com', '/lola'), 'https://patlesommelier.com');
  assert.equal(r('www.quidvinum.com', '/api/sante'), 'https://quidvinum.com');
  assert.equal(r('essai.patlesommelier.com', '/admin'), null); // adresse d'essai : jamais renvoyée
  assert.equal(r('localhost:3124', '/'), null);
  assert.equal(redirectionDomaine('patlesommelier.com', '/', { URL_PUBLIQUE: 'https://patlesommelier.com' }), null); // sans URL_ADMIN
});

test('domaines : liens envoyés par e-mail', () => {
  assert.equal(adressePour('/admin/mot-de-passe', env), 'https://quidvinum.com');
  assert.equal(adressePour('/pat/mot-de-passe', env), 'https://patlesommelier.com');
  assert.equal(adressePour('/admin/mot-de-passe', { URL_PUBLIQUE: 'https://patlesommelier.com' }), 'https://patlesommelier.com');
  assert.equal(adressePour('/admin', {}), null);
});

test('domaines : la boutique sur lvqnep.com', () => {
  const sans = (host: string, chemin: string) => redirectionDomaine(host, chemin, env);
  assert.equal(sans('quidvinum.com', '/club'), null); // sans URL_BOUTIQUE : reste sur quidvinum.com
  assert.equal(sans('patlesommelier.com', '/club'), 'https://quidvinum.com');
  assert.equal(adressePour('/club', env), 'https://quidvinum.com');
  const e = { ...env, URL_BOUTIQUE: 'https://lvqnep.com' };
  const r = (host: string, chemin: string) => redirectionDomaine(host, chemin, e);
  assert.equal(r('lvqnep.com', '/'), 'https://lvqnep.com/#lvqnep');
  assert.equal(r('www.lvqnep.com', '/'), 'https://lvqnep.com/#lvqnep');
  assert.equal(r('lvqnep.com', '/lvqnep'), null);
  assert.equal(r('quidvinum.com', '/lvqnep'), 'https://lvqnep.com');
  assert.equal(r('lvqnep.com', '/club'), null);
  assert.equal(r('lvqnep.com', '/club/commande/12'), null);
  assert.equal(r('www.lvqnep.com', '/club'), 'https://lvqnep.com');
  assert.equal(r('quidvinum.com', '/club'), 'https://lvqnep.com');
  assert.equal(r('quidvinum.com', '/club/inscription'), 'https://lvqnep.com');
  assert.equal(r('lvqnep.com', '/admin'), 'https://quidvinum.com');
  assert.equal(r('lvqnep.com', '/lola'), 'https://lvqnep.com/club#carte');
  assert.equal(r('www.lvqnep.com', '/pat04'), 'https://lvqnep.com/club#carte');
  assert.equal(r('lvqnep.com', '/pat'), 'https://lvqnep.com/club#carte');
  assert.equal(r('lvqnep.com', '/connexion/lien'), null);
  assert.equal(r('lvqnep.com', '/api/app/vins'), null);
  assert.equal(r('quidvinum.com', '/'), null);
  assert.equal(adressePour('/club/mot-de-passe', e), 'https://lvqnep.com');
  assert.equal(adressePour('/admin', e), 'https://quidvinum.com');
});

test('domaines : URL_CLUB, ou son ancien nom URL_BOUTIQUE', () => {
  const env = { URL_ADMIN: 'https://quidvinum.com', URL_PUBLIQUE: 'https://patlesommelier.com' };
  assert.equal(adressePour('/club', { ...env, URL_CLUB: 'https://lvqnep.com' }), 'https://lvqnep.com');
  assert.equal(adressePour('/club', { ...env, URL_BOUTIQUE: 'https://lvqnep.com' }), 'https://lvqnep.com');
  assert.equal(redirectionDomaine('www.lvqnep.com', '/pat04', { ...env, URL_CLUB: 'https://lvqnep.com' }), 'https://lvqnep.com/club#carte');
});

test('domaines : /boutique, ancien nom de /club, reste sur l’adresse du club', () => {
  const e = { URL_ADMIN: 'https://quidvinum.com', URL_PUBLIQUE: 'https://patlesommelier.com', URL_CLUB: 'https://lvqnep.com' };
  assert.equal(cote('/club/inscription'), 'boutique');
  assert.equal(cote('/boutique/inscription'), 'boutique');
  assert.equal(redirectionDomaine('quidvinum.com', '/boutique', e), 'https://lvqnep.com');
  assert.equal(redirectionDomaine('lvqnep.com', '/club', e), null);
  assert.equal(redirectionDomaine('lvqnep.com', '/', e), 'https://lvqnep.com/#lvqnep');
});

test('le portail des producteurs est sur l’adresse du club', () => {
  assert.equal(cote('/producteurs'), 'boutique');
  assert.equal(cote('/producteurs/mot-de-passe'), 'boutique');
  assert.equal(cote('/producteursx'), 'client');
});
