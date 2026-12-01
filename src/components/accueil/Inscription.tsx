'use client';
// Formulaire doré « Activez votre sommelier en quelques minutes » (niveau 3 de la page) : une étape à la fois.
// Frise en 3 étapes : 1/3 carte des vins → 2/3 menu → 3/3 restaurant (compte) et « C’est parti ! » (accords et QR code).
// Après chaque dépôt, seul le nombre d'éléments trouvés s'affiche.
import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import s from './accueil.module.css';
import { PatAttente } from '@/components/PatAttente';
import { commencer, deposer, type Reponse } from '@/lib/inscription/actions';
import type { Etape, ResumePublic, TypeAnalyse } from '@/lib/inscription/etapes';
import { reduire } from '@/lib/reduire-image';
import { Preparation } from './Preparation';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';
const TEXTES: Record<TypeAnalyse, { depot: string; lecture: string; unite: string }> = {
  carte: { depot: 'Déposez votre carte des vins', lecture: 'Quid Vinum lit votre carte des vins…', unite: 'vins trouvés' },
  menu: { depot: 'Déposez votre menu et nous préparons les accords', lecture: 'Quid Vinum lit votre menu…', unite: 'plats trouvés' },
};

/** Zone de dépôt et, juste dessous, le bouton « Continuer → » pour passer à l'étape suivante. */
const AvecSuite = ({ children, pret, aller }: { children: React.ReactNode; pret: boolean; aller: () => void }) => (
  <div className={s.etapeLigne}>
    <div className={s.etapeContenu}>{children}</div>
    <button type="button" className={s.suivant} disabled={!pret} onClick={aller}>Continuer →</button>
  </div>
);

const ETAPES: { id: Etape; titre: string }[] = [
  { id: 'carte', titre: 'Votre carte des vins' },
  { id: 'menu', titre: 'Votre menu' },
  { id: 'restaurant', titre: 'Votre restaurant et vos accords mets-vins' },
];

const IconeEnvoi = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path className={s.fleche} d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" />
  </svg>
);
const Coche = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l4 4 10-10" /></svg>
);

function Erreurs({ liste }: { liste: string[] }) {
  if (!liste.length) return null;
  return <ul className={s.erreurs} role="alert">{liste.map((e) => <li key={e}>{e}</li>)}</ul>;
}

/** Dépôt d'un ou plusieurs fichiers ; l'envoi part dès la sélection ou le glisser-déposer. */
function Depot({ type, etat, onReponse }: {
  type: TypeAnalyse; etat: ResumePublic['carte']; onReponse: (r: Reponse) => void;
}) {
  const [reponse, envoyer, enCours] = useActionState(deposer.bind(null, type), { erreurs: [] } as Reponse);
  const [survol, setSurvol] = useState(false);
  const [prepare, setPrepare] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (reponse.resume || reponse.erreurs.length) onReponse(reponse); }, [reponse, onReponse]);

  const envoyerFichiers = async (liste: FileList | null) => {
    if (!liste?.length) return;
    setPrepare(true);
    const fichiers = await Promise.all([...liste].map(reduire));
    setPrepare(false);
    const fd = new FormData();
    fichiers.forEach((f) => fd.append('fichiers', f));
    startTransition(() => envoyer(fd));
    if (input.current) input.current.value = '';
  };

  const t = TEXTES[type];
  if (prepare || enCours || etat?.statut === 'en_cours') {
    return <div className={s.attente} role="status" aria-live="polite"><PatAttente taille={52} />{prepare ? 'Préparation des fichiers…' : t.lecture}</div>;
  }
  const remplacer = etat?.statut === 'ok';
  const champ = (
    <input ref={input} className={s.cacher} type="file" name="fichiers" multiple accept={ACCEPT} id={`f-${type}`}
      onChange={(e) => envoyerFichiers(e.currentTarget.files)} />
  );
  return (
    <div>
      {remplacer ? (
        <div className={s.trouve} role="status">
          <span className={s.coche}><Coche /></span>
          <span className={s.nombre}>{etat?.nombre} {t.unite}</span>
          <label className={s.lien} htmlFor={`f-${type}`}>Remplacer</label>
          {champ}
        </div>
      ) : (
        <label className={s.depot} htmlFor={`f-${type}`} data-survol={survol}
          onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
          onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); envoyerFichiers(e.dataTransfer.files); }}>
          <span className={s.icone}><IconeEnvoi /></span>
          {/* Carte des vins : la seule phrase « Déposez votre carte des vins » ; menu : avec la précision sur les fichiers. */}
          <span>{t.depot}{type !== 'carte' && <><br /><span style={{ fontWeight: 700, fontSize: 13, color: '#241F20' }}>Photos ou PDF · une image par page · glissez-les ici ou cliquez</span></>}</span>
          {champ}
        </label>
      )}
      <Erreurs liste={[...(etat?.statut === 'erreur' && etat.message ? [etat.message] : []), ...reponse.erreurs]} />
    </div>
  );
}

function BoutonEnvoi({ libelle, enCours, desactive = false }: { libelle: string; enCours: string; desactive?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={s.bouton} disabled={pending || desactive} aria-busy={pending}>{pending ? enCours : libelle}</button>;
}

export function Inscription({ initial, restaurantCree }: { initial: ResumePublic; restaurantCree: string | null }) {
  const [resume, setResume] = useState(initial);
  const [etape, setEtape] = useState<Etape>(initial.etape);
  const [compte, envoyerCompte] = useActionState(commencer, { erreurs: [] } as Reponse);
  // Session expirée pendant l'inscription : retour à la carte des vins.
  useEffect(() => { if (compte.resume) { setResume(compte.resume); if (!compte.resume.carte) setEtape('carte'); } }, [compte]);

  // Tant qu'une lecture est en cours, on interroge le serveur toutes les 3 secondes.
  const lecture = resume.carte?.statut === 'en_cours' || resume.menu?.statut === 'en_cours';
  useEffect(() => {
    if (!lecture) return;
    const t = setInterval(async () => {
      const r = await fetch('/api/inscription/statut', { cache: 'no-store' });
      if (r.ok) setResume(await r.json());
    }, 3000);
    return () => clearInterval(t);
  }, [lecture]);

  // Inscription expirée entre-temps : retour à la première étape (carte des vins).
  const surReponse = useCallback((r: Reponse) => {
    if (!r.resume) return;
    setResume(r.resume);
    if (!r.resume.carte) setEtape('carte');
  }, []);
  // Lecture terminée : on passe tout seul à l'étape suivante (carte des vins lue → menu ; menu lu → restaurant).
  const avant = useRef({ carte: resume.carte?.statut, menu: resume.menu?.statut });
  useEffect(() => {
    const { carte, menu } = avant.current;
    if (carte !== 'ok' && resume.carte?.statut === 'ok') setEtape(resume.menu?.statut === 'ok' ? 'restaurant' : 'menu');
    else if (menu !== 'ok' && resume.menu?.statut === 'ok') setEtape(resume.carte?.statut === 'ok' ? 'restaurant' : 'carte');
    avant.current = { carte: resume.carte?.statut, menu: resume.menu?.statut };
  }, [resume.carte?.statut, resume.menu?.statut]);

  const cree = compte.restaurantId ?? restaurantCree;

  // Frise : une étape faite (fuchsia) se rouvre d'un clic ; l'étape en cours est en bordeaux ; les suivantes attendent.
  const faite = (e: Etape) => (e === 'carte' && resume.carte?.statut === 'ok') || (e === 'menu' && resume.menu?.statut === 'ok');
  const rang = ETAPES.findIndex((e) => e.id === etape);
  const accessible = (k: number) => k <= rang || ETAPES.slice(0, k).every((e) => faite(e.id));

  return (
    <div className={s.frise}>
      <ol className={s.friseEtapes}>
        {ETAPES.map((e, k) => {
          const etat = cree || k < rang ? s.pasFait : k === rang ? s.pasEnCours : s.pasAttend;
          return (
            <li key={e.id} className={`${s.pas} ${etat}`}>
              <button type="button" className={s.pastille} disabled={Boolean(cree) || !accessible(k)} onClick={() => setEtape(e.id)}
                aria-current={!cree && k === rang ? 'step' : undefined}>{k + 1}/3</button>
              <span className={s.pasTitre}>{e.titre}</span>
            </li>
          );
        })}
      </ol>

      <div className={s.friseContenu}>
        {/* Restaurant créé : Quid Vinum prépare les accords, puis le QR code s'affiche ici. */}
        {cree && <Preparation restaurantId={cree} />}

        {!cree && etape === 'carte' && (
          <AvecSuite pret={resume.carte?.statut === 'ok'} aller={() => setEtape('menu')}>
            <Depot type="carte" etat={resume.carte} onReponse={surReponse} />
          </AvecSuite>
        )}

        {!cree && etape === 'menu' && (
          <AvecSuite pret={resume.menu?.statut === 'ok'} aller={() => setEtape('restaurant')}>
            <Depot type="menu" etat={resume.menu} onReponse={surReponse} />
          </AvecSuite>
        )}

        {!cree && etape === 'restaurant' && (
          <form action={envoyerCompte} className={s.champs}>
            {/* Deux blocs bien distincts : le restaurant d'abord, puis la personne (sinon on tape son nom de famille dans « Nom du restaurant »). */}
            <fieldset className={s.bloc}>
              <legend className={s.blocTitre}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6" /></svg>
                Votre restaurant
              </legend>
              <div className={s.champ}><label htmlFor="nom">Nom du restaurant</label><input id="nom" name="nom" required autoComplete="organization" placeholder="Ex. Le Comptoir" /></div>
              {/* Logo (facultatif) : il habille l'app de vos clients, qui prend sa couleur (modifiable ensuite dans « Apparence »). */}
              <div className={s.champ}><label htmlFor="logo">Logo du restaurant <span style={{ fontWeight: 400, opacity: .8 }}>(facultatif)</span></label>
                <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" />
                <span style={{ fontSize: 13, opacity: .85 }}>Votre app prendra sa couleur. Vous pourrez le changer plus tard.</span></div>
            </fieldset>
            <fieldset className={s.bloc}>
              <legend className={s.blocTitre}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
                Vous
              </legend>
              <div className={s.champ}><label htmlFor="prenom">Votre prénom</label><input id="prenom" name="prenom" required autoComplete="given-name" placeholder="Ex. Marie" /></div>
              <div className={s.ligne}>
                <div className={s.champ}><label htmlFor="email">Votre e-mail</label><input id="email" name="email" type="email" required autoComplete="email" placeholder="vous@restaurant.be" /></div>
                <div className={s.champ}><label htmlFor="motDePasse">Mot de passe</label><input id="motDePasse" name="motDePasse" type="password" required autoComplete="new-password" placeholder="12 caractères minimum" /></div>
              </div>
            </fieldset>
            <label className={s.cgu}><input type="checkbox" name="cgu" required /><span>J’accepte les <a href="/conditions" target="_blank" rel="noopener">conditions d’utilisation</a></span></label>
            <Erreurs liste={compte.erreurs} />
            <div className={s.pied}>
              <BoutonEnvoi libelle={'C’est parti\u202F!'} enCours="Un instant…" desactive={resume.carte?.statut !== 'ok' || resume.menu?.statut !== 'ok'} />
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
