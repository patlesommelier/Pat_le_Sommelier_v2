// Portail des producteurs : la porte (connexion, compte sans accès) et le cadre des pages — menu à gauche (sur téléphone, en
// haut), le producteur suivi, la déconnexion. Chaque page appelle `portail()` puis s'affiche dans <CadrePortail>.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { motDePasseOublieProducteur, seConnecterProducteur, seDeconnecterProducteur } from './actions';
import { Message } from '@/components/admin/Ui';
import { EnteteBoutique } from '@/components/boutique/Entete';
import { Sceau } from '@/components/boutique/Sceau';
import { Rafraichir } from '@/components/producteurs/Rafraichir';
import { producteurConnecte, type ProducteurSuivi } from '@/lib/lvqnep/portail';

export type ParamsPortail = { erreur?: string; info?: string; oubli?: string; email?: string; p?: string };
export type RubriquePortail = 'carte' | 'vins' | 'restaurants' | 'consommation' | 'association' | 'envois';

const RUBRIQUES: { cle: RubriquePortail; href: string; titre: string }[] = [
  { cle: 'carte', href: '/producteurs', titre: 'La carte' },
  { cle: 'vins', href: '/producteurs/vins', titre: 'Vos vins' },
  { cle: 'restaurants', href: '/producteurs/restaurants', titre: 'Les restaurants' },
  { cle: 'consommation', href: '/producteurs/consommation', titre: 'La consommation' },
  { cle: 'association', href: '/producteurs/association', titre: 'Association' },
  { cle: 'envois', href: '/producteurs/envois', titre: 'Envois' },
];

/** Lien d'une page du portail, en gardant le producteur choisi quand le compte en suit plusieurs. */
export const lienPortail = (chemin: string, producteur: ProducteurSuivi, plusieurs: boolean, ancre = '') =>
  `${chemin}${plusieurs ? `?p=${encodeURIComponent(producteur.id)}` : ''}${ancre}`;

function Connexion({ sp }: { sp: ParamsPortail }) {
  return (
    <div className="bo"><EnteteBoutique producteurs />
    <div className="bo-connexion">
      <div className="carte-bo sticker">
        <div className="lv-intro"><h1 className="lv-bellota">Espace producteurs</h1></div>
        <Message erreur={sp.erreur} ok={sp.info} />
        {sp.oubli ? (
          <form action={motDePasseOublieProducteur} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <button type="submit" className="btn">Recevoir un lien</button>
            <Link href="/producteurs" className="discret">Revenir à la connexion</Link>
          </form>
        ) : (
          <form action={seConnecterProducteur} className="pile">
            <div className="champ"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} /></div>
            <div className="champ"><label htmlFor="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" required autoComplete="current-password" /></div>
            <button type="submit" className="btn">Se connecter</button>
            <Link href="/producteurs?oubli=1" className="discret">Mot de passe oublié ?</Link>
          </form>
        )}
        <p className="discret" style={{ margin: 0, fontSize: 14 }}>L’accès se fait sur invitation de LVQNEP.</p>
      </div>
    </div></div>
  );
}

/** Le producteur à montrer, ou l'écran à la place (connexion, compte sans accès producteur). */
export async function portail(sp: ParamsPortail) {
  const { compte, producteurs } = await producteurConnecte();
  if (!compte) return { ok: false as const, ecran: <Connexion sp={sp} /> };
  if (!producteurs.length) return { ok: false as const, ecran: (
    <div className="bo"><EnteteBoutique email={compte.email} producteurs />
      <main className="pile lv-page lv-texte" style={{ gap: 18 }}>
        <p style={{ textAlign: 'center' }}>Ce compte n’a pas encore d’accès producteur. L’accès se fait sur invitation de LVQNEP.</p>
      </main>
    </div>) };
  const producteur = producteurs.find((p) => p.id === sp.p) ?? producteurs[0];
  return { ok: true as const, compte, producteurs, producteur, plusieurs: producteurs.length > 1 };
}

export function CadrePortail({ actif, email, producteurs, producteur, titre, sousTitre, sp, children }: {
  actif: RubriquePortail; email: string; producteurs: ProducteurSuivi[]; producteur: ProducteurSuivi;
  titre: string; sousTitre?: ReactNode; sp?: ParamsPortail; children: ReactNode;
}) {
  const plusieurs = producteurs.length > 1;
  const chemin = RUBRIQUES.find((r) => r.cle === actif)!.href;
  return (
    <div className="bo pp-cadre">
      <aside className="pp-menu">
        <Link href={lienPortail('/producteurs', producteur, plusieurs)} className="pp-marque" aria-label="Les Vins Qui N’Existent Pas — portail des producteurs">
          <Sceau hauteur={50} /><span className="pp-marque-nom">Les Vins</span><span className="pp-marque-sous">Qui n’existent pas</span>
        </Link>
        <div className="pp-producteur">
          <span className="pp-menu-etiquette">Portail producteur</span>
          {plusieurs ? (
            <nav className="pp-producteurs" aria-label="Producteurs suivis">
              {producteurs.map((p) => <Link key={p.id} href={`${chemin}?p=${encodeURIComponent(p.id)}`} aria-current={p.id === producteur.id ? 'true' : undefined}>{p.nom}</Link>)}
            </nav>
          ) : <b className="lv-bellota">{producteur.nom}</b>}
        </div>
        <nav className="pp-rubriques" aria-label="Portail">
          {RUBRIQUES.map((r) => (
            <Link key={r.cle} href={lienPortail(r.href, producteur, plusieurs)} aria-current={r.cle === actif ? 'page' : undefined}>{r.titre}</Link>))}
        </nav>
        <form action={seDeconnecterProducteur} className="pp-compte">
          <span title={email}>{email}</span>
          <button type="submit">Se déconnecter</button>
        </form>
      </aside>
      <main className="pp-contenu pile">
        <header className="pp-titre"><h1 className="lv-bellota">{titre}</h1>{sousTitre && <p>{sousTitre}</p>}</header>
        {sp && <Message erreur={sp.erreur} ok={sp.info} />}
        {children}
      </main>
      <Rafraichir />
    </div>
  );
}
