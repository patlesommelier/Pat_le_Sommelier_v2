// Premier écran : on colle le code d'accès créé dans « Tags et bouteilles » (admin Quid Vinum).
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, Text, TextInput, View } from 'react-native';
import { Acces, enregistrerAcces, listerVins, SERVEUR_PAR_DEFAUT } from './api';
import { C, s } from './style';

export default function Connexion({ surConnexion }: { surConnexion: (a: Acces) => void }) {
  const [code, setCode] = useState('');
  const [serveur, setServeur] = useState(SERVEUR_PAR_DEFAUT);
  const [avance, setAvance] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [attente, setAttente] = useState(false);

  async function valider() {
    const acces = { code: code.trim(), serveur: serveur.trim() || SERVEUR_PAR_DEFAUT };
    if (!acces.code) return setErreur('Collez le code d’accès.');
    setAttente(true); setErreur(null);
    try {
      await listerVins(acces); // vérifie que le code est accepté
      await enregistrerAcces(acces);
      surConnexion(acces);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setAttente(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={[s.page, { justifyContent: 'center', padding: 24 }]}>
      <Text style={[s.titre, { fontSize: 32, color: C.vin }]}>Quid Vinum</Text>
      <Text style={s.sousTitre}>Collez le code d’accès créé dans « Tags et bouteilles », sur quidvinum.com.</Text>
      <TextInput style={s.champ} value={code} onChangeText={setCode} placeholder="qv_…" autoCapitalize="none" autoCorrect={false} secureTextEntry />
      {avance && (
        <TextInput style={s.champ} value={serveur} onChangeText={setServeur} placeholder={SERVEUR_PAR_DEFAUT} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      )}
      {erreur && <Text style={s.erreur}>{erreur}</Text>}
      <Pressable style={s.bouton} onPress={valider} disabled={attente}>
        {attente ? <ActivityIndicator color={C.blanc} /> : <Text style={s.boutonTexte}>Se connecter</Text>}
      </Pressable>
      <View style={{ marginTop: 16 }}>
        <Pressable style={s.boutonDiscret} onPress={() => setAvance(!avance)}>
          <Text style={[s.boutonDiscretTexte, { color: C.doux }]}>{avance ? 'Masquer l’adresse du serveur' : 'Autre serveur'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
