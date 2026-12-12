import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { modelKind } from './models3d';

export const C = {
  navy: '#14213d',
  navy2: '#1f3260',
  amber: '#f2a900',
  bg: '#f5f6f8',
  card: '#ffffff',
  text: '#1d2433',
  muted: '#5d6677',
  line: '#e2e5eb',
  ok: '#1f8a4c',
  warn: '#b26b00',
  err: '#c0392b',
};

const ICONS = { 'ordinateurs-portables': '💻', tablettes: '📱', ipad: '📲', accessoires: '🎧' };
// Un pictogramme par type d’accessoire (même détection que la vue 3D), pour qu’un stylet ne soit pas montré comme une souris.
const ACCESSORY_ICONS = { pencil: '✏️', keyboard: '⌨️', mouse: '🖱️', hub: '🔀', bag: '💼', folio: '📘', charger: '🔌' };

export function MachineArt({ category, size = 120, product }) {
  const icon = (category === 'accessoires' && product && ACCESSORY_ICONS[modelKind(product)]) || ICONS[category] || '⚙️';
  return (
    <View style={[s.art, { height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={{ fontSize: size * 0.45 }}>{icon}</Text>
    </View>
  );
}

export function Btn({ title, onPress, kind = 'primary', disabled, small, style }) {
  const bg = kind === 'primary' ? C.amber : kind === 'dark' ? C.navy : 'transparent';
  const color = kind === 'dark' ? '#fff' : C.navy;
  // Relief : une tranche plus foncée sous le bouton, qui disparaît quand on appuie.
  const edge = kind === 'primary' ? '#c78a00' : kind === 'dark' ? '#060d1c' : 'rgba(20,33,61,0.25)';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : 1, borderBottomWidth: pressed ? 1 : 4, borderBottomColor: edge, transform: [{ translateY: pressed ? 3 : 0 }] },
        kind === 'ghost' && { borderWidth: 1.5, borderColor: C.navy },
        small && { paddingVertical: 7, paddingHorizontal: 12 },
        style,
      ]}
    >
      <Text style={[s.btnText, { color }, small && { fontSize: 14 }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor="#8a94a6" style={[s.input, props.multiline && { height: 110, textAlignVertical: 'top' }]} {...props} />
    </View>
  );
}

export function Card({ children, style }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Pill({ text, tone }) {
  const map = { ok: ['#e8f5ee', C.ok], warn: ['#fff3d6', C.warn], err: ['#fdecea', C.err] };
  const [bg, fg] = map[tone] || ['#eef1f7', C.navy];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 12 }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 40 }}>
      <ActivityIndicator color={C.navy} />
    </View>
  );
}

export function ErrorBox({ message }) {
  if (!message) return null;
  return (
    <View style={s.error}>
      <Text style={{ color: '#8a1f12' }}>{message}</Text>
    </View>
  );
}

export function Empty({ text, children }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 32 }}>
      <Text style={{ color: C.muted, textAlign: 'center', marginBottom: 12 }}>{text}</Text>
      {children}
    </Card>
  );
}

export const s = StyleSheet.create({
  art: { backgroundColor: '#eef1f7', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btn: { borderRadius: 9, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontWeight: '800', fontSize: 15 },
  label: { fontWeight: '600', marginBottom: 5, color: C.text },
  input: { borderWidth: 1, borderColor: '#cfd4dd', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff', fontSize: 16, color: C.text },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, marginBottom: 14, borderTopWidth: 1, borderTopColor: '#ffffff', shadowColor: C.navy, shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  error: { backgroundColor: '#fdecea', borderRadius: 8, padding: 12, marginVertical: 8 },
  h1: { fontSize: 24, fontWeight: '800', color: C.navy, marginBottom: 12 },
  h2: { fontSize: 18, fontWeight: '800', color: C.navy, marginTop: 8, marginBottom: 10 },
  muted: { color: C.muted },
  price: { fontSize: 20, fontWeight: '800', color: C.navy },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
