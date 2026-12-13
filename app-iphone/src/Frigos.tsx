// Suivi des frigos : état, connexion de la plaque, température et bouteilles présentes. On peut changer l'état.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ActionSheetIOS, Alert, Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Acces, changerCycle, Frigo, listerFrigos } from './api';
import { C, s } from './style';

const CYCLES: [string, string][] = [['En service', C.vert], ['Au dépôt', C.doux], ['En maintenance', C.orange]];
const CONNEXIONS: Record<number, [string, string]> = { 0: ['Connecté', C.vert], 1: ['Déconnecté', C.rouge], 2: ['En erreur', C.rouge] };

const depuis = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function Frigos({ acces, surRefus }: { acces: Acces; surRefus: () => void }) {
  const [frigos, setFrigos] = useState<Frigo[] | null>(null);
  const [releve, setReleve] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);
  const [ouvert, setOuvert] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    try {
      const r = await listerFrigos(acces);
      setFrigos(r.frigos); setReleve(r.releve_le); setErreur(null);
    } catch (e) {
      if ((e as { statut?: number }).statut === 401) return surRefus();
      setErreur((e as Error).message);
    } finally {
      setCharge(false);
    }
  }, [acces]);

  useEffect(() => { charger(); }, [charger]);

  function choisirEtat(f: Frigo) {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: `${f.nom} · ${f.restaurant}`, options: [...CYCLES.map((c) => c[0]), 'Annuler'], cancelButtonIndex: 3 },
      async (i) => {
        if (i > 2 || i === f.cycle) return;
        try {
          await changerCycle(acces, f.id, i as 0 | 1 | 2);
          await charger();
        } catch (e) {
          Alert.alert('État non changé', (e as Error).message);
        }
      },
    );
  }

  if (!frigos && !erreur) return <View style={[s.page, { justifyContent: 'center' }]}><ActivityIndicator color={C.vin} /></View>;

  return (
    <ScrollView style={s.page} contentContainerStyle={{ padding: 16 }} refreshControl={<RefreshControl refreshing={charge} onRefresh={charger} />}>
      <Text style={s.titre}>Frigos</Text>
      {releve && <Text style={s.sousTitre}>Dernier relevé : {depuis(releve)}</Text>}
      {erreur && <Text style={s.erreur}>{erreur}</Text>}
      {frigos?.length === 0 && <Text style={s.sousTitre}>Aucun frigo attribué à un restaurant.</Text>}
      {frigos?.map((f) => {
        const [etat, couleurEtat] = CYCLES[f.cycle] ?? CYCLES[0];
        const [connexion, couleurConnexion] = f.statut == null ? ['Connexion inconnue', C.doux] : (CONNEXIONS[f.statut] ?? CONNEXIONS[2]);
        const deplie = ouvert === f.id;
        return (
          <Pressable key={f.id} style={s.carte} onPress={() => setOuvert(deplie ? null : f.id)}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: C.texte }}>{f.restaurant}</Text>
                <Text style={{ color: C.doux }}>{f.nom}{f.emplacement ? ` · ${f.emplacement}` : ''}</Text>
              </View>
              <Text style={{ fontSize: 22, fontWeight: '700', color: C.vin }}>{f.bouteilles}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
              <Pressable style={[s.pastille, { borderColor: couleurEtat }]} onPress={() => choisirEtat(f)}>
                <Text style={{ color: couleurEtat, fontWeight: '600' }}>{etat} ▾</Text>
              </Pressable>
              <View style={[s.pastille, { borderColor: couleurConnexion }]}>
                <Text style={{ color: couleurConnexion }}>{connexion}{f.statut_depuis ? ` depuis ${depuis(f.statut_depuis)}` : ''}</Text>
              </View>
              {f.temperature != null && <View style={s.pastille}><Text style={{ color: C.texte }}>{f.temperature.toFixed(1)} °C</Text></View>}
              <View style={s.pastille}><Text style={{ color: C.doux }}>{f.source === 'quidvinum' ? 'Suivi Quid Vinum' : 'Suivi WineMS'}</Text></View>
            </View>
            {deplie && (
              <View style={{ marginTop: 8 }}>
                {f.vins.length === 0 && <Text style={{ color: C.doux }}>Frigo vide.</Text>}
                {f.vins.map((v, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.ligne }}>
                    {v.image_url ? <Image source={{ uri: v.image_url }} style={{ width: 28, height: 56, marginRight: 10 }} resizeMode="contain" /> : <View style={{ width: 38 }} />}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.texte, fontWeight: '600' }}>{v.nom}{v.millesime ? ` ${v.millesime}` : ''}</Text>
                      {v.producteur && <Text style={{ color: C.doux, fontSize: 13 }}>{v.producteur}</Text>}
                    </View>
                    <Text style={{ color: C.texte, fontWeight: '600' }}>× {v.bouteilles}</Text>
                  </View>
                ))}
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
