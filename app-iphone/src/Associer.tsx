// Associer des tags NFC à un vin du frigo : on choisit le vin et le millésime, puis on scanne les bouteilles une à une.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Acces, associerTags, listerVins, ResultatTag, Vin } from './api';
import { arreterLecture, lireEnContinu, nfcDisponible } from './nfc';
import { C, s } from './style';

const LIBELLES: Record<ResultatTag['statut'], [string, string]> = {
  associe: ['Associé', C.vert],
  deja: ['Déjà associé à ce vin', C.doux],
  'autre-vin': ['Déjà un autre vin', C.orange],
  invalide: ['Tag illisible', C.rouge],
};

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Associer({ acces, surRefus }: { acces: Acces; surRefus: () => void }) {
  const [vins, setVins] = useState<Vin[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [vin, setVin] = useState<Vin | null>(null);
  const [millesime, setMillesime] = useState<number | null>(null);
  const [autreAnnee, setAutreAnnee] = useState('');
  const [resultats, setResultats] = useState<ResultatTag[]>([]);
  const [lecture, setLecture] = useState(false);
  const vus = useRef(new Set<string>());

  useEffect(() => {
    listerVins(acces).then(setVins).catch((e) => { if (e.statut === 401) surRefus(); else setErreur(e.message); });
    return () => { arreterLecture(); };
  }, [acces]);

  const filtres = useMemo(() => {
    const q = sansAccents(recherche.trim());
    return (vins ?? []).filter((v) => !q || sansAccents(`${v.nom} ${v.producteur ?? ''}`).includes(q));
  }, [vins, recherche]);

  const annee = autreAnnee.trim() ? Number(autreAnnee.trim()) : millesime;
  const anneeValide = annee == null || (Number.isInteger(annee) && annee > 1900 && annee < 2100);
  // La ligne du catalogue : celle du millésime choisi s'il en a une, sinon la première.
  const ligne = vin ? (vin.lignes.find((l) => l.millesime === annee) ?? vin.lignes[0]) : null;

  async function envoyer(uid: string, remplacer = false) {
    if (!ligne) return;
    try {
      const [r] = await associerTags(acces, ligne.id, annee ?? null, [uid], remplacer);
      if (r) setResultats((av) => [r, ...av.filter((x) => x.uid !== r.uid)]);
    } catch (e) {
      setResultats((av) => [{ uid, statut: 'invalide', vin: (e as Error).message }, ...av.filter((x) => x.uid !== uid)]);
    }
  }

  async function scanner() {
    if (!(await nfcDisponible())) return Alert.alert('NFC indisponible', 'Cet iPhone ne peut pas lire les tags NFC.');
    vus.current = new Set();
    setLecture(true);
    await lireEnContinu((uid) => {
      if (vus.current.has(uid)) return;
      vus.current.add(uid);
      envoyer(uid);
    }, `Approchez le haut de l’iPhone du tag de la bouteille.`);
    setLecture(false);
  }

  function remplacer(r: ResultatTag) {
    Alert.alert('Remplacer ?', `Ce tag est associé à ${r.ancien ?? 'un autre vin'}. L’associer à ${vin?.nom} ?`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Remplacer', style: 'destructive', onPress: () => envoyer(r.uid, true) },
    ]);
  }

  if (erreur) return <View style={[s.page, { padding: 20 }]}><Text style={s.erreur}>{erreur}</Text></View>;
  if (!vins) return <View style={[s.page, { justifyContent: 'center' }]}><ActivityIndicator color={C.vin} /></View>;

  if (!vin) {
    return (
      <View style={[s.page, { padding: 16 }]}>
        <Text style={s.titre}>Associer des tags</Text>
        <TextInput style={s.champ} value={recherche} onChangeText={setRecherche} placeholder="Chercher un vin ou un producteur" clearButtonMode="while-editing" />
        <FlatList
          data={filtres}
          keyExtractor={(v) => v.cle}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={s.sousTitre}>Aucun vin trouvé.</Text>}
          renderItem={({ item }) => (
            <Pressable style={s.carte} onPress={() => { setVin(item); setMillesime(item.millesimes.at(-1) ?? null); setAutreAnnee(''); setResultats([]); }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: C.texte }}>{item.nom}</Text>
              {item.producteur && <Text style={{ color: C.doux, marginTop: 2 }}>{item.producteur}</Text>}
            </Pressable>
          )}
        />
      </View>
    );
  }

  const associes = resultats.filter((r) => r.statut === 'associe').length;
  return (
    <ScrollView style={s.page} contentContainerStyle={{ padding: 16 }}>
      <Pressable onPress={() => { arreterLecture(); setVin(null); }} style={{ marginBottom: 8 }}>
        <Text style={s.boutonDiscretTexte}>‹ Autre vin</Text>
      </Pressable>
      <Text style={s.titre}>{vin.nom}</Text>
      {vin.producteur && <Text style={s.sousTitre}>{vin.producteur}</Text>}

      <Text style={{ fontWeight: '600', color: C.texte, marginBottom: 8 }}>Millésime</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {[...vin.millesimes].reverse().map((m) => (
          <Pressable key={m} style={[s.pastille, millesime === m && !autreAnnee && s.pastilleActive]} onPress={() => { setMillesime(m); setAutreAnnee(''); }}>
            <Text style={{ color: millesime === m && !autreAnnee ? C.blanc : C.texte }}>{m}</Text>
          </Pressable>
        ))}
        <Pressable style={[s.pastille, millesime == null && !autreAnnee && s.pastilleActive]} onPress={() => { setMillesime(null); setAutreAnnee(''); }}>
          <Text style={{ color: millesime == null && !autreAnnee ? C.blanc : C.texte }}>Sans millésime</Text>
        </Pressable>
      </View>
      <TextInput style={s.champ} value={autreAnnee} onChangeText={setAutreAnnee} placeholder="Autre année" keyboardType="number-pad" maxLength={4} />
      {!anneeValide && <Text style={s.erreur}>Année illisible.</Text>}

      <Pressable style={[s.bouton, (!anneeValide || lecture) && { opacity: 0.5 }]} disabled={!anneeValide || lecture} onPress={scanner}>
        <Text style={s.boutonTexte}>{lecture ? 'Lecture en cours…' : 'Scanner les bouteilles'}</Text>
      </Pressable>

      {resultats.length > 0 && (
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontWeight: '600', color: C.texte, marginBottom: 8 }}>{associes} tag{associes > 1 ? 's' : ''} associé{associes > 1 ? 's' : ''}</Text>
          {resultats.map((r) => {
            const [libelle, couleur] = LIBELLES[r.statut];
            return (
              <View key={r.uid} style={[s.carte, { flexDirection: 'row', alignItems: 'center' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: couleur, fontWeight: '600' }}>{libelle}</Text>
                  <Text style={{ color: C.doux, fontSize: 13 }}>{r.uid}{r.statut === 'autre-vin' && r.ancien ? ` · ${r.ancien}` : ''}{r.statut === 'invalide' && r.vin ? ` · ${r.vin}` : ''}</Text>
                </View>
                {r.statut === 'autre-vin' && (
                  <Pressable onPress={() => remplacer(r)}><Text style={s.boutonDiscretTexte}>Remplacer</Text></Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}
