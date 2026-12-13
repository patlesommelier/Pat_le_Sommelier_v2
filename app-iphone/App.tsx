// Quid Vinum (iPhone) : remplace l'app WineMS. Deux onglets : associer des tags NFC aux bouteilles, suivre les frigos.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Acces, accesEnregistre, oublierAcces } from './src/api';
import Connexion from './src/Connexion';
import Associer from './src/Associer';
import Frigos from './src/Frigos';
import { C, s } from './src/style';

type Onglet = 'associer' | 'frigos';

export default function App() {
  const [acces, setAcces] = useState<Acces | null | undefined>(undefined);
  const [onglet, setOnglet] = useState<Onglet>('associer');

  useEffect(() => { accesEnregistre().then(setAcces).catch(() => setAcces(null)); }, []);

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
            {onglet === 'associer' ? <Associer acces={acces} surRefus={codeRefuse} /> : <Frigos acces={acces} surRefus={codeRefuse} />}
          </View>
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.ligne, backgroundColor: C.blanc }}>
            {([['associer', 'Associer'], ['frigos', 'Frigos']] as [Onglet, string][]).map(([o, libelle]) => (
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
