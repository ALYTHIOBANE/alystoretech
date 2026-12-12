// État côté navigateur : session, panier et comparateur (stockés en localStorage).
const read = (k, d) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

/** Montant en francs CFA : 849000 → « 849 000 FCFA ». */
export const money = (amount) =>
  `${Math.round(Number(amount) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
export const euro = money; // ancien nom, conservé

export const session = {
  get token() { return localStorage.getItem('aly_token'); },
  get user() { return read('aly_user', null); },
  set(token, user) { localStorage.setItem('aly_token', token); write('aly_user', user); },
  clear() { localStorage.removeItem('aly_token'); localStorage.removeItem('aly_user'); },
};

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (session.token) headers.authorization = `Bearer ${session.token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session.token) session.clear();
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn());

export const cart = {
  get items() { return read('aly_cart', []); },
  get count() { return this.items.reduce((s, i) => s + i.quantity, 0); },
  key: (i) => `${i.productId}|${[...(i.options || [])].sort().join(',')}`,
  add(productId, quantity = 1, options = []) {
    const items = this.items;
    const k = this.key({ productId, options });
    const found = items.find((i) => this.key(i) === k);
    if (found) found.quantity = Math.min(99, found.quantity + quantity);
    else items.push({ productId, quantity, options });
    write('aly_cart', items);
    emit();
  },
  setQty(index, quantity) {
    const items = this.items;
    if (quantity <= 0) items.splice(index, 1);
    else items[index].quantity = Math.min(99, quantity);
    write('aly_cart', items);
    emit();
  },
  clear() { write('aly_cart', []); emit(); },
  get promo() { return localStorage.getItem('aly_promo') || ''; },
  set promo(v) { localStorage.setItem('aly_promo', v || ''); },
  get shipping() { return localStorage.getItem('aly_ship') || 'dakar'; },
  set shipping(v) { localStorage.setItem('aly_ship', v); },
};

export const compare = {
  get ids() { return read('aly_compare', []); },
  has(id) { return this.ids.includes(id); },
  toggle(id) {
    let ids = this.ids;
    if (ids.includes(id)) ids = ids.filter((x) => x !== id);
    else if (ids.length >= 4) return false;
    else ids.push(id);
    write('aly_compare', ids);
    emit();
    return true;
  },
  clear() { write('aly_compare', []); emit(); },
};
