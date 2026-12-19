'use client';
// Ma cave : la miniature d'une ligne ouvre un petit panneau. On y voit la photo propre de la ligne (qui remplace l'étiquette
// du vin de la base), avec « Retirer la photo de cette ligne » et « Remplacer » ; et son producteur propre, s'il diffère
// de celui de la base, avec « Reprendre le producteur de la base ».
// Le panneau est hors du formulaire de la cave (enregistrement automatique) : ses boutons appellent directement les actions.
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { VignetteVin } from './VignetteVin';

type Retour = { ok?: string; erreur?: string };

export function PhotoLigneCave({ libelle, url, logo, photoPropre, etiquetteBase, producteurPropre, producteurBase, retirer, remplacer, reprendreProducteur }: {
  libelle: string; url: string | null; logo?: string | null;
  /** Photo propre de la ligne (absente : la ligne montre l'étiquette de la base, ou rien). */
  photoPropre: string | null;
  etiquetteBase: string | null;
  /** Producteur écrit sur la ligne, quand il diffère de celui du vin de la base. */
  producteurPropre: string | null;
  producteurBase: string | null;
  retirer: () => Promise<Retour>;
  remplacer: (f: FormData) => Promise<Retour>;
  reprendreProducteur: () => Promise<Retour>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<Retour>({});
  const agir = (f: () => Promise<Retour>) => demarrer(async () => {
    const r = await f();
    setMessage(r);
    if (r.ok) router.refresh();
  });
  const choisir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const image = e.target.files?.[0];
    if (!image) return;
    const f = new FormData();
    f.set('photo', image);
    e.target.value = '';
    agir(() => remplacer(f));
  };
  return (
    <>
      <button type="button" className="vignette-bouton" onClick={() => { setMessage({}); ref.current?.showModal(); }}
        aria-label={`Photo et producteur : ${libelle}`} title="Photo et producteur de cette ligne">
        <VignetteVin url={url} logo={logo} taille={40} />
      </button>
      <dialog ref={ref} className="superposition" aria-label={`Photo et producteur : ${libelle}`} style={{ width: 'min(440px, calc(100vw - 24px))' }}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="superposition-tete"><h2 style={{ fontSize: 17 }}>{libelle}</h2>
          <button type="button" className="btn fantome petit" onClick={() => ref.current?.close()} aria-label="Fermer">✕</button></div>
        <div className="superposition-corps pile" style={{ gap: 14 }}>
          <section className="pile" style={{ gap: 8 }}>
            <b>Photo de cette ligne</b>
            {photoPropre ? <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoPropre} alt="" style={{ maxWidth: '100%', maxHeight: 260, objectFit: 'contain', alignSelf: 'center', borderRadius: 8 }} />
              <span className="petit discret">{etiquetteBase
                ? 'Elle remplace l’étiquette du vin de la base. Retirée, la ligne reprend cette étiquette.'
                : 'Le vin de la base n’a pas d’étiquette : retirée, la ligne reste sans photo.'}</span>
            </> : <span className="petit discret">{etiquetteBase ? 'Cette ligne montre l’étiquette du vin de la base.' : 'Cette ligne n’a pas de photo.'}</span>}
            <div className="ligne-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
              {photoPropre && <button type="button" className="btn sec petit" disabled={enCours} onClick={() => agir(retirer)}>Retirer la photo de cette ligne</button>}
              <button type="button" className="btn sec petit" disabled={enCours} onClick={() => fichier.current?.click()}>Remplacer</button>
              {/* Sans nom : jamais envoyé avec le formulaire de la cave. */}
              <input ref={fichier} type="file" accept="image/*" hidden onChange={choisir} />
            </div>
          </section>
          {producteurPropre && producteurBase && (
            <section className="pile" style={{ gap: 8 }}>
              <b>Producteur</b>
              <span>Sur cette ligne : <b>{producteurPropre}</b></span>
              <span className="petit discret">Dans la base : {producteurBase}</span>
              <div><button type="button" className="btn sec petit" disabled={enCours} onClick={() => agir(reprendreProducteur)}>Reprendre le producteur de la base</button></div>
            </section>
          )}
          {enCours && <span className="petit discret">Enregistrement…</span>}
          {!enCours && message.ok && <span className="petit" style={{ color: 'var(--vert, #2E7D32)' }}>✓ {message.ok}</span>}
          {!enCours && message.erreur && <span className="petit" style={{ color: 'var(--rouge, #B3261E)' }}>{message.erreur}</span>}
        </div>
      </dialog>
    </>
  );
}
