import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { api, clearSession, euro, frDate, mailLink, saveServer, saveSession, shop, state, waLink } from './api';
import { Btn, C, Card, Empty, ErrorBox, Field, Loading, MachineArt, Pill, s } from './ui';
import { Viewer3D } from './Viewer3D';

const ORDER_TONE = { delivered: 'ok', cancelled: 'err' };
const TICKET_LABEL = { open: 'Ouverte', in_progress: 'En cours', closed: 'Résolue' };

function useLoad(fn, deps) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    setError('');
    return fn().then(setData).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, reload, setData };
}

// Ouvre WhatsApp (application ou site) ou la messagerie ; prévient si rien ne peut l'ouvrir.
const openLink = (url, what) => Linking.openURL(url).catch(() => Alert.alert('Contact', `Impossible d’ouvrir ${what} sur cet appareil.`));

/** Bloc « Nous contacter » : WhatsApp et e-mail, message prérempli. */
function ContactCard({ title = 'Nous contacter', text = 'Une question, une commande, un souci avec un appareil : écrivez-nous.', waText = 'Bonjour ALYSTORETECH, ', mailSubject = 'Contact depuis l’application ALYSTORETECH', mailBody = '' }) {
  return (
    <Card>
      <Text style={[s.h2, { marginTop: 0 }]}>{title}</Text>
      <Text style={[s.muted, { marginBottom: 10 }]}>{text}</Text>
      <Btn title={`💬 WhatsApp · ${shop.whatsappDisplay}`} onPress={() => openLink(waLink(waText), 'WhatsApp')} style={{ backgroundColor: '#25D366', borderBottomColor: '#179a49' }} />
      <Btn kind="ghost" title={`✉️ ${shop.email}`} onPress={() => openLink(mailLink(mailSubject, mailBody), 'la messagerie')} style={{ marginTop: 8 }} />
    </Card>
  );
}

function stockText(p) {
  if (p.quoteOnly) return ['Sur devis', C.ok];
  if (p.stock <= 0) return ['Rupture de stock', C.err];
  if (p.stock <= 2) return [`Plus que ${p.stock} en stock`, C.warn];
  return ['En stock', C.ok];
}

// ---------------- Catalogue ----------------
export function CatalogScreen({ go }) {
  const [q, setQ] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [cat, setCat] = useState('');
  const cats = useLoad(() => api('/categories'), []);
  const list = useLoad(() => {
    const qs = new URLSearchParams();
    if (cat) qs.set('category', cat);
    if (submitted) qs.set('q', submitted);
    return api(`/products?${qs}`);
  }, [cat, submitted]);

  return (
    <FlatList
      data={list.data || []}
      keyExtractor={(p) => String(p.id)}
      contentContainerStyle={{ padding: 16 }}
      refreshing={false}
      onRefresh={list.reload}
      ListHeaderComponent={
        <View>
          {!cat && !submitted ? (
            <View style={{ backgroundColor: C.navy, borderRadius: 16, padding: 14, marginBottom: 14, elevation: 8, shadowColor: C.navy, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 10 } }}>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>Vos appareils, en 3D</Text>
              <Text style={{ color: '#d6ddeb', marginTop: 2 }}>Livraison en 24 h à Dakar · Wave, Orange Money</Text>
              <Viewer3D hero height={190} />
            </View>
          ) : null}
          <Field placeholder="MacBook, iPad, Galaxy Tab…" value={q} onChangeText={setQ} onSubmitEditing={() => setSubmitted(q.trim())} returnKeyType="search" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            {[{ slug: '', name: 'Tout' }, ...(cats.data || [])].map((c) => (
              <Pressable key={c.slug} onPress={() => setCat(c.slug)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, marginRight: 8, backgroundColor: cat === c.slug ? C.navy : '#e6eaf1' }}>
                <Text style={{ color: cat === c.slug ? '#fff' : C.navy, fontWeight: '600' }}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => go('lookup')} style={{ marginBottom: 12 }}>
            <Text style={{ color: C.navy2, fontWeight: '600' }}>📷 Scanner ou saisir le n° de série d’un appareil</Text>
          </Pressable>
          <ErrorBox message={list.error || cats.error} />
          {!list.data && !list.error ? <Loading /> : null}
        </View>
      }
      ListEmptyComponent={list.data ? <Empty text="Aucun produit ne correspond à votre recherche." /> : null}
      renderItem={({ item: p }) => {
        const [label, color] = stockText(p);
        return (
          <Pressable onPress={() => go('product', { slug: p.slug })}>
            <Card style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ width: 96 }}>{p.photo
                ? <Image source={{ uri: `${state.baseUrl}${p.photo}` }} style={{ width: 88, height: 70, borderRadius: 8, backgroundColor: '#fff' }} resizeMode={p.photoGeneric ? 'cover' : 'contain'} accessibilityLabel={p.photoGeneric ? 'Photo d’illustration' : p.name} />
                : <MachineArt category={p.category?.slug} size={84} product={p} />}</View>
              <View style={{ flex: 1 }}>
                <Text style={[s.muted, { fontSize: 12 }]}>{p.brand.toUpperCase()}</Text>
                <Text style={{ fontWeight: '700', color: C.navy }}>{p.name}</Text>
                <Text style={[s.price, { fontSize: 17, marginTop: 4 }]}>{euro(p.priceTtc)} <Text style={[s.muted, { fontSize: 12 }]}>TTC</Text></Text>
                <Text style={{ color, fontWeight: '600', fontSize: 13 }}>{label}</Text>
              </View>
            </Card>
          </Pressable>
        );
      }}
    />
  );
}

export function ProductScreen({ slug, go, addToCart }) {
  const { data: p, error } = useLoad(() => api(`/products/${slug}`), [slug]);
  const [opts, setOpts] = useState([]);
  const [qty, setQty] = useState(1);
  const [show3d, setShow3d] = useState(false); // photo d'abord quand il y en a une, 3D à la demande
  if (error) return <View style={{ padding: 16 }}><ErrorBox message={error} /></View>;
  if (!p) return <Loading />;
  const extra = p.options.filter((o) => opts.includes(o.code)).reduce((a, o) => a + o.price_ttc, 0);
  const [label, color] = stockText(p);
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      {p.photo && !show3d ? (
        <View>
          <Image source={{ uri: `${state.baseUrl}${p.photo}` }} style={{ width: '100%', height: 300, borderRadius: 14, backgroundColor: '#fff' }}
            resizeMode="contain" accessibilityLabel={p.photoGeneric ? `Photo d’illustration : ${p.category?.name || 'produit'}` : p.name} />
          {p.photoGeneric ? <Text style={[s.muted, { fontSize: 12, marginTop: 4 }]}>Photo d’illustration, non contractuelle{p.photoCredit ? ` · ${p.photoCredit}` : ''}</Text> : null}
        </View>
      ) : (
        <Viewer3D key={p.slug} product={p} height={300} />
      )}
      {p.photo ? <Btn small kind="ghost" style={{ marginTop: 8, alignSelf: 'flex-start' }} title={show3d ? '📷 Voir la photo' : '🧊 Voir en 3D'} onPress={() => setShow3d(!show3d)} /> : null}
      <Text style={[s.muted, { marginTop: 12 }]}>{p.brand} · Réf. {p.sku}</Text>
      <Text style={s.h1}>{p.name}</Text>
      <Text style={s.muted}>{p.shortDescription}</Text>
      <Text style={[s.price, { fontSize: 28, marginTop: 10 }]}>{euro(p.priceTtc + extra)} <Text style={[s.muted, { fontSize: 13 }]}>TTC</Text></Text>
      <Text style={{ color, fontWeight: '700', marginBottom: 12 }}>{label}</Text>

      {p.options.length ? (
        <Card>
          <Text style={[s.h2, { marginTop: 0 }]}>Options</Text>
          {p.options.map((o) => (
            <View key={o.code} style={[s.between, { paddingVertical: 6 }]}>
              <Text style={{ flex: 1 }}>{o.name} (+ {euro(o.price_ttc)})</Text>
              <Switch value={opts.includes(o.code)} onValueChange={(v) => setOpts(v ? [...opts, o.code] : opts.filter((c) => c !== o.code))} />
            </View>
          ))}
        </Card>
      ) : null}

      {p.quoteOnly ? (
        <Btn kind="dark" title="Demander un devis" onPress={() => go('quote', { product: p })} />
      ) : (
        <View style={{ gap: 10 }}>
          <View style={[s.row, { gap: 10 }]}>
            <Btn kind="ghost" small title="−" onPress={() => setQty(Math.max(1, qty - 1))} />
            <Text style={{ fontSize: 18, fontWeight: '700', minWidth: 28, textAlign: 'center' }}>{qty}</Text>
            <Btn kind="ghost" small title="+" onPress={() => setQty(Math.min(99, qty + 1))} />
            <Btn style={{ flex: 1 }} title="Ajouter au panier" disabled={p.stock <= 0} onPress={() => { addToCart(p.id, qty, opts); Alert.alert('Panier', `${p.name} ajouté au panier.`); }} />
          </View>
          <Btn kind="ghost" title="Demander un devis" onPress={() => go('quote', { product: p })} />
        </View>
      )}

      <Text style={s.h2}>Caractéristiques techniques</Text>
      <Card>
        {Object.entries(p.specs).map(([k, v]) => (
          <View key={k} style={[s.between, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line }]}>
            <Text style={[s.muted, { flex: 1 }]}>{k}</Text>
            <Text style={{ flex: 1, textAlign: 'right' }}>{v}</Text>
          </View>
        ))}
        <View style={[s.between, { paddingVertical: 6 }]}><Text style={s.muted}>Poids</Text><Text>{p.weightKg} kg</Text></View>
      </Card>
      <Btn kind="ghost" title="📄 Fiche technique et notice" onPress={() => Linking.openURL(`${state.baseUrl}/api/products/${p.slug}/manual`)} />
      <Text style={[s.muted, { marginTop: 12 }]}>Garantie {p.warrantyMonths} mois · rétractation 14 jours.</Text>
      <View style={{ marginTop: 12 }}>
        <ContactCard
          title="Une question sur ce produit ?"
          text="Disponibilité, configuration, paiement : un conseiller vous répond."
          waText={`Bonjour ALYSTORETECH, je suis intéressé(e) par : ${p.name} (réf. ${p.sku}, ${euro(p.priceTtc)}).`}
          mailSubject={`Question : ${p.name} (réf. ${p.sku})`}
          mailBody={`Bonjour,\n\nJ’ai une question sur ce produit : ${p.name} (réf. ${p.sku}).\n\n`}
        />
      </View>
    </ScrollView>
  );
}

// Codes lus par la caméra : QR codes et codes-barres courants des étiquettes de numéro de série.
const SCAN_TYPES = ['qr', 'code128', 'code39', 'datamatrix'];

/**
 * Tire le code d'un QR scanné : le texte tel quel, ou, si le QR contient une adresse web,
 * son paramètre code / sn / serial, à défaut le dernier segment du chemin.
 */
export function codeFromScan(data) {
  const text = String(data || '').trim();
  if (!/^https?:\/\//i.test(text)) return text;
  const decode = (v) => {
    try { return decodeURIComponent(v).trim(); } catch { return v.trim(); }
  };
  const param = text.match(/[?&#](?:code|sn|serial)=([^&#]+)/i);
  if (param) return decode(param[1]);
  const last = text.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].split('/').filter(Boolean).pop();
  return last ? decode(last) : text;
}

export function LookupScreen({ go }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false); // la caméra signale le même code plusieurs fois par seconde

  const search = async (value = code) => {
    const c = value.trim();
    if (!c) return;
    setError('');
    setBusy(true);
    try {
      const p = await api(`/lookup/${encodeURIComponent(c)}`);
      go('product', { slug: p.slug });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const startScan = async () => {
    setError('');
    setCameraError('');
    scanned.current = false;
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r.granted) {
        setCameraError(r.canAskAgain
          ? 'Autorisez l’accès à la caméra pour scanner un code.'
          : 'L’accès à la caméra est refusé. Autorisez-le dans les réglages du téléphone (ALYSTORETECH › Caméra).');
        return;
      }
    }
    setScanning(true);
  };

  const onScanned = ({ data }) => {
    if (scanned.current) return;
    scanned.current = true;
    const value = codeFromScan(data);
    setScanning(false);
    setCode(value);
    search(value);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Retrouver un appareil</Text>
      <Text style={[s.muted, { marginBottom: 12 }]}>Scannez le QR code ou le code-barres de l’étiquette, ou saisissez le numéro de série (sur la facture ou l’étiquette, ex. SN-IPD-11-128-…) ou la référence produit pour ouvrir sa fiche, ses accessoires et ses options.</Text>

      {scanning ? (
        <>
          <View style={{ height: 300, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000', marginBottom: 10 }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: SCAN_TYPES }}
              onBarcodeScanned={onScanned}
              onMountError={(e) => { setScanning(false); setCameraError(`Caméra indisponible : ${e.message}`); }}
            />
            <View style={{ position: 'absolute', top: 40, bottom: 40, left: 40, right: 40, borderWidth: 3, borderColor: C.amber, borderRadius: 12, pointerEvents: 'none' }} />
          </View>
          <Text style={[s.muted, { textAlign: 'center', marginBottom: 8 }]}>Placez le code dans le cadre.</Text>
          <Btn kind="ghost" title="Arrêter le scan" onPress={() => setScanning(false)} />
        </>
      ) : (
        <Btn title="📷 Scanner un code" onPress={startScan} disabled={busy} />
      )}
      <ErrorBox message={cameraError} />
      {cameraError && permission && !permission.canAskAgain && Platform.OS !== 'web' ? (
        <Btn kind="ghost" title="Ouvrir les réglages" onPress={() => Linking.openSettings()} />
      ) : null}

      <Text style={s.h2}>Ou saisissez le code</Text>
      <Field label="Code" autoCapitalize="characters" value={code} onChangeText={setCode} onSubmitEditing={() => search()} />
      <ErrorBox message={error} />
      <Btn title={busy ? 'Recherche…' : 'Rechercher'} onPress={() => search()} disabled={!code.trim() || busy} />
    </ScrollView>
  );
}

// ---------------- Panier et commande ----------------
export function CartScreen({ cart, setCart, go }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!cart.items.length) return setQuote(null);
    api('/cart/quote', { method: 'POST', body: { items: cart.items, promoCode: cart.promo, shippingMethod: cart.shipping } })
      .then((q) => { setQuote(q); setError(''); })
      .catch((e) => setError(e.message));
  }, [cart]);

  if (!cart.items.length) return <View style={{ padding: 16 }}><Empty text="Votre panier est vide."><Btn title="Voir le catalogue" onPress={() => go('catalog')} /></Empty></View>;
  if (error) return <View style={{ padding: 16 }}><ErrorBox message={error} /></View>;
  if (!quote) return <Loading />;

  const setQty = (i, n) => {
    const items = [...cart.items];
    if (n <= 0) items.splice(i, 1);
    else items[i] = { ...items[i], quantity: Math.min(99, n) };
    setCart({ ...cart, items });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      {quote.lines.map((l, i) => (
        <Card key={i}>
          <Text style={{ fontWeight: '700', color: C.navy }}>{l.name}</Text>
          {l.optionNames.length ? <Text style={s.muted}>+ {l.optionNames.join(', ')}</Text> : null}
          <View style={[s.between, { marginTop: 8 }]}>
            <View style={[s.row, { gap: 8 }]}>
              <Btn kind="ghost" small title="−" onPress={() => setQty(i, cart.items[i].quantity - 1)} />
              <Text style={{ fontWeight: '700' }}>{l.quantity}</Text>
              <Btn kind="ghost" small title="+" onPress={() => setQty(i, cart.items[i].quantity + 1)} />
            </View>
            <Text style={{ fontWeight: '800' }}>{euro(l.lineTtc)}</Text>
          </View>
        </Card>
      ))}
      {quote.errors.map((e) => <ErrorBox key={e} message={e} />)}

      <Text style={s.h2}>Livraison</Text>
      {quote.shippingOptions.map((o) => (
        <Pressable key={o.code} onPress={() => setCart({ ...cart, shipping: o.code })}>
          <Card style={o.code === quote.shippingMethod && { borderWidth: 2, borderColor: C.amber }}>
            <View style={s.between}>
              <Text style={{ fontWeight: '700', flex: 1 }}>{o.name}</Text>
              <Text style={{ fontWeight: '700' }}>{o.price_ttc ? euro(o.price_ttc) : 'Gratuit'}</Text>
            </View>
            <Text style={[s.muted, { fontSize: 13 }]}>{o.description}</Text>
          </Card>
        </Pressable>
      ))}

      <Field label="Code promo" autoCapitalize="characters" defaultValue={cart.promo} onEndEditing={(e) => setCart({ ...cart, promo: e.nativeEvent.text.trim() })} />
      {quote.promoRejected ? <ErrorBox message="Ce code promo n’est pas valable." /> : null}

      <Card>
        <View style={s.between}><Text>Sous-total</Text><Text>{euro(quote.subtotalTtc)}</Text></View>
        {quote.discountHt ? <View style={s.between}><Text style={{ color: C.ok }}>Remise {quote.promo.code}</Text><Text style={{ color: C.ok }}>−{euro(quote.discountTtc)}</Text></View> : null}
        <View style={s.between}><Text>Livraison</Text><Text>{quote.shippingTtc ? euro(quote.shippingTtc) : 'Gratuite'}</Text></View>
        <View style={[s.between, { marginTop: 8 }]}><Text style={s.price}>Total TTC</Text><Text style={s.price}>{euro(quote.totalTtc)}</Text></View>
        <Text style={[s.muted, { fontSize: 13 }]}>dont TVA 18 % : {euro(quote.vat)}</Text>
      </Card>
      <Btn title="Passer commande" disabled={quote.errors.length > 0} onPress={() => go('checkout', { quote })} />
    </ScrollView>
  );
}

export function CheckoutScreen({ quote, cart, setCart, go }) {
  const u = state.user || {};
  const [f, setF] = useState({ name: [u.firstName, u.lastName].filter(Boolean).join(' '), email: u.email || '', phone: u.phone || '', address: '', landmark: '', city: 'Dakar' });
  const [pm, setPm] = useState(null); // moyens de paiement proposés par le serveur (Wave, Orange Money… ou simulation)
  const [pay, setPay] = useState('');
  useEffect(() => {
    api('/payment-methods')
      .then((r) => { setPm(r); setPay(r.methods[0]?.code || 'cod'); })
      .catch(() => { setPm({ simulation: true, methods: [{ code: 'cod', label: 'Paiement à la livraison' }] }); setPay('cod'); });
  }, []);
  const [cgv, setCgv] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF({ ...f, [k]: v });

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const order = await api('/orders', { method: 'POST', body: { items: cart.items, promoCode: cart.promo, shippingMethod: cart.shipping, paymentMethod: pay, acceptTerms: cgv, customer: { ...f, address: [f.address, f.landmark].filter((x) => x.trim()).join(' — ') } } });
      setCart({ items: [], promo: '', shipping: cart.shipping });
      // Paiement en ligne : la page de l’opérateur s’ouvre dans le navigateur ou l’application Wave / Orange Money.
      if (order.payment?.redirectUrl) Linking.openURL(order.payment.redirectUrl).catch(() => {});
      go('confirmation', { order }, true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Livraison</Text>
      <Field label="Nom ou raison sociale *" value={f.name} onChangeText={set('name')} autoComplete="name" />
      <Field label="E-mail *" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <Field label="Téléphone * (livreur, Wave, Orange Money)" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="77 123 45 67" />
      <Field label="Adresse ou quartier *" value={f.address} onChangeText={set('address')} placeholder="Ex. : Sacré-Cœur 3, villa 120" />
      <Field label="Point de repère" value={f.landmark} onChangeText={set('landmark')} placeholder="Ex. : près de la pharmacie" />
      <Field label="Ville *" value={f.city} onChangeText={set('city')} />

      <Text style={s.h2}>Paiement</Text>
      {pm?.simulation ? <Text style={[s.muted, { marginBottom: 8 }]}>Paiement en ligne en mode simulation : aucun argent n’est débité.</Text> : null}
      {pm?.sandbox ? <Text style={[s.muted, { marginBottom: 8 }]}>Mode test PayDunya : aucun argent réel n’est débité.</Text> : null}
      {!pm ? <Loading /> : pm.methods.map((m) => (
        <Pressable key={m.code} onPress={() => setPay(m.code)} accessibilityRole="radio" accessibilityState={{ checked: pay === m.code }}>
          <Card style={pay === m.code && { borderWidth: 2, borderColor: C.amber }}>
            <Text style={{ fontWeight: '700' }}>{m.label}</Text>
            {m.hint ? <Text style={[s.muted, { fontSize: 13 }]}>{m.hint}</Text> : null}
          </Card>
        </Pressable>
      ))}

      <View style={[s.between, { marginVertical: 10 }]}>
        <Text style={{ flex: 1 }}>J’accepte les conditions générales de vente *</Text>
        <Switch value={cgv} onValueChange={setCgv} />
      </View>
      <Card>
        <View style={s.between}><Text style={s.price}>Total TTC</Text><Text style={s.price}>{euro(quote.totalTtc)}</Text></View>
      </Card>
      <ErrorBox message={error} />
      <Btn title={busy ? 'Envoi…' : 'Commander et payer'} disabled={busy || !pay} onPress={submit} />
    </ScrollView>
  );
}

/** Paiement par envoi direct (Wave / Orange Money) au numéro de la boutique, puis déclaration de la transaction. */
function DirectPayment({ o, setO }) {
  const d = o.directPayment;
  const [tx, setTx] = useState('');
  const [payer, setPayer] = useState(o.phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const declare = async () => {
    setBusy(true);
    setErr('');
    try { setO(await api(`/orders/${encodeURIComponent(o.number)}/payment/declare`, { method: 'POST', body: { email: o.email, txId: tx, payer } })); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  if (o.paymentStatus === 'declared') {
    return (
      <Card style={{ marginTop: 10 }}>
        <Text>Merci ! Nous vérifions la réception de {euro(o.totalTtc)} (transaction {o.paymentTx}) et nous confirmons votre commande très vite.</Text>
        <Btn style={{ marginTop: 10 }} title="Envoyer la preuve sur WhatsApp" onPress={() => openLink(waLink(`Bonjour ALYSTORETECH, j’ai payé la commande ${o.number} (${euro(o.totalTtc)}) par ${d.label}. Identifiant de transaction : ${o.paymentTx}`), 'WhatsApp')} />
      </Card>
    );
  }
  return (
    <Card style={{ marginTop: 10, borderWidth: 2, borderColor: C.amber }}>
      <Text style={s.h2}>Payez avec {d.label}</Text>
      <Text>Montant exact : <Text style={{ fontWeight: '800', fontSize: 18 }}>{euro(o.totalTtc)}</Text></Text>
      <Text selectable>Numéro {d.label} : <Text style={{ fontWeight: '800', fontSize: 18 }}>{d.number}</Text> ({d.name})</Text>
      <Text selectable>Motif : <Text style={{ fontWeight: '800' }}>{o.number}</Text></Text>
      <Text style={[s.muted, { marginTop: 8 }]}>1. {d.how}{'\n'}2. Validez avec votre code secret : un SMS vous donne l’identifiant de la transaction.{'\n'}3. Indiquez-le ci-dessous.</Text>
      {o.paymentMethod === 'orange_money_direct' ? <Btn kind="ghost" style={{ marginTop: 8 }} title="Composer #144#" onPress={() => openLink('tel:%23144%23', 'le téléphone')} /> : null}
      <Field label="Identifiant de la transaction *" value={tx} onChangeText={setTx} autoCapitalize="characters" placeholder="Ex. : CI251212.1530.A12345" />
      <Field label="Numéro qui a payé" value={payer} onChangeText={setPayer} keyboardType="phone-pad" />
      <ErrorBox message={err} />
      <Btn title={busy ? 'Envoi…' : 'J’ai payé : envoyer l’identifiant'} disabled={busy || tx.trim().length < 4} onPress={declare} />
    </Card>
  );
}

export function ConfirmationScreen({ order: initial, go }) {
  const [o, setO] = useState(initial);
  const [msg, setMsg] = useState(initial.paymentError || '');
  const [busy, setBusy] = useState(false);
  const unpaid = o.onlinePayment && o.paymentStatus !== 'paid';
  const direct = o.directPayment && o.paymentStatus !== 'paid' && o.status !== 'cancelled';
  const body = { email: o.email };
  const check = useCallback(async () => {
    try { setO(await api(`/orders/${encodeURIComponent(o.number)}/payment/check`, { method: 'POST', body })); } catch (e) { setMsg(e.message); }
  }, [o.number]);
  // Au retour de l’application de paiement, on revérifie automatiquement pendant 2 minutes.
  useEffect(() => {
    if (!unpaid) return undefined;
    const t = setInterval(check, 5000);
    const stop = setTimeout(() => clearInterval(t), 120000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [unpaid, check]);
  const payAgain = async () => {
    setBusy(true);
    setMsg('');
    try { const p = await api(`/orders/${encodeURIComponent(o.number)}/pay`, { method: 'POST', body }); Linking.openURL(p.redirectUrl); } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Text style={s.h1}>{direct ? (o.paymentStatus === 'declared' ? '✅ Paiement déclaré' : 'Commande enregistrée') : !unpaid ? '✅ Commande confirmée' : o.paymentStatus === 'failed' ? 'Le paiement n’a pas abouti' : 'Paiement en attente'}</Text>
      <Text>Votre commande <Text style={{ fontWeight: '800' }}>{o.number}</Text> est enregistrée{o.paymentStatus === 'paid' ? ' et payée' : ''}.</Text>
      {unpaid ? (
        <Card style={{ marginTop: 10 }}>
          <Text>{o.paymentStatus === 'failed' ? `Le paiement ${o.paymentLabel} a été annulé ou refusé. Vous pouvez réessayer.` : `Validez le paiement ${o.paymentLabel} dans l’application qui s’est ouverte. La confirmation peut prendre quelques instants.`}</Text>
          <Btn style={{ marginTop: 10 }} title={busy ? 'Ouverture…' : `Payer ${euro(o.totalTtc)} avec ${o.paymentLabel}`} disabled={busy} onPress={payAgain} />
          <Btn kind="ghost" style={{ marginTop: 8 }} title="J’ai payé : vérifier" onPress={check} />
        </Card>
      ) : null}
      {direct ? <DirectPayment o={o} setO={setO} /> : null}
      <ErrorBox message={msg} />
      <OrderCard order={o} />
      <Btn title="Continuer mes achats" onPress={() => go('catalog')} />
      {!state.user ? <Btn kind="ghost" style={{ marginTop: 10 }} title="Créer un compte pour suivre mes appareils" onPress={() => go('account')} /> : null}
    </ScrollView>
  );
}

function OrderCard({ order: o }) {
  return (
    <Card style={{ marginTop: 12 }}>
      <View style={s.between}>
        <Text style={{ fontWeight: '800', color: C.navy }}>{o.number}</Text>
        <Pill text={o.statusLabel} tone={ORDER_TONE[o.status] || 'warn'} />
      </View>
      <Text style={s.muted}>{frDate(o.createdAt)} · {o.shippingLabel}</Text>
      {o.trackingNumber ? <Text>Suivi : {o.trackingNumber}</Text> : null}
      {o.items.map((i) => (
        <Text key={i.id} style={{ marginTop: 4 }}>{i.quantity} × {i.name} — {euro(i.lineTtc)}</Text>
      ))}
      <Text style={{ fontWeight: '800', marginTop: 6 }}>Total {euro(o.totalTtc)} TTC</Text>
    </Card>
  );
}

// ---------------- Devis ----------------
export function QuoteScreen({ product }) {
  const u = state.user || {};
  const [f, setF] = useState({ name: [u.firstName, u.lastName].filter(Boolean).join(' '), company: u.company || '', email: u.email || '', phone: u.phone || '', quantity: '1', message: '' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const submit = async () => {
    setError('');
    try {
      const r = await api('/quotes', { method: 'POST', body: { ...f, productId: product?.id } });
      setMsg(r.message);
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Demande de devis</Text>
      {product ? <Card><Text style={{ fontWeight: '700' }}>{product.name}</Text><Text style={s.muted}>À partir de {euro(product.priceTtc)} TTC</Text></Card> : null}
      <Field label="Nom *" value={f.name} onChangeText={set('name')} />
      <Field label="Entreprise" value={f.company} onChangeText={set('company')} />
      <Field label="E-mail *" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
      <Field label="Téléphone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label="Quantité" value={f.quantity} onChangeText={set('quantity')} keyboardType="number-pad" />
      <Field label="Votre besoin" value={f.message} onChangeText={set('message')} multiline />
      <ErrorBox message={error} />
      {msg ? <Card style={{ backgroundColor: '#e8f5ee' }}><Text style={{ color: C.ok }}>{msg}</Text></Card> : <Btn title="Envoyer ma demande" onPress={submit} />}
    </ScrollView>
  );
}

// ---------------- Espace client ----------------
function NeedLogin({ go, text }) {
  return <View style={{ padding: 16 }}><Empty text={text}><Btn title="Se connecter ou créer un compte" onPress={() => go('account')} /></Empty></View>;
}

export function MachinesScreen({ go }) {
  const { data, error, reload } = useLoad(() => (state.user ? api('/my-machines') : Promise.resolve(null)), []);
  const [qrFor, setQrFor] = useState(null); // appareil dont le QR code est affiché
  if (!state.user) return <NeedLogin go={go} text="Connectez-vous pour retrouver vos appareils, leur numéro de série et leur garantie." />;
  if (error) return <View style={{ padding: 16 }}><ErrorBox message={error} /></View>;
  if (!data) return <Loading />;
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return (
    <FlatList
      data={data}
      keyExtractor={(m) => String(m.orderItemId)}
      contentContainerStyle={{ padding: 16 }}
      refreshing={false}
      onRefresh={reload}
      ListEmptyComponent={<Empty text="Vos appareils achetés apparaîtront ici." />}
      renderItem={({ item: m }) => (
        <Card>
          <Text style={{ fontWeight: '800', color: C.navy }}>{m.name}</Text>
          <Text style={[s.muted, { fontSize: 13 }]}>N° {m.serialNumber} · achetée le {frDate(m.purchasedAt)}</Text>
          <View style={{ marginVertical: 6 }}>
            {m.underWarranty ? <Pill tone="ok" text={`Garantie jusqu’au ${frDate(m.warrantyEnd)}`} /> : <Pill tone="err" text="Hors garantie" />}
          </View>
          <Text style={{ color: m.nextMaintenance <= soon && m.nextMaintenance >= today ? C.warn : C.text }}>
            🔋 Bilan conseillé (batterie, nettoyage) : {frDate(m.nextMaintenance)}{m.nextMaintenance <= soon ? ' (bientôt)' : ''}
          </Text>
          {qrFor === m.orderItemId ? (
            <View style={{ alignItems: 'center', marginTop: 10 }}>
              <Image
                source={{ uri: `${state.baseUrl}/api/qr/${encodeURIComponent(m.serialNumber)}.png` }}
                style={{ width: 180, height: 180 }}
                accessibilityLabel={`QR code du n° de série ${m.serialNumber}`}
              />
              <Text style={[s.muted, { fontSize: 12, textAlign: 'center', marginTop: 4 }]}>Présentez-le en boutique ou au SAV pour retrouver votre appareil.</Text>
            </View>
          ) : null}
          <View style={[s.row, { gap: 8, marginTop: 10, flexWrap: 'wrap' }]}>
            <Btn small kind="ghost" title={qrFor === m.orderItemId ? 'Masquer le QR' : 'QR code'} onPress={() => setQrFor(qrFor === m.orderItemId ? null : m.orderItemId)} />
            <Btn small kind="ghost" title="Fiche" onPress={() => Linking.openURL(`${state.baseUrl}${m.manualUrl}`)} />
            <Btn small kind="ghost" title="Accessoires" onPress={() => go('product', { slug: m.slug })} />
            <Btn small title="Déclarer une panne" onPress={() => go('sav', { orderItemId: m.orderItemId, machineName: m.name })} />
          </View>
        </Card>
      )}
    />
  );
}

export function SavScreen({ go, orderItemId, machineName }) {
  const { data, error, reload } = useLoad(() => (state.user ? api('/tickets') : Promise.resolve(null)), []);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  if (!state.user) return <NeedLogin go={go} text="Connectez-vous pour contacter le service après-vente." />;
  const submit = async () => {
    setFormError('');
    try {
      await api('/tickets', { method: 'POST', body: { orderItemId: orderItemId || null, subject, message } });
      setSubject('');
      setMessage('');
      Alert.alert('SAV', 'Votre demande a été envoyée. Le SAV vous répond ici.');
      reload();
    } catch (e) {
      setFormError(e.message);
    }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Service après-vente</Text>
      <Card>
        <Text style={[s.h2, { marginTop: 0 }]}>Nouvelle demande</Text>
        {machineName ? <Text style={[s.muted, { marginBottom: 8 }]}>Appareil : {machineName}</Text> : null}
        <Field label="Objet *" value={subject} onChangeText={setSubject} />
        <Field label="Décrivez le problème *" value={message} onChangeText={setMessage} multiline />
        <ErrorBox message={formError} />
        <Btn title="Envoyer au SAV" onPress={submit} disabled={!subject.trim() || !message.trim()} />
      </Card>
      <Text style={s.h2}>Mes demandes</Text>
      <ErrorBox message={error} />
      {!data ? <Loading /> : data.length === 0 ? <Text style={s.muted}>Aucune demande pour le moment.</Text> : data.map((t) => (
        <Card key={t.id}>
          <View style={s.between}>
            <Text style={{ fontWeight: '700', flex: 1 }}>{t.subject}</Text>
            <Pill text={TICKET_LABEL[t.status]} tone={t.status === 'closed' ? 'ok' : 'warn'} />
          </View>
          <Text style={[s.muted, { fontSize: 13 }]}>{frDate(t.created_at)}{t.machine_name ? ` · ${t.machine_name}` : ''}</Text>
          <Text style={{ marginTop: 6 }}>{t.message}</Text>
          {t.answer ? <View style={{ backgroundColor: '#e8f5ee', borderRadius: 8, padding: 10, marginTop: 8 }}><Text style={{ color: C.ok }}>Réponse du SAV : {t.answer}</Text></View> : null}
        </Card>
      ))}
    </ScrollView>
  );
}

export function AccountScreen({ go, onAuth }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', firstName: '', lastName: '', company: '' });
  const [error, setError] = useState('');
  const [server, setServer] = useState(state.baseUrl);
  const orders = useLoad(() => (state.user ? api('/orders') : Promise.resolve(null)), [state.user?.id]);
  const set = (k) => (v) => setF({ ...f, [k]: v });

  const submit = async () => {
    setError('');
    try {
      const r = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: f });
      await saveSession(r.token, r.user);
      onAuth();
    } catch (e) {
      setError(e.message);
    }
  };

  const serverBox = (
    <Card>
      <Text style={[s.h2, { marginTop: 0 }]}>Serveur</Text>
      <Field value={server} onChangeText={setServer} autoCapitalize="none" keyboardType="url" />
      <Btn small kind="ghost" title="Enregistrer l’adresse" onPress={async () => { await saveServer(server.trim().replace(/\/$/, '')); Alert.alert('Serveur', `Adresse : ${state.baseUrl}`); }} />
    </Card>
  );

  if (!state.user) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{mode === 'login' ? 'Connexion' : 'Créer un compte'}</Text>
        {mode === 'register' ? (
          <>
            <Field label="Prénom" value={f.firstName} onChangeText={set('firstName')} />
            <Field label="Nom" value={f.lastName} onChangeText={set('lastName')} />
            <Field label="Entreprise (facultatif)" value={f.company} onChangeText={set('company')} />
          </>
        ) : null}
        <Field label="E-mail" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Field label="Mot de passe" value={f.password} onChangeText={set('password')} secureTextEntry autoComplete={mode === 'login' ? 'password' : 'new-password'} />
        <ErrorBox message={error} />
        <Btn title={mode === 'login' ? 'Se connecter' : 'Créer mon compte'} onPress={submit} />
        <Pressable onPress={() => setMode(mode === 'login' ? 'register' : 'login')} style={{ padding: 14, alignItems: 'center' }}>
          <Text style={{ color: C.navy2, fontWeight: '600' }}>{mode === 'login' ? 'Pas encore de compte ? Créer un compte' : 'Déjà un compte ? Se connecter'}</Text>
        </Pressable>
        <ContactCard />
        {serverBox}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Text style={s.h1}>Bonjour {state.user.firstName || state.user.email}</Text>
      <Text style={s.h2}>Mes commandes</Text>
      <ErrorBox message={orders.error} />
      {!orders.data ? <Loading /> : orders.data.length === 0 ? <Text style={s.muted}>Aucune commande.</Text> : orders.data.map((o) => <OrderCard key={o.id} order={o} />)}
      <Btn kind="ghost" style={{ marginVertical: 12 }} title="Demander un devis" onPress={() => go('quote', {})} />
      <ContactCard waText={`Bonjour ALYSTORETECH, ici ${[state.user.firstName, state.user.lastName].filter(Boolean).join(' ') || state.user.email}. `} />
      {serverBox}
      <Btn kind="dark" title="Se déconnecter" onPress={async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); await clearSession(); onAuth(); }} />
    </ScrollView>
  );
}
