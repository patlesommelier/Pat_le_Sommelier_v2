'use client';
// Formulaire de contact de la page d'accueil : quatre champs, pas d'inscription. La demande part vers demanderContact.
import { useActionState } from 'react';
import s from './introduction.module.css';
import { demanderContact, type EtatContact } from '@/lib/contact/demande';

const DEPART: EtatContact = { envoye: false, erreur: null };

export function FormulaireContact() {
  const [etat, envoyer, enCours] = useActionState(demanderContact, DEPART);
  const v = etat.valeurs;
  if (etat.envoye) {
    return (
      <div className={s.merci} role="status">
        <b>Merci.</b>
        <span>Votre demande est bien arrivée. Nous vous recontactons rapidement.</span>
      </div>
    );
  }
  return (
    <form action={envoyer} className={s.formulaire} key={etat.erreur ?? 'vide'}>
      <label className={s.champ}><span>Votre nom</span>
        <input name="contact" defaultValue={v?.contact} type="text" autoComplete="name" required maxLength={120} /></label>
      <label className={s.champ}><span>Nom du restaurant</span>
        <input name="restaurant" defaultValue={v?.restaurant} type="text" autoComplete="organization" required maxLength={160} /></label>
      <label className={s.champ}><span>E-mail</span>
        <input name="email" defaultValue={v?.email} type="email" autoComplete="email" inputMode="email" required maxLength={200} /></label>
      <label className={s.champ}><span>Téléphone</span>
        <input name="telephone" defaultValue={v?.telephone} type="tel" autoComplete="tel" inputMode="tel" required maxLength={40} /></label>
      {/* Champ piège : invisible et hors tabulation, seul un robot le remplit. */}
      <label className={s.piege} aria-hidden="true">Site web<input name="site" type="text" tabIndex={-1} autoComplete="off" /></label>
      {etat.erreur && <p className={s.erreur} role="alert">{etat.erreur}</p>}
      <button type="submit" className={s.btn} disabled={enCours}>{enCours ? 'Envoi en cours…' : 'Être recontacté'}</button>
      <p className={s.mention}>Vos coordonnées servent uniquement à vous recontacter.</p>
    </form>
  );
}
