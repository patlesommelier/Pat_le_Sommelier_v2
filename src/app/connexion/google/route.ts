// « Se connecter avec Google » en mode redirection : après le choix du compte, Google renvoie ici (POST) le jeton signé.
// Ce mode évite la fenêtre surgissante, que Safari sur iPhone bloque ou casse (erreur 400 de Google sur la page de
// consentement). Adresse à déclarer dans la console Google Cloud, « URI de redirection autorisés » : https://lvqnep.com/connexion/google
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { connecterAvecGoogle } from '@/app/club/actions';
import { adresseSite } from '@/lib/comptes/comptes';

const COOKIE_CARTE = 'club_carte';

export async function POST(req: Request) {
  const site = await adresseSite('/club');
  const f = await req.formData().catch(() => null);
  const jeton = String(f?.get('credential') ?? '');
  const store = await cookies();
  // Protection prévue par Google : le jeton anti-falsification du formulaire doit être celui du cookie, quand il est envoyé.
  const csrf = store.get('g_csrf_token')?.value, csrfForm = f?.get('g_csrf_token');
  if (csrf && csrfForm && csrf !== csrfForm) return NextResponse.redirect(new URL('/club?erreur=' + encodeURIComponent('La connexion avec Google a échoué. Réessayez.'), site), 303);
  const n = Number(store.get(COOKIE_CARTE)?.value);
  store.delete(COOKIE_CARTE);
  const r = await connecterAvecGoogle(Number.isInteger(n) && n > 0 ? n : null, jeton);
  return NextResponse.redirect(new URL(r.vers ?? `/club?${new URLSearchParams({ erreur: r.erreur ?? 'La connexion avec Google a échoué.' })}`, site), 303);
}
