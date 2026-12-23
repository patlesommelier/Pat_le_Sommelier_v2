// Scan des QR codes des beacons Bluetooth (MOKO M1), avec l'appareil photo : chaque nouveau QR code lu est envoyé une fois.
import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { C, s } from './style';

export default function ScannerQr({ surCode, fermer, consigne }: { surCode: (texte: string) => void; fermer: () => void; consigne: string }) {
  const [permission, demander] = useCameraPermissions();
  const vus = useRef(new Set<string>());
  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!permission.granted) {
    return (
      <View style={[s.page, { padding: 20, justifyContent: 'center' }]}>
        <Text style={s.sousTitre}>Quid Vinum a besoin de l’appareil photo pour lire le QR code des beacons.</Text>
        <Pressable style={s.bouton} onPress={demander}><Text style={s.boutonTexte}>Autoriser l’appareil photo</Text></Pressable>
        <Pressable style={s.boutonDiscret} onPress={fermer}><Text style={s.boutonDiscretTexte}>Annuler</Text></Pressable>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (!data || vus.current.has(data)) return;
          vus.current.add(data);
          surCode(data);
        }} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
        <Text style={{ color: C.blanc, textAlign: 'center', marginBottom: 12, fontSize: 15 }}>{consigne}</Text>
        <Pressable style={s.bouton} onPress={fermer}><Text style={s.boutonTexte}>Terminé</Text></Pressable>
      </View>
    </View>
  );
}
