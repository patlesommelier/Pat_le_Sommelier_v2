import { StyleSheet } from 'react-native';

export const C = { vin: '#7A1F2B', fond: '#FAF7F2', texte: '#2B2523', doux: '#8A817C', ligne: '#E6DFD6', blanc: '#FFFFFF', vert: '#2E7D4F', orange: '#E3A21A', rouge: '#B3261E' };

export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.fond },
  titre: { fontSize: 24, fontWeight: '700', color: C.texte, marginBottom: 12 },
  sousTitre: { fontSize: 15, color: C.doux, marginBottom: 16 },
  champ: { backgroundColor: C.blanc, borderWidth: 1, borderColor: C.ligne, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: C.texte, marginBottom: 12 },
  bouton: { backgroundColor: C.vin, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  boutonTexte: { color: C.blanc, fontSize: 16, fontWeight: '600' },
  boutonDiscret: { paddingVertical: 12, alignItems: 'center' },
  boutonDiscretTexte: { color: C.vin, fontSize: 15, fontWeight: '600' },
  carte: { backgroundColor: C.blanc, borderRadius: 12, borderWidth: 1, borderColor: C.ligne, padding: 14, marginBottom: 10 },
  erreur: { color: C.rouge, fontSize: 15, marginBottom: 12 },
  pastille: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: C.ligne, backgroundColor: C.blanc, marginRight: 8, marginBottom: 8 },
  pastilleActive: { backgroundColor: C.vin, borderColor: C.vin },
});
