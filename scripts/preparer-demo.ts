/**
 * Prépare la plateforme de démonstration, sur SA base (jamais celle du site réel) : à lancer une fois dans le terminal de
 * l'application de démo (Coolify), après `npm run copier-base` qui y a copié la base du site.
 *
 *   npm run preparer-demo
 *
 * Refuse de tourner sans MODE_DEMO=1. Garde la base de Pat, efface les clients réels, crée une trentaine de restaurants fictifs
 * avec frigos simulés et les comptes de démo, puis photographie cet état (la démo y revient chaque nuit).
 * Le mot de passe des comptes de démo se tape dans le terminal (jamais dans un message).
 */
import readline from 'node:readline/promises';
import { preparerDemo, EMAIL_RESTO_DEMO, VIGNERONS } from '../src/lib/demo';

async function main() {
  if (process.env.MODE_DEMO?.trim() !== '1') throw new Error('MODE_DEMO=1 n’est pas réglé : ce n’est pas la plateforme de démo. Rien n’a été touché.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lignes = rl[Symbol.asyncIterator]();
  const demander = async (texte: string) => { process.stdout.write(texte); const l = await lignes.next(); return l.done ? '' : String(l.value).trim(); };
  console.log('Cette préparation EFFACE les clients réels de cette base (la base de démo).');
  if (await demander('Tapez OUI pour continuer : ') !== 'OUI') { rl.close(); console.log('Annulé.'); return; }
  const mdp = await demander(`Mot de passe des comptes de démo (${[EMAIL_RESTO_DEMO, ...VIGNERONS.map((v) => v.email)].join(', ')}), 10 caractères au moins : `);
  rl.close();
  for (const ligne of await preparerDemo(mdp)) console.log(`✓ ${ligne}`);
  console.log('Démo prête.');
  process.exit(0);
}

main().catch((e) => { console.error(`✗ ${(e as Error).message}`); process.exit(1); });
