// Retours : rendre une bouteille d'un frigo à LVQNEP (sans facture pour le restaurant, remise dans le stock de LVQNEP), et
// réinitialiser les tags NFC récupérés sur des bouteilles bues, pour les reposer sur de nouvelles bouteilles.
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Acces, BouteilleRendue, rendreBouteille, reinitialiserTags, ResultatReinit } from './api';
import { arreterLecture, lireEnContinu, lireUnTag, nfcDisponible } from './nfc';
import ScannerQr from './ScannerQr';
import { C, s } from './style';

const REINIT: Record<ResultatReinit['statut'], [string, string]> = {
  reinitialise: ['Réinitialisé', C.vert],
  'deja-libre': ['Déjà libre', C.doux],
  'dans-frigo': ['Encore dans un frigo', C.orange],
  'pas-encore-vendue': ['Sortie il y a moins de 30 min', C.orange],
  invalide: ['Tag illisible', C.rouge],
};

const nomBouteille = (b: BouteilleRendue) => `${b.vin}${b.millesime ? ` ${b.millesime}` : ''}`;

export default function Retours({ acces, surRefus }: { acces: Acces; surRefus: () => void }) {
  const [rendues, setRendues] = useState<{ cle: string; texte: string; ok: boolean }[]>([]);
  const [reinit, setReinit] = useState<ResultatReinit[]>([]);
  const [lecture, setLecture] = useState(false);
  const [camera, setCamera] = useState(false);
  const vus = useRef(new Set<string>());

  const erreur = (e: unknown) => { if ((e as { statut?: number }).statut === 401) surRefus(); return (e as Error).message; };

  // Rendre : la bouteille trouvée est montrée, puis confirmée.
  async function rendre(cible: { tag?: string; qr?: string }) {
    const cle = cible.tag ?? cible.qr ?? '';
    try {
      const { bouteille: b } = await rendreBouteille(acces, cible, false);
      Alert.alert('Rendre à LVQNEP ?', `${nomBouteille(b)}\n${b.restaurant} · ${b.frigo}${b.sortie ? '\n(déjà sortie du frigo)' : ''}\n\nElle quitte le frigo sans être facturée au restaurant et revient dans le stock de LVQNEP.`, [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Rendre à LVQNEP', onPress: async () => {
          try {
            await rendreBouteille(acces, cible, true);
            setRendues((av) => [{ cle: `${cle}-${Date.now()}`, texte: `${nomBouteille(b)} · ${b.restaurant}`, ok: true }, ...av]);
          } catch (e) { setRendues((av) => [{ cle: `${cle}-${Date.now()}`, texte: erreur(e), ok: false }, ...av]); }
        } },
      ]);
    } catch (e) {
      setRendues((av) => [{ cle: `${cle}-${Date.now()}`, texte: erreur(e), ok: false }, ...av]);
    }
  }

  async function rendreParTag() {
    if (!(await nfcDisponible())) return Alert.alert('NFC indisponible', 'Cet iPhone ne peut pas lire les tags NFC.');
    const uid = await lireUnTag('Approchez le haut de l’iPhone du tag de la bouteille à rendre.');
    if (uid) rendre({ tag: uid });
  }

  async function reinitialiser() {
    if (!(await nfcDisponible())) return Alert.alert('NFC indisponible', 'Cet iPhone ne peut pas lire les tags NFC.');
    vus.current = new Set();
    setLecture(true);
    await lireEnContinu((uid) => {
      if (vus.current.has(uid)) return;
      vus.current.add(uid);
      reinitialiserTags(acces, [uid])
        .then(([r]) => { if (r) setReinit((av) => [r, ...av.filter((x) => x.uid !== r.uid)]); })
        .catch((e) => setReinit((av) => [{ uid, statut: 'invalide', vin: erreur(e) }, ...av.filter((x) => x.uid !== uid)]));
    }, 'Approchez les tags récupérés, l’un après l’autre.');
    setLecture(false);
  }

  if (camera) {
    return <ScannerQr consigne="Visez le QR code du beacon de la bouteille à rendre." fermer={() => setCamera(false)}
      surCode={(qr) => { setCamera(false); rendre({ qr }); }} />;
  }

  const n = reinit.filter((r) => r.statut === 'reinitialise').length;
  return (
    <ScrollView style={s.page} contentContainerStyle={{ padding: 16 }}>
      <Text style={s.titre}>Rendre à LVQNEP</Text>
      <Text style={s.sousTitre}>Une bouteille reprise dans un frigo : elle n’est pas facturée au restaurant et revient dans le stock de LVQNEP.</Text>
      <Pressable style={s.bouton} onPress={rendreParTag}><Text style={s.boutonTexte}>Scanner le tag NFC de la bouteille</Text></Pressable>
      <Pressable style={s.boutonDiscret} onPress={() => { arreterLecture(); setCamera(true); }}><Text style={s.boutonDiscretTexte}>Bouteille à beacon : scanner son QR code</Text></Pressable>
      {rendues.map((r) => (
        <View key={r.cle} style={s.carte}>
          <Text style={{ color: r.ok ? C.vert : C.rouge, fontWeight: '600' }}>{r.ok ? 'Rendue à LVQNEP' : 'Non rendue'}</Text>
          <Text style={{ color: C.doux, fontSize: 13 }}>{r.texte}</Text>
        </View>
      ))}

      <Text style={[s.titre, { marginTop: 28 }]}>Réinitialiser des tags</Text>
      <Text style={s.sousTitre}>Les tags récupérés sur des bouteilles bues : ils n’ont plus de vin associé et peuvent servir pour une nouvelle bouteille.</Text>
      <Pressable style={[s.bouton, lecture && { opacity: 0.5 }]} disabled={lecture} onPress={reinitialiser}>
        <Text style={s.boutonTexte}>{lecture ? 'Lecture en cours…' : 'Scanner les tags à réinitialiser'}</Text>
      </Pressable>
      {reinit.length > 0 && <Text style={{ fontWeight: '600', color: C.texte, marginVertical: 8 }}>{n} tag{n > 1 ? 's' : ''} réinitialisé{n > 1 ? 's' : ''}</Text>}
      {reinit.map((r) => {
        const [libelle, couleur] = REINIT[r.statut];
        return (
          <View key={r.uid} style={s.carte}>
            <Text style={{ color: couleur, fontWeight: '600' }}>{libelle}</Text>
            <Text style={{ color: C.doux, fontSize: 13 }}>{r.uid}{r.vin ? ` · ${r.vin}` : ''}{r.frigo ? ` · ${r.frigo}` : ''}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}
