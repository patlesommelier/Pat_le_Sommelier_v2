// Lecture des tags NFC en continu, comme l'app WineMS : une session iOS qui reste ouverte,
// on lit l'UID de chaque tag puis on relance la lecture pour le suivant.
import NfcManager, { NfcTech } from 'react-native-nfc-manager';

let demarre = false;
let actif = false;

export async function nfcDisponible(): Promise<boolean> {
  try {
    if (!demarre) { await NfcManager.start(); demarre = true; }
    return await NfcManager.isSupported();
  } catch {
    return false;
  }
}

/** Lit des tags jusqu'à arreterLecture() ou fermeture de la fenêtre iOS. Chaque UID lu est passé à surTag. */
export async function lireEnContinu(surTag: (uid: string) => void, message: string): Promise<void> {
  if (actif) return;
  actif = true;
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: message, invalidateAfterFirstRead: false, readerModeDelay: 200 });
    while (actif) {
      const tag = await NfcManager.getTag();
      if (tag?.id) surTag(tag.id.toUpperCase());
      if (!actif) break;
      await NfcManager.setAlertMessageIOS('Tag lu. Approchez le suivant.').catch(() => {});
      await NfcManager.restartTechnologyRequestIOS();
    }
  } catch {
    // Fenêtre fermée par l'utilisateur ou délai iOS dépassé : on s'arrête simplement.
  } finally {
    actif = false;
    await NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}

export async function arreterLecture() {
  actif = false;
  await NfcManager.cancelTechnologyRequest().catch(() => {});
}

/** Lit un seul tag et le renvoie (null : fenêtre fermée ou délai dépassé). */
export async function lireUnTag(message: string): Promise<string | null> {
  let lu: string | null = null;
  await lireEnContinu((uid) => { lu = uid; arreterLecture(); }, message);
  return lu;
}
