import { NextResponse } from 'next/server';
import { adresseSite, compteDuLien, ouvrirSession } from '@/lib/comptes/comptes';

/** Lien reçu par e-mail (invitation, mot de passe oublié) : la session s'ouvre, puis la personne choisit son mot de passe. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const brute = url.searchParams.get('suite') ?? '/admin/mot-de-passe';
  const suite = /^\/(admin|pat|club|boutique|producteurs)(\/|$)/.test(brute) ? brute : '/admin/mot-de-passe';
  const site = await adresseSite(suite);
  const compte = await compteDuLien(url.searchParams.get('jeton') ?? '');
  if (!compte) {
    const erreur = 'Ce lien a expiré ou a déjà servi : demandez-en un nouveau (« Mot de passe oublié »).';
    const connexion = suite.startsWith('/pat') ? '/pat/connexion' : /^\/producteurs/.test(suite) ? '/producteurs' : /^\/(club|boutique)/.test(suite) ? '/club' : '/admin/connexion';
    return NextResponse.redirect(new URL(`${connexion}?${new URLSearchParams({ erreur })}`, site));
  }
  await ouvrirSession(compte);
  return NextResponse.redirect(new URL(suite, site));
}
