import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StatusBar as RNStatusBar, Text, View, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  AccountScreen, CartScreen, CatalogScreen, CheckoutScreen, ConfirmationScreen,
  LookupScreen, MachinesScreen, ProductScreen, QuoteScreen, SavScreen,
} from './src/screens';
import { loadShop, loadStoredSession, refreshSession } from './src/api';
import { C, Loading } from './src/ui';

const TABS = [
  { key: 'catalog', label: 'Catalogue', icon: '🏬' },
  { key: 'cart', label: 'Panier', icon: '🛒' },
  { key: 'machines', label: 'Appareils', icon: '💻' },
  { key: 'sav', label: 'SAV', icon: '🛠️' },
  { key: 'account', label: 'Compte', icon: '👤' },
];

const TITLES = {
  catalog: 'ALYSTORETECH',
  product: 'Produit',
  lookup: 'Recherche par code',
  cart: 'Panier',
  checkout: 'Commande',
  confirmation: 'Confirmation',
  quote: 'Devis',
  machines: 'Mes appareils',
  sav: 'Service après-vente',
  account: 'Mon compte',
};

const topInset = Platform.OS === 'android' ? RNStatusBar.currentHeight || 24 : 50;

export default function App() {
  const [stack, setStack] = useState([{ name: 'catalog', params: {} }]);
  const [cart, setCart] = useState({ items: [], promo: '', shipping: 'dakar' });
  const [, setAuthVersion] = useState(0);
  const [ready, setReady] = useState(false);

  // Au lancement : reprend la session enregistrée (immédiat), puis la fait confirmer par le serveur.
  useEffect(() => {
    let alive = true;
    loadStoredSession().then(async (hasSession) => {
      if (!alive) return;
      setReady(true);
      loadShop(); // coordonnées WhatsApp / e-mail (adresse du serveur connue à présent)
      if (!hasSession) return;
      await refreshSession();
      if (alive) setAuthVersion((v) => v + 1);
    });
    return () => { alive = false; };
  }, []);

  const current = stack[stack.length - 1];
  const tabRoot = stack[0].name;

  // Ouvre un écran : un onglet repart de zéro, un autre écran s'empile (replace = remplace l'écran courant).
  const go = (name, params = {}, replace = false) => {
    if (TABS.some((t) => t.key === name)) return setStack([{ name, params }]);
    setStack((s) => (replace ? [...s.slice(0, -1), { name, params }] : [...s, { name, params }]));
  };
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length]);

  const addToCart = (productId, quantity, options) => {
    setCart((c) => {
      const key = (i) => `${i.productId}|${[...i.options].sort().join(',')}`;
      const k = key({ productId, options });
      const items = c.items.map((i) => (key(i) === k ? { ...i, quantity: Math.min(99, i.quantity + quantity) } : i));
      if (!items.some((i) => key(i) === k)) items.push({ productId, quantity, options });
      return { ...c, items };
    });
  };

  const count = cart.items.reduce((n, i) => n + i.quantity, 0);
  const p = current.params;
  const props = { go, cart, setCart, addToCart };

  let screen;
  switch (current.name) {
    case 'catalog': screen = <CatalogScreen {...props} />; break;
    case 'product': screen = <ProductScreen key={p.slug} slug={p.slug} {...props} />; break;
    case 'lookup': screen = <LookupScreen {...props} />; break;
    case 'cart': screen = <CartScreen {...props} />; break;
    case 'checkout': screen = <CheckoutScreen quote={p.quote} {...props} />; break;
    case 'confirmation': screen = <ConfirmationScreen order={p.order} {...props} />; break;
    case 'quote': screen = <QuoteScreen product={p.product} {...props} />; break;
    case 'machines': screen = <MachinesScreen {...props} />; break;
    case 'sav': screen = <SavScreen key={p.orderItemId || 'sav'} orderItemId={p.orderItemId} machineName={p.machineName} {...props} />; break;
    case 'account': screen = <AccountScreen {...props} onAuth={() => setAuthVersion((v) => v + 1)} />; break;
    default: screen = <CatalogScreen {...props} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: C.navy, paddingTop: topInset, paddingBottom: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
        {stack.length > 1 ? (
          <Pressable onPress={back} hitSlop={12} accessibilityLabel="Retour" style={{ marginRight: 12 }}>
            <Text style={{ color: '#fff', fontSize: 26, lineHeight: 28 }}>‹</Text>
          </Pressable>
        ) : (
          <Image source={require('./assets/logo-embleme.jpg')} style={{ width: 58, height: 32, borderRadius: 6, marginRight: 10 }} accessibilityIgnoresInvertColors />
        )}
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{TITLES[current.name]}</Text>
      </View>

      <View style={{ flex: 1 }}>{ready ? screen : <Loading />}</View>

      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, paddingBottom: Platform.OS === 'ios' ? 24 : 8, paddingTop: 6 }}>
        {TABS.map((t) => {
          const active = tabRoot === t.key;
          return (
            <Pressable key={t.key} onPress={() => go(t.key)} style={{ flex: 1, alignItems: 'center' }} accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Text style={{ fontSize: 20 }}>{t.icon}</Text>
              <Text style={{ fontSize: 11, color: active ? C.navy : C.muted, fontWeight: active ? '800' : '500' }}>
                {t.label}{t.key === 'cart' && count ? ` (${count})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
