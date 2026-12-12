// Paiements en ligne : Wave (API Wave Business, en direct) et PayDunya (Orange Money, Wave, Free Money,
// Expresso, Wizall, carte bancaire). Les clés se mettent dans server/.env ; sans clé, le site reste en simulation.
//
// Règle d'or : une commande n'est marquée « payée » qu'après vérification AUPRÈS DE L'OPÉRATEUR
// (jamais sur la seule parole du navigateur), et seulement si le montant payé est exactement le total de la commande.
//
// Docs suivies : https://docs.wave.com/checkout · https://docs.wave.com/webhook
//                https://developers.paydunya.com/doc/FR/http_json
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { HttpError } from './catalog.js';
import { ttc } from './pricing.js';
import { getSettings } from './settings.js';
import { normalizeWhatsapp } from './shop.js';

const env = (k) => String(process.env[k] || '').trim();

export const waveReady = () => Boolean(env('WAVE_API_KEY'));
export const paydunyaReady = () => Boolean(env('PAYDUNYA_MASTER_KEY') && env('PAYDUNYA_PRIVATE_KEY') && env('PAYDUNYA_TOKEN'));
const paydunyaLive = () => env('PAYDUNYA_MODE').toLowerCase() === 'live';
const waveBase = () => env('WAVE_API_BASE') || 'https://api.wave.com';
const paydunyaBase = () => env('PAYDUNYA_API_BASE') || `https://app.paydunya.com/${paydunyaLive() ? 'api' : 'sandbox-api'}/v1`;

/** Moyens de paiement en ligne et opérateur qui les traite. Wave passe en direct si la clé Wave est là, sinon par PayDunya. */
const ONLINE = {
  wave: { label: 'Wave', hint: 'Vous validez le paiement dans l’application Wave.', route: () => (waveReady() ? ['wave'] : paydunyaReady() ? ['paydunya', 'wave-senegal'] : null) },
  orange_money: { label: 'Orange Money', hint: 'Vous validez avec votre code secret Orange Money (ou Max it).', route: () => (paydunyaReady() ? ['paydunya', 'orange-money-senegal'] : null) },
  free_money: { label: 'Free Money', hint: 'Paiement depuis votre compte Free Money.', route: () => (paydunyaReady() ? ['paydunya', 'free-money-senegal'] : null) },
  card: { label: 'Carte bancaire', hint: 'Visa, Mastercard, sur la page sécurisée de PayDunya.', route: () => (paydunyaReady() ? ['paydunya', 'card'] : null) },
};
export const ONLINE_METHODS = Object.keys(ONLINE);

// Paiement direct sur le numéro de la boutique (sans compte marchand) : le client envoie le montant avec Wave ou
// Orange Money, indique l'identifiant de transaction reçu par SMS, et l'administrateur confirme la réception.
// Proposé pour chaque opérateur tant que son API n'est pas branchée.
export const DIRECT = {
  wave_direct: { label: 'Wave', operator: 'wave', how: 'Ouvrez Wave › Envoyer, puis envoyez le montant exact au numéro indiqué.' },
  orange_money_direct: { label: 'Orange Money', operator: 'orange_money', how: 'Composez #144# (ou ouvrez Max it) › Transfert d’argent, puis envoyez le montant exact au numéro indiqué.' },
};
/** Numéro qui reçoit les paiements directs : PAYMENT_NUMBER (.env), sinon le numéro WhatsApp de la boutique. */
export function payNumber() {
  const intl = normalizeWhatsapp(env('PAYMENT_NUMBER') || getSettings().whatsapp);
  const local = intl.startsWith('221') ? intl.slice(3) : intl;
  return { intl, local, display: local.replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4') };
}
export function directInfo(code) {
  const d = DIRECT[code];
  return d ? { label: d.label, how: d.how, number: payNumber().display, name: 'ALYSTORETECH' } : null;
}
export const onlineLabel = (code) => ONLINE[code]?.label;

/** Moyens proposés au client, dans l'ordre d'affichage. */
export function availableMethods() {
  const online = ONLINE_METHODS.filter((c) => ONLINE[c].route()).map((code) => ({ code, label: ONLINE[code].label, hint: ONLINE[code].hint, online: true }));
  const num = payNumber().display;
  const direct = Object.entries(DIRECT)
    .filter(([, d]) => !ONLINE[d.operator].route()) // l'API de l'opérateur, si elle est branchée, passe avant
    .map(([code, d]) => ({ code, label: d.label, hint: `Envoi au ${num} depuis votre téléphone, puis vous indiquez l’identifiant de la transaction.`, direct: true }));
  const offline = [
    { code: 'cod', label: 'Paiement à la livraison', hint: 'En espèces ou par mobile money à la remise du colis.' },
    { code: 'transfer', label: 'Virement bancaire', hint: 'Pour les entreprises : commande préparée à réception.' },
  ];
  return { simulation: false, sandbox: paydunyaReady() && !paydunyaLive() && !waveReady(), methods: [...online, ...direct, ...offline] };
}

export function assertMethodAvailable(code) {
  if (ONLINE[code] && !ONLINE[code].route()) throw new HttpError(400, `Le paiement ${ONLINE[code].label} n’est pas encore activé sur la boutique. Choisissez un autre moyen de paiement.`);
}

// ---------- Appels HTTP aux opérateurs ----------
async function callJson(url, { method = 'GET', headers = {}, body } = {}) {
  let res;
  try {
    res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new HttpError(502, 'Le service de paiement ne répond pas. Réessayez dans un instant.');
  }
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* réponse non JSON */ }
  return { ok: res.ok, status: res.status, data };
}

function waveHeaders(body = '') {
  const h = { Authorization: `Bearer ${env('WAVE_API_KEY')}`, 'Content-Type': 'application/json' };
  // Signature des requêtes, seulement si elle a été activée sur la clé API dans le portail Wave Business.
  if (env('WAVE_SIGNING_SECRET')) {
    const t = Math.floor(Date.now() / 1000);
    h['Wave-Signature'] = `t=${t},v1=${createHmac('sha256', env('WAVE_SIGNING_SECRET')).update(t + body).digest('hex')}`;
  }
  return h;
}

function paydunyaHeaders() {
  return {
    'Content-Type': 'application/json',
    'PAYDUNYA-MASTER-KEY': env('PAYDUNYA_MASTER_KEY'),
    'PAYDUNYA-PRIVATE-KEY': env('PAYDUNYA_PRIVATE_KEY'),
    'PAYDUNYA-TOKEN': env('PAYDUNYA_TOKEN'),
  };
}

/** Adresse publique du site (https en production : Wave refuse les adresses de retour en http). */
function publicUrl(fallback) {
  return (env('PUBLIC_URL') || fallback || '').replace(/\/+$/, '');
}

const rowOf = (orderId) => db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);

/**
 * Ouvre une session de paiement chez l'opérateur et renvoie l'adresse où envoyer le client.
 * `origin` sert d'adresse de retour si PUBLIC_URL n'est pas renseignée.
 */
export async function startPayment(orderId, origin) {
  const o = rowOf(orderId);
  if (!o) throw new HttpError(404, 'Commande introuvable.');
  if (!ONLINE[o.payment_method]) throw new HttpError(400, 'Cette commande ne se paie pas en ligne.');
  if (o.payment_status === 'paid') throw new HttpError(409, 'Cette commande est déjà payée.');
  if (o.status === 'cancelled') throw new HttpError(409, 'Cette commande est annulée.');
  const route = ONLINE[o.payment_method].route();
  if (!route) throw new HttpError(400, `Le paiement ${ONLINE[o.payment_method].label} n’est pas activé sur la boutique.`);
  const site = publicUrl(origin);
  const back = (state) => `${site}/#/confirmation/${encodeURIComponent(o.number)}?paiement=${state}`;
  const [provider, channel] = route;

  let ref, url;
  if (provider === 'wave') {
    const body = JSON.stringify({ amount: String(o.total_ttc), currency: 'XOF', client_reference: o.number, success_url: back('retour'), error_url: back('echec') });
    const r = await callJson(`${waveBase()}/v1/checkout/sessions`, { method: 'POST', headers: waveHeaders(body), body });
    if (!r.ok || !r.data.wave_launch_url) {
      console.warn('Wave : création du paiement refusée', r.status, r.data?.code || '', r.data?.message || '');
      throw new HttpError(502, /https/i.test(JSON.stringify(r.data)) || !site.startsWith('https://')
        ? 'Wave exige une adresse de site en https (PUBLIC_URL). Le paiement Wave sera disponible une fois le site en ligne.'
        : 'Wave n’a pas pu ouvrir le paiement. Réessayez ou choisissez un autre moyen de paiement.');
    }
    ref = r.data.id;
    url = r.data.wave_launch_url;
  } else {
    const items = db.prepare('SELECT name, quantity, unit_price_ht FROM order_items WHERE order_id = ?').all(o.id);
    const body = {
      invoice: {
        total_amount: o.total_ttc,
        description: `Commande ${o.number} — ALYSTORETECH`,
        channels: [channel],
        customer: { name: o.customer_name, email: o.email, phone: String(o.phone || '').replace(/\D/g, '').slice(-9) },
        items: Object.fromEntries(items.map((i, k) => [`item_${k}`, { name: i.name.slice(0, 100), quantity: i.quantity, unit_price: String(ttc(i.unit_price_ht)), total_price: String(ttc(i.unit_price_ht) * i.quantity), description: '' }])),
      },
      store: { name: 'ALYSTORETECH', tagline: 'Ordinateurs, tablettes, iPad et accessoires', website_url: site },
      custom_data: { order_number: o.number },
      actions: { return_url: back('retour'), cancel_url: back('annule'), callback_url: `${site}/api/payments/paydunya/ipn` },
    };
    const r = await callJson(`${paydunyaBase()}/checkout-invoice/create`, { method: 'POST', headers: paydunyaHeaders(), body: JSON.stringify(body) });
    if (r.data.response_code !== '00' || !r.data.token) {
      console.warn('PayDunya : création de la facture refusée', r.status, r.data?.response_code || '', r.data?.response_text || '');
      throw new HttpError(502, 'Le service de paiement n’a pas pu ouvrir le paiement. Réessayez ou choisissez un autre moyen de paiement.');
    }
    ref = r.data.token;
    url = r.data.response_text;
  }
  db.prepare(`UPDATE orders SET payment_provider = ?, payment_ref = ?, payment_status = 'awaiting' WHERE id = ?`).run(provider, ref, o.id);
  return { redirectUrl: url, provider };
}

/** Applique le résultat vérifié auprès de l'opérateur. */
function applyResult(o, { state, amount, txId }) {
  if (o.payment_status === 'paid') return; // déjà payé : on ne revient jamais en arrière
  if (state === 'paid') {
    if (Number(amount) !== Number(o.total_ttc)) {
      console.warn(`Paiement ${o.number} : montant reçu ${amount} ≠ total ${o.total_ttc}. Commande laissée en attente.`);
      db.prepare(`UPDATE orders SET payment_status = 'review' WHERE id = ?`).run(o.id);
      return;
    }
    db.prepare(`UPDATE orders SET payment_status = 'paid', payment_tx = ?, paid_at = datetime('now') WHERE id = ?`).run(txId || '', o.id);
  } else if (state === 'failed') {
    db.prepare(`UPDATE orders SET payment_status = 'failed' WHERE id = ?`).run(o.id);
  }
}

/** Demande à l'opérateur où en est le paiement de la commande, et met la commande à jour. */
export async function refreshPayment(orderId) {
  const o = rowOf(orderId);
  if (!o || !o.payment_ref || o.payment_status === 'paid') return;
  if (o.payment_provider === 'wave' && waveReady()) {
    const r = await callJson(`${waveBase()}/v1/checkout/sessions/${encodeURIComponent(o.payment_ref)}`, { headers: waveHeaders('') });
    if (!r.ok) return;
    const s = r.data;
    if (s.client_reference && s.client_reference !== o.number) return;
    if (s.payment_status === 'succeeded') applyResult(o, { state: 'paid', amount: s.amount, txId: s.transaction_id });
    else if (s.payment_status === 'cancelled' || s.checkout_status === 'expired') applyResult(o, { state: 'failed' });
  } else if (o.payment_provider === 'paydunya' && paydunyaReady()) {
    const r = await callJson(`${paydunyaBase()}/checkout-invoice/confirm/${encodeURIComponent(o.payment_ref)}`, { headers: paydunyaHeaders() });
    if (r.data.response_code !== '00') return;
    const st = String(r.data.status || '').toLowerCase();
    if (st === 'completed') applyResult(o, { state: 'paid', amount: r.data.invoice?.total_amount, txId: r.data.invoice?.token || o.payment_ref });
    else if (st === 'cancelled' || st === 'failed') applyResult(o, { state: 'failed' });
  }
}

const findByRef = (provider, ref) => db.prepare('SELECT * FROM orders WHERE payment_provider = ? AND payment_ref = ?').get(provider, String(ref || ''));

// ---------- Notifications envoyées par les opérateurs ----------

/** Vérifie l'en-tête Wave-Signature (t=…,v1=…) : HMAC-SHA256(secret, t + corps brut), moins de 5 minutes. */
export function verifyWaveSignature(header, rawBody, secret) {
  const parts = String(header || '').split(',');
  const t = parts.find((p) => p.startsWith('t='))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = createHmac('sha256', secret).update(t + rawBody).digest('hex');
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

/** Webhook Wave (checkout.session.completed / payment_failed). Le résultat est revérifié auprès de Wave. */
export async function handleWaveWebhook(rawBody, headers) {
  const secret = env('WAVE_WEBHOOK_SECRET');
  if (!secret) throw new HttpError(503, 'Webhook Wave non configuré.');
  const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const auth = String(headers.authorization || '');
  const okShared = auth === `Bearer ${secret}`; // option « secret partagé » du portail Wave
  if (!okShared && !verifyWaveSignature(headers['wave-signature'], raw, secret)) throw new HttpError(401, 'Signature invalide.');
  let event;
  try { event = JSON.parse(raw); } catch { throw new HttpError(400, 'Corps illisible.'); }
  const session = event?.data || {};
  const o = findByRef('wave', session.id);
  if (o) await refreshPayment(o.id);
}

/** Notification PayDunya (IPN), postée en x-www-form-urlencoded sous la clé « data ». Le hash est le SHA-512 de la clé principale. */
export async function handlePaydunyaIpn(form) {
  if (!paydunyaReady()) throw new HttpError(503, 'PayDunya non configuré.');
  let data = form?.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { /* reste tel quel */ } }
  const expected = createHash('sha512').update(env('PAYDUNYA_MASTER_KEY')).digest('hex');
  const got = String(data?.hash || '');
  if (got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) throw new HttpError(401, 'Notification non authentifiée.');
  const o = findByRef('paydunya', data?.invoice?.token);
  if (o) await refreshPayment(o.id);
}

export const PAYMENT_STATUS_LABELS = {
  declared: 'Paiement déclaré, à vérifier',
  paid: 'Payée',
  paid_test: 'Payée (simulation)',
  pending: 'À encaisser',
  awaiting: 'En attente de paiement',
  failed: 'Paiement échoué ou annulé',
  review: 'Montant à vérifier',
};

/** Le client indique avoir payé par envoi direct : la commande passe « à vérifier » pour l'administrateur. */
export function declareDirectPayment(orderId, { txId, payer }) {
  const o = rowOf(orderId);
  if (!o || !DIRECT[o.payment_method]) throw new HttpError(400, 'Cette commande ne se paie pas par envoi direct.');
  if (o.payment_status === 'paid') throw new HttpError(409, 'Cette commande est déjà payée.');
  if (o.status === 'cancelled') throw new HttpError(409, 'Cette commande est annulée.');
  const ref = String(txId || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (ref.length < 4) throw new HttpError(400, 'Indiquez l’identifiant de la transaction reçu par SMS (au moins 4 caractères).');
  const from = String(payer || '').replace(/[^\d+ ]/g, '').trim().slice(0, 20);
  db.prepare(`UPDATE orders SET payment_status = 'declared', payment_tx = ?, payment_ref = ? WHERE id = ?`).run(ref, from, o.id);
}
