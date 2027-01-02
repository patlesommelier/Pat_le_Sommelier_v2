'use client';
// Formulaire de contact du site de LVQNEP : vigneron ou restaurant, nom, domaine ou restaurant, e-mail, téléphone.
// Même enregistrement que celui de Quid Vinum (demanderContact), avec origine=lvqnep.
import { useActionState, useState } from 'react';
import s from '@/app/lvqnep/site.module.css';
import { demanderContact, type EtatContact } from '@/lib/contact/demande';

const DEPART: EtatContact = { envoye: false, erreur: null };

export function FormulaireContactLvqnep() {
  const [etat, envoyer, enCours] = useActionState(demanderContact, DEPART);
  const v = etat.valeurs;
  const [profil, setProfil] = useState(v?.profil ?? '');
  if (etat.envoye) return (
    <div className={s.merci} role="status"><b>Merci.</b><span>Votre demande est bien arrivée. Nous vous recontactons rapidement.</span></div>);
  return (
    <form action={envoyer} className={s.formulaire} key={etat.erreur ?? 'vide'}>
      <input type="hidden" name="origine" value="lvqnep" />
      <fieldset className={s.profils}>
        <legend>Vous êtes</legend>
        {[['vigneron', 'Vigneron'], ['restaurant', 'Restaurateur']].map(([cle, nom]) => (
          <label key={cle} className={profil === cle ? s.profilChoisi : undefined}>
            <input type="radio" name="profil" value={cle} checked={profil === cle} onChange={() => setProfil(cle)} required />{nom}
          </label>))}
      </fieldset>
      <label className={s.champ}><span>Votre nom</span>
        <input name="contact" defaultValue={v?.contact} type="text" autoComplete="name" required maxLength={120} /></label>
      <label className={s.champ}><span>{profil === 'vigneron' ? 'Nom du domaine' : profil === 'restaurant' ? 'Nom du restaurant' : 'Domaine ou restaurant'}</span>
        <input name="restaurant" defaultValue={v?.restaurant} type="text" autoComplete="organization" required maxLength={160} /></label>
      <label className={s.champ}><span>E-mail</span>
        <input name="email" defaultValue={v?.email} type="email" autoComplete="email" inputMode="email" required maxLength={200} /></label>
      <label className={s.champ}><span>Téléphone</span>
        <input name="telephone" defaultValue={v?.telephone} type="tel" autoComplete="tel" inputMode="tel" required maxLength={40} /></label>
      {/* Champ piège : invisible et hors tabulation, seul un robot le remplit. */}
      <label className={s.piege} aria-hidden="true">Site web<input name="site" type="text" tabIndex={-1} autoComplete="off" /></label>
      {etat.erreur && <p className={s.erreur} role="alert">{etat.erreur}</p>}
      <button type="submit" className={s.bouton} disabled={enCours}>{enCours ? 'Envoi en cours…' : 'Envoyer'}</button>
    </form>
  );
}
