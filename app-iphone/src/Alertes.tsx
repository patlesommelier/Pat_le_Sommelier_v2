// Alertes : l'iPhone reçoit une notification quand une bouteille est retirée, vendue, ou en cas d'anomalie d'un frigo.
// Les choix sont gardés sur le site (avec le jeton de notification de l'iPhone) et dans l'iPhone.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Acces, alerteEssai, ChoixAlertes, inscrireAlertes } from './api';
import { C, s } from './style';

const CLE_CHOIX = 'qv-alertes';
const PAR_DEFAUT: ChoixAlertes = { retraits: true, ventes: true, anomalies: true };

// Une notification reçue pendant que l'app est ouverte s'affiche quand même.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Demande l'autorisation, puis inscrit l'iPhone auprès du site avec ces choix. Renvoie le jeton, ou un message d'erreur. */
export async function inscrire(acces: Acces, choix: ChoixAlertes, demander: boolean): Promise<{ token?: string; erreur?: string; refuse?: boolean }> {
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && demander) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return { refuse: true, erreur: 'Les notifications sont désactivées pour Quid Vinum.' };
  try {
    const token = (await Notifications.getDevicePushTokenAsync()).data as string;
    await inscrireAlertes(acces, token, choix);
    return { token };
  } catch (e) {
    return { erreur: (e as Error).message };
  }
}

export async function choixEnregistres(): Promise<ChoixAlertes> {
  try { return { ...PAR_DEFAUT, ...JSON.parse((await SecureStore.getItemAsync(CLE_CHOIX)) ?? '{}') }; } catch { return PAR_DEFAUT; }
}

const LIGNES: [keyof ChoixAlertes, string, string][] = [
  ['retraits', 'Bouteille retirée', 'Dès qu’une bouteille quitte un frigo en service.'],
  ['ventes', 'Bouteille vendue', 'Quand une bouteille est sortie depuis 30 minutes.'],
  ['anomalies', 'Anomalies', 'Frigo déconnecté, température anormale, bouteille sortie d’un frigo qui n’est pas en service.'],
];

export default function Alertes({ acces }: { acces: Acces }) {
  const [choix, setChoix] = useState<ChoixAlertes | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null);
  const [refuse, setRefuse] = useState(false);
  const [attente, setAttente] = useState(false);

  async function appliquer(c: ChoixAlertes, demander: boolean) {
    setChoix(c);
    await SecureStore.setItemAsync(CLE_CHOIX, JSON.stringify(c)).catch(() => {});
    const r = await inscrire(acces, c, demander);
    setRefuse(!!r.refuse);
    if (r.token) { setToken(r.token); if (demander) setMessage(null); }
    if (r.erreur) setMessage({ texte: r.erreur, ok: false });
  }

  useEffect(() => { choixEnregistres().then((c) => appliquer(c, true)); }, [acces]);

  async function essai() {
    if (!token) return;
    setAttente(true); setMessage(null);
    try {
      await alerteEssai(acces, token);
      setMessage({ texte: 'Alerte d’essai envoyée : elle doit arriver dans quelques secondes.', ok: true });
    } catch (e) {
      setMessage({ texte: (e as Error).message, ok: false });
    } finally { setAttente(false); }
  }

  if (!choix) return <View style={[s.page, { justifyContent: 'center' }]}><ActivityIndicator color={C.vin} /></View>;
  return (
    <ScrollView style={s.page} contentContainerStyle={{ padding: 16 }}>
      <Text style={s.titre}>Alertes</Text>
      <Text style={s.sousTitre}>Une notification arrive sur cet iPhone, même quand l’app est fermée.</Text>
      {refuse && (
        <View style={[s.carte, { borderColor: C.orange }]}>
          <Text style={{ color: C.texte, marginBottom: 8 }}>Les notifications sont désactivées pour Quid Vinum.</Text>
          <Pressable onPress={() => Linking.openSettings()}><Text style={s.boutonDiscretTexte}>Ouvrir les Réglages</Text></Pressable>
        </View>
      )}
      {LIGNES.map(([cle, titre, detail]) => (
        <View key={cle} style={[s.carte, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: C.texte }}>{titre}</Text>
            <Text style={{ color: C.doux, marginTop: 2 }}>{detail}</Text>
          </View>
          <Switch value={choix[cle]} trackColor={{ true: C.vin }} onValueChange={(v) => appliquer({ ...choix, [cle]: v }, false)} />
        </View>
      ))}
      {message && <Text style={[s.erreur, message.ok && { color: C.vert }]}>{message.texte}</Text>}
      <Pressable style={[s.bouton, (!token || attente) && { opacity: 0.5 }]} disabled={!token || attente} onPress={essai}>
        {attente ? <ActivityIndicator color={C.blanc} /> : <Text style={s.boutonTexte}>Envoyer une alerte d’essai</Text>}
      </Pressable>
    </ScrollView>
  );
}
