import { randomBytes } from 'node:crypto';
import { db, tx } from './db.js';
import { assertMethodAvailable, PAYMENT_STATUS_LABELS, ONLINE_METHODS, directInfo } from './payments.js';
import { ttc, unitPriceHt, shippingHt, shippingQuotes, SHIPPING_METHODS, DEFAULT_SHIPPING, VAT_RATE, CURRENCY, r2 } from './pricing.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Photo à afficher : la première photo du produit, sinon celle de sa catégorie (générique). */
function photoOf(p) {
  const own = JSON.parse(p.images || '[]')[0];
  if (own) return { photo: `/uploads/${own.file}`, photoGeneric: false, photoCredit: '' };
  if (p.category_image) return { photo: `/uploads/${p.category_image}`, photoGeneric: true, photoCredit: p.category_image_credit || '' };
  return { photo: null, photoGeneric: false, photoCredit: '' };
}

export function productOut(p) {
  if (!p) return null;
  const options = JSON.parse(p.options || '[]').map((o) => ({ ...o, price_ttc: ttc(o.price_ht) }));
  return {
    id: p.id,
    slug: p.slug,
    sku: p.sku,
    name: p.name,
    brand: p.brand,
    category: p.category_slug ? { slug: p.category_slug, name: p.category_name } : null,
    categoryId: p.category_id,
    shortDescription: p.short_description,
    description: p.description,
    priceHt: p.price_ht,
    priceTtc: ttc(p.price_ht),
    stock: p.stock,
    weightKg: p.weight_kg,
    specs: JSON.parse(p.specs || '{}'),
    options,
    maintenanceMonths: p.maintenance_months,
    warrantyMonths: p.warranty_months,
    quoteOnly: !!p.quote_only,
    featured: !!p.featured,
    active: !!p.active,
    modelColor: p.model_color || '',
    // Photos réelles du produit ; à défaut, photo d’illustration de sa catégorie (signalée comme non contractuelle)
    images: JSON.parse(p.images || '[]').map((i) => ({ url: `/uploads/${i.file}`, file: i.file })),
    ...photoOf(p),
    currency: CURRENCY,
  };
}

const PRODUCT_SELECT = `SELECT p.*, c.slug AS category_slug, c.name AS category_name, c.image AS category_image, c.image_credit AS category_image_credit
  FROM products p LEFT JOIN categories c ON c.id = p.category_id`;

export function listProducts({ q, category, min, max, sort, featured, includeInactive } = {}) {
  const where = [];
  const params = [];
  if (!includeInactive) where.push('p.active = 1');
  if (category) {
    where.push('c.slug = ?');
    params.push(category);
  }
  if (featured) where.push('p.featured = 1');
  if (min) {
    where.push('ROUND(p.price_ht * ?) >= ?');
    params.push(1 + VAT_RATE, Number(min));
  }
  if (max) {
    where.push('ROUND(p.price_ht * ?) <= ?');
    params.push(1 + VAT_RATE, Number(max));
  }
  if (q) {
    // Recherche tolérante : chaque mot doit apparaître dans le nom, la marque, la référence ou la description.
    for (const word of String(q).toLowerCase().split(/\s+/).filter(Boolean)) {
      where.push(`(lower(p.name) LIKE ? OR lower(p.brand) LIKE ? OR lower(p.sku) LIKE ? OR lower(p.short_description) LIKE ? OR lower(c.name) LIKE ?)`);
      const like = `%${word}%`;
      params.push(like, like, like, like, like);
    }
  }
  const order = {
    price_asc: 'p.price_ht ASC',
    price_desc: 'p.price_ht DESC',
    name: 'p.name ASC',
    newest: 'p.created_at DESC, p.id DESC',
  }[sort] || 'p.featured DESC, p.name ASC';
  const sql = `${PRODUCT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`;
  return db.prepare(sql).all(...params).map(productOut);
}

export function getProduct(slugOrId) {
  const row = /^\d+$/.test(String(slugOrId))
    ? db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(Number(slugOrId))
    : db.prepare(`${PRODUCT_SELECT} WHERE p.slug = ?`).get(String(slugOrId));
  return productOut(row);
}

export function listCategories() {
  return db
    .prepare(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) AS count
              FROM categories c ORDER BY c.name`)
    .all()
    .map((c) => ({ ...c, imageUrl: c.image ? `/uploads/${c.image}` : null }));
}

function findPromo(code) {
  if (!code) return null;
  const promo = db.prepare('SELECT * FROM promo_codes WHERE code = ? AND active = 1').get(String(code).trim().toUpperCase());
  if (!promo) return null;
  if (promo.valid_until && promo.valid_until < new Date().toISOString().slice(0, 10)) return null;
  return promo;
}

/**
 * Calcule le panier : lignes, remise, livraison et totaux.
 * items = [{ productId, quantity, options: [codes] }]
 */
export function priceCart(items, { promoCode, shippingMethod } = {}) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Le panier est vide.');
  const lines = [];
  const errors = [];
  for (const item of items) {
    const row = db
      .prepare('SELECT p.*, c.slug AS category_slug, c.image AS category_image, c.image_credit AS category_image_credit FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.active = 1')
      .get(Number(item.productId));
    if (!row) {
      errors.push(`Produit ${item.productId} introuvable.`);
      continue;
    }
    const quantity = Math.max(1, Math.min(99, parseInt(item.quantity, 10) || 1));
    const validCodes = JSON.parse(row.options || '[]').map((o) => o.code);
    const options = (item.options || []).filter((c) => validCodes.includes(c));
    if (row.quote_only) errors.push(`« ${row.name} » est vendu sur devis uniquement.`);
    else if (row.stock < quantity) errors.push(`Stock insuffisant pour « ${row.name} » (${row.stock} disponible${row.stock > 1 ? 's' : ''}).`);
    const unit = unitPriceHt(row, options);
    lines.push({
      productId: row.id,
      slug: row.slug,
      categorySlug: row.category_slug,
      photo: photoOf(row).photo,
      name: row.name,
      sku: row.sku,
      quantity,
      options,
      optionNames: JSON.parse(row.options || '[]').filter((o) => options.includes(o.code)).map((o) => o.name),
      unitPriceHt: unit,
      unitPriceTtc: ttc(unit),
      lineHt: r2(unit * quantity),
      lineTtc: ttc(unit * quantity),
      weightKg: row.weight_kg * quantity,
      stock: row.stock,
      quoteOnly: !!row.quote_only,
    });
  }
  const subtotalHt = r2(lines.reduce((s, l) => s + l.lineHt, 0));
  const promo = findPromo(promoCode);
  const discountHt = promo ? r2((subtotalHt * promo.percent) / 100) : 0;
  const goodsHt = r2(subtotalHt - discountHt);
  const weight = lines.reduce((s, l) => s + l.weightKg, 0);
  const shippingOptions = shippingQuotes(weight, ttc(goodsHt));
  const method = SHIPPING_METHODS.find((m) => m.code === shippingMethod) ? shippingMethod : DEFAULT_SHIPPING;
  const shipping = shippingHt(method, weight, ttc(goodsHt));
  const totalHt = r2(goodsHt + shipping);
  const totalTtc = ttc(totalHt);
  return {
    lines,
    errors,
    promo: promo ? { code: promo.code, percent: promo.percent } : null,
    promoRejected: !!promoCode && !promo,
    subtotalHt,
    subtotalTtc: ttc(subtotalHt),
    discountHt,
    discountTtc: ttc(discountHt),
    shippingMethod: method,
    shippingOptions,
    shippingHt: shipping,
    shippingTtc: ttc(shipping),
    totalHt,
    vat: r2(totalTtc - totalHt),
    totalTtc,
    weightKg: weight,
  };
}

// Moyens de paiement au Sénégal. Les « _test » servent tant qu’aucune clé Wave / PayDunya n’est renseignée (simulation).
// Les paiements en ligne réels démarrent « awaiting » et passent « paid » après vérification auprès de l’opérateur (payments.js).
export const PAYMENT_METHODS = {
  wave: { label: 'Wave', status: 'awaiting' },
  orange_money: { label: 'Orange Money', status: 'awaiting' },
  free_money: { label: 'Free Money', status: 'awaiting' },
  card: { label: 'Carte bancaire', status: 'awaiting' },
  wave_direct: { label: 'Wave (envoi direct)', status: 'awaiting' },
  orange_money_direct: { label: 'Orange Money (envoi direct)', status: 'awaiting' },
  wave_test: { label: 'Wave (test)', status: 'paid_test' },
  orange_money_test: { label: 'Orange Money (test)', status: 'paid_test' },
  card_test: { label: 'Carte bancaire Visa / Mastercard (test)', status: 'paid_test' },
  cod: { label: 'Paiement à la livraison', status: 'pending' },
  transfer: { label: 'Virement bancaire', status: 'pending' },
};

function required(obj, fields) {
  const missing = fields.filter((f) => !String(obj?.[f] ?? '').trim());
  if (missing.length) throw new HttpError(400, `Champs manquants : ${missing.join(', ')}.`);
}

export function createOrder({ items, customer, shippingMethod, paymentMethod, promoCode, acceptTerms }, user) {
  required(customer, ['name', 'email', 'phone', 'address', 'city']);
  if (String(customer.phone).replace(/\D/g, '').length < 9) throw new HttpError(400, 'Numéro de téléphone invalide.');
  customer.postalCode = customer.postalCode || '';
  if (!/^\S+@\S+\.\S+$/.test(customer.email)) throw new HttpError(400, 'Adresse e-mail invalide.');
  if (!acceptTerms) throw new HttpError(400, 'Vous devez accepter les conditions générales de vente.');
  const payment = PAYMENT_METHODS[paymentMethod];
  if (!payment) throw new HttpError(400, 'Moyen de paiement inconnu.');
  assertMethodAvailable(paymentMethod);

  return tx(() => {
    const cart = priceCart(items, { promoCode, shippingMethod });
    if (cart.errors.length) throw new HttpError(409, cart.errors.join(' '));
    const year = new Date().getFullYear();
    const count = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE number LIKE ?").get(`ALY-${year}-%`).n;
    const number = `ALY-${year}-${String(count + 1).padStart(5, '0')}`;
    const res = db
      .prepare(`INSERT INTO orders (number, user_id, email, customer_name, phone, address, postal_code, city,
        shipping_method, shipping_ht, subtotal_ht, discount_ht, promo_code, total_ht, vat, total_ttc, payment_method, payment_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        number, user?.id ?? null, customer.email.trim().toLowerCase(), customer.name.trim(), customer.phone || '',
        customer.address.trim(), String(customer.postalCode).trim(), customer.city.trim(), cart.shippingMethod, cart.shippingHt,
        cart.subtotalHt, cart.discountHt, cart.promo?.code || '', cart.totalHt, cart.vat, cart.totalTtc,
        paymentMethod, payment.status
      );
    const orderId = Number(res.lastInsertRowid);
    const insItem = db.prepare(`INSERT INTO order_items (order_id, product_id, name, unit_price_ht, quantity, options, serial_number)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const decStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?');
    for (const l of cart.lines) {
      const serial = `SN-${l.sku}-${randomBytes(3).toString('hex').toUpperCase()}`;
      insItem.run(orderId, l.productId, l.name, l.unitPriceHt, l.quantity, JSON.stringify(l.optionNames), serial);
      const r = decStock.run(l.quantity, l.productId, l.quantity);
      if (r.changes === 0) throw new HttpError(409, `Stock insuffisant pour « ${l.name} ».`);
    }
    return getOrder(orderId);
  });
}

const STATUS_LABELS = {
  confirmed: 'Confirmée',
  preparing: 'En préparation',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

export function orderOut(o, items = []) {
  const method = SHIPPING_METHODS.find((m) => m.code === o.shipping_method);
  return {
    id: o.id,
    number: o.number,
    userId: o.user_id,
    email: o.email,
    customerName: o.customer_name,
    phone: o.phone,
    address: o.address,
    postalCode: o.postal_code,
    city: o.city,
    shippingMethod: o.shipping_method,
    shippingLabel: method?.name || o.shipping_method,
    shippingTtc: ttc(o.shipping_ht),
    subtotalTtc: ttc(o.subtotal_ht),
    discountTtc: ttc(o.discount_ht),
    promoCode: o.promo_code,
    totalHt: o.total_ht,
    vat: o.vat,
    totalTtc: o.total_ttc,
    paymentMethod: o.payment_method,
    paymentLabel: PAYMENT_METHODS[o.payment_method]?.label || o.payment_method,
    paymentStatus: o.payment_status,
    paymentStatusLabel: PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
    paidAt: o.paid_at || null,
    onlinePayment: ONLINE_METHODS.includes(o.payment_method),
    directPayment: directInfo(o.payment_method),
    paymentTx: o.payment_tx || '',
    status: o.status,
    statusLabel: STATUS_LABELS[o.status] || o.status,
    trackingNumber: o.tracking_number,
    createdAt: o.created_at,
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      slug: i.slug,
      name: i.name,
      quantity: i.quantity,
      options: JSON.parse(i.options || '[]'),
      unitPriceTtc: ttc(i.unit_price_ht),
      lineTtc: ttc(i.unit_price_ht * i.quantity),
      serialNumber: i.serial_number,
    })),
  };
}

export function getOrder(id) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(id));
  if (!o) return null;
  const items = db
    .prepare('SELECT oi.*, p.slug FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?')
    .all(o.id);
  return orderOut(o, items);
}

export function getOrderByNumber(number) {
  const o = db.prepare('SELECT id FROM orders WHERE number = ?').get(String(number));
  return o ? getOrder(o.id) : null;
}

export { STATUS_LABELS };

function addMonths(isoDate, months) {
  const d = new Date(isoDate.replace(' ', 'T') + 'Z');
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Machines achetées par un client, avec garantie et prochain entretien. */
export function myMachines(userId) {
  const rows = db
    .prepare(`SELECT oi.id, oi.name, oi.serial_number, oi.quantity, o.number AS order_number, o.created_at, o.status,
                     p.slug, p.sku, p.warranty_months, p.maintenance_months
              FROM order_items oi
              JOIN orders o ON o.id = oi.order_id
              JOIN products p ON p.id = oi.product_id
              WHERE o.user_id = ? AND o.status != 'cancelled'
              ORDER BY o.created_at DESC`)
    .all(userId);
  const today = new Date().toISOString().slice(0, 10);
  return rows.map((r) => {
    let next = addMonths(r.created_at, r.maintenance_months || 12);
    while (next < today) next = addMonths(next + ' 00:00:00', r.maintenance_months || 12);
    const warrantyEnd = addMonths(r.created_at, r.warranty_months || 24);
    return {
      orderItemId: r.id,
      name: r.name,
      slug: r.slug,
      sku: r.sku,
      serialNumber: r.serial_number,
      quantity: r.quantity,
      orderNumber: r.order_number,
      purchasedAt: r.created_at.slice(0, 10),
      warrantyEnd,
      underWarranty: warrantyEnd >= today,
      nextMaintenance: next,
      manualUrl: `/api/products/${r.slug}/manual`,
    };
  });
}
