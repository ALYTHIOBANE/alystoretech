import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { DEFAULT_API_URL } from './config';

// En développement (Expo Go), le PC qui sert l’application est aussi celui du serveur :
// on reprend son adresse (Wi-Fi ou émulateur) avec le port 4000, pour ne rien avoir à régler.
function devServerUrl() {
  if (!__DEV__ || Platform.OS === 'web') return null;
  const host = (Constants.expoConfig?.hostUri || '').split(':')[0];
  return host ? `http://${host}:4000` : null;
}

// État de session. Il est enregistré sur le téléphone (trousseau iOS / Keystore Android)
// pour rester connecté après la fermeture de l'application.
export const state = { baseUrl: devServerUrl() || DEFAULT_API_URL, token: null, user: null };

const SESSION_KEY = 'alystoretech.session';
const SERVER_KEY = 'alystoretech.server';

// expo-secure-store n'existe pas dans le navigateur : l'aperçu web utilise localStorage.
const storage = Platform.OS === 'web'
  ? {
      get: async (k) => globalThis.localStorage?.getItem(k) ?? null,
      set: async (k, v) => globalThis.localStorage?.setItem(k, v),
      remove: async (k) => globalThis.localStorage?.removeItem(k),
    }
  : {
      get: (k) => SecureStore.getItemAsync(k),
      set: (k, v) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
      remove: (k) => SecureStore.deleteItemAsync(k),
    };

/** Connexion réussie : garde le jeton en mémoire et sur le téléphone. */
export async function saveSession(token, user) {
  state.token = token;
  state.user = user;
  await storage.set(SESSION_KEY, JSON.stringify({ token, user })).catch(() => {});
}

/** Déconnexion ou jeton refusé : oublie la session partout. */
export async function clearSession() {
  state.token = null;
  state.user = null;
  await storage.remove(SESSION_KEY).catch(() => {});
}

/** Change l'adresse du serveur et la mémorise. */
export async function saveServer(url) {
  state.baseUrl = url;
  await storage.set(SERVER_KEY, url).catch(() => {});
}

/** Au lancement : relit l'adresse du serveur et la session enregistrées, sans passer par le réseau. */
export async function loadStoredSession() {
  try {
    const url = await storage.get(SERVER_KEY);
    if (url) state.baseUrl = url;
    const raw = await storage.get(SESSION_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved?.token) {
      state.token = saved.token;
      state.user = saved.user || null;
    }
  } catch {
    // Données illisibles : on repart déconnecté.
  }
  return Boolean(state.token);
}

/** Vérifie la session auprès du serveur : jeton expiré → déconnexion ; serveur injoignable → on garde la session. */
export async function refreshSession() {
  if (!state.token) return;
  try {
    const user = await api('/auth/me');
    await saveSession(state.token, user);
  } catch {
    // Sur une réponse 401, api() a déjà effacé la session.
  }
}

// Coordonnées de la boutique (WhatsApp, e-mail) : lues sur le serveur au lancement, valeurs de secours sinon.
export const shop = { whatsapp: '221773533798', whatsappDisplay: '+221 77 353 37 98', email: 'alythiobane2000@gmail.com', city: 'Dakar, Sénégal' };
export async function loadShop() {
  try {
    Object.assign(shop, await api('/shop'));
  } catch {
    // Serveur injoignable : on garde les valeurs par défaut.
  }
}
export const waLink = (text = '') => `https://wa.me/${shop.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const mailLink = (subject = '', body = '') =>
  `mailto:${shop.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;

export const euro = (cents) =>
  `${Math.round(Number(cents) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`; // montants en francs CFA

export const frDate = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  let res;
  try {
    res = await fetch(`${state.baseUrl}/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error(`Serveur injoignable (${state.baseUrl}). Vérifiez l’adresse dans Compte › Serveur et que le téléphone est sur le même Wi-Fi que le PC.`);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token) await clearSession();
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}
