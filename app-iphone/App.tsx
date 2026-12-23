// Quid Vinum (iPhone) : remplace l'app WineMS. Onglets : associer des tags NFC (ou des beacons) aux bouteilles, suivre les frigos,
// rendre des bouteilles à LVQNEP et réinitialiser des tags, alertes.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Acces, accesEnregistre, oublierAcces } from './src/api';
import Connexion from './src/Connexion';
import Associer from './src/Associer';
import Frigos from './src/Frigos';
import Retours from './src/Retours';
import Alertes, { choixEnregistres, inscrire } from './src/Alertes';
import { C, s } from './src/style';

type Onglet = 'associer' | 'frigos' | 'retours' | 'alertes';

export default function App() {
  const [acces, setAcces] = useState<Acces | null | undefined>(undefined);
  const [onglet, setOnglet] = useState<Onglet>('associer');

  useEffect(() => { accesEnregistre().then(setAcces).catch(() => setAcces(null)); }, []);
  // Inscription aux alertes dès la connexion (le jeton de notification peut changer d'un lancement à l'autre).
  useEffect(() => { if (acces) choixEnregistres().then((c) => inscrire(acces, c, true)).catch(() => {}); }, [acces]);

  async function deconnecter() {
    await oublierAcces();
    setAcces(null);
  }
  function codeRefuse() {
    Alert.alert('Code refusé', 'Ce code d’accès n’est plus valable. Collez-en un nouveau.');
    deconnecter();
  }

  if (acces === undefined) return <View style={[s.page, { justifyContent: 'center' }]}><ActivityIndicator color={C.vin} /></View>;

  return (
    <SafeAreaProvider>
    <SafeAreaView style={s.page} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      {!acces ? <Connexion surConnexion={setAcces} /> : (
        <>
          <View style={{ flex: 1 }}>
            {onglet === 'associer' ? <Associer acces={acces} surRefus={codeRefuse} /> : onglet === 'frigos' ? <Frigos acces={acces} surRefus={codeRefuse} />
              : onglet === 'retours' ? <Retours acces={acces} surRefus={codeRefuse} /> : <Alertes acces={acces} />}
          </View>
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.ligne, backgroundColor: C.blanc }}>
            {([['associer', 'Associer'], ['frigos', 'Frigos'], ['retours', 'Retours'], ['alertes', 'Alertes']] as [Onglet, string][]).map(([o, libelle]) => (
              <Pressable key={o} style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }} onPress={() => setOnglet(o)}>
                <Text style={{ fontSize: 16, fontWeight: onglet === o ? '700' : '500', color: onglet === o ? C.vin : C.doux }}>{libelle}</Text>
              </Pressable>
            ))}
            <Pressable style={{ alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 }}
              onPress={() => Alert.alert('Se déconnecter ?', 'Il faudra recoller le code d’accès.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: deconnecter }])}>
              <Text style={{ fontSize: 16, color: C.doux }}>⎋</Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
    </SafeAreaProvider>
  );
}
