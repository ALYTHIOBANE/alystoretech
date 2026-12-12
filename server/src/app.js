import express from 'express';
import cors from 'cors';
import compression from 'compression';
import QRCode from 'qrcode';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, tx, uploadsDir } from './db.js';
import { randomBytes } from 'node:crypto';
import { writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import {
  hashPassword, verifyPassword, createSession, deleteSession, publicUser,
  loadUser, requireUser, requireAdmin,
} from './auth.js';
import {
  HttpError, listProducts, getProduct, listCategories, priceCart, createOrder,
  getOrder, getOrderByNumber, orderOut, myMachines, productOut, STATUS_LABELS,
} from './catalog.js';
import { ttc, htFromTtc } from './pricing.js';
import { publicSettings, getSettings, saveSettings } from './settings.js';
import { availableMethods, startPayment, refreshPayment, handleWaveWebhook, handlePaydunyaIpn, declareDirectPayment } from './payments.js';

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createApp() {
  const siteOrigin = (req) => `${req.protocol}://${req.get('host')}`;
  const app = express();
  app.disable('x-powered-by');
  // En ligne, le serveur est derrière Caddy (https) sur la même machine : on lit alors l'adresse et le protocole
  // d'origine (https) transmis par Caddy, pour des liens de retour de paiement et des QR codes en https.
  if (process.env.TRUST_PROXY) app.set('trust proxy', 'loopback');
  // Pages, scripts et 3D compressés : 3 à 4 fois moins de données à charger sur un réseau mobile.
  app.use(compression());
  // En-têtes de sécurité de base pour un site marchand.
  app.use((_req, res, next) => {
    res.set({ 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'geolocation=(), microphone=(), camera=(self)' });
    next();
  });
  app.use(cors());
  // Le corps brut est gardé : la signature des notifications Wave se vérifie sur l’octet près.
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(loadUser);

  const api = express.Router();

  // ---------- Catalogue ----------
  api.get('/health', (_req, res) => res.json({ ok: true, name: 'ALYSTORETECH' }));
  // Contenu public du site : coordonnées, bandeau, accueil, pied de page, livraison, pages légales.
  api.get('/shop', (_req, res) => res.json(publicSettings()));
  api.get('/categories', (_req, res) => res.json(listCategories()));
  api.get('/products', (req, res) => res.json(listProducts(req.query)));
  api.get('/products/:slug', (req, res) => {
    const p = getProduct(req.params.slug);
    if (!p || !p.active) throw new HttpError(404, 'Produit introuvable.');
    const related = listProducts({ category: p.category?.slug }).filter((r) => r.id !== p.id).slice(0, 4);
    res.json({ ...p, related });
  });
  api.get('/products/:slug/manual', (req, res) => {
    const p = getProduct(req.params.slug);
    if (!p) throw new HttpError(404, 'Notice introuvable.');
    const rows = Object.entries(p.specs).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
    res.type('html').send(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Notice ${esc(p.name)}</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;color:#1d2433}
      th{text-align:left;padding:.4rem 1rem .4rem 0;color:#555}td{padding:.4rem 0}table{border-collapse:collapse}</style>
      <h1>Notice — ${esc(p.name)}</h1><p>Référence ${esc(p.sku)} · ${esc(p.brand)}</p>
      <h2>Caractéristiques</h2><table>${rows}</table>
      <h2>Garantie et entretien</h2><p>Garantie ${p.warrantyMonths} mois. Bilan conseillé tous les ${p.maintenanceMonths} mois (état de la batterie, nettoyage, mises à jour).</p>
      <p><em>Fiche d’exemple : remplacez-la par la fiche ou le guide du fabricant.</em></p></html>`);
  });
  // Recherche d'une machine par numéro de série ou référence (scan de QR code)
  const findDevice = (raw) => {
    const code = String(raw).trim().toUpperCase();
    const item = db.prepare(`SELECT p.slug FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE upper(oi.serial_number) = ?`).get(code);
    const prod = item || db.prepare('SELECT slug FROM products WHERE upper(sku) = ?').get(code);
    if (!prod) throw new HttpError(404, 'Aucun appareil ne correspond à ce code.');
    return prod;
  };
  api.get('/lookup/:code', (req, res) => {
    res.json(getProduct(findDevice(req.params.code).slug));
  });
  // QR code d'un n° de série ou d'une référence : /api/qr/SN-XXX.svg ou .png.
  // Il contient l'adresse de la boutique (#/appareil?code=…) : l'appareil photo de n'importe quel
  // téléphone ouvre la fiche, et le scanner de l'application en extrait le code.
  api.get('/qr/:file', async (req, res) => {
    const m = /^(.{1,80})\.(svg|png)$/i.exec(req.params.file);
    if (!m) throw new HttpError(400, 'Format attendu : <code>.svg ou <code>.png');
    const [, code, format] = m;
    findDevice(code); // uniquement pour un n° de série ou une référence existants
    const base = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const text = `${base}/#/appareil?code=${encodeURIComponent(code.trim())}`;
    const opts = { errorCorrectionLevel: 'M', margin: 2, color: { dark: '#14213dff', light: '#ffffffff' } };
    res.set('Cache-Control', 'public, max-age=86400');
    if (format.toLowerCase() === 'png') {
      res.type('png').send(await QRCode.toBuffer(text, { ...opts, width: 360 }));
    } else {
      res.type('svg').send(await QRCode.toString(text, { ...opts, type: 'svg' }));
    }
  });

  // ---------- Panier et commandes ----------
  api.post('/cart/quote', (req, res) => {
    res.json(priceCart(req.body.items, { promoCode: req.body.promoCode, shippingMethod: req.body.shippingMethod }));
  });
  api.post('/orders', async (req, res) => {
    const order = createOrder(req.body, req.user);
    if (!order.onlinePayment) return res.status(201).json(order);
    // Paiement en ligne : on ouvre tout de suite la page de l’opérateur. Si elle ne s’ouvre pas, la commande reste
    // « en attente de paiement » et le client peut réessayer depuis la page de confirmation.
    try {
      const payment = await startPayment(order.id, siteOrigin(req));
      res.status(201).json({ ...getOrder(order.id), payment });
    } catch (err) {
      res.status(201).json({ ...getOrder(order.id), paymentError: err.message });
    }
  });
  api.get('/payment-methods', (_req, res) => res.json(availableMethods()));
  // Relancer le paiement (échec, annulation, page fermée) et vérifier où il en est, au retour du client.
  const orderForPayment = (req) => {
    const order = getOrderByNumber(req.params.number);
    const email = String(req.body?.email || req.query.email || '').trim().toLowerCase();
    const allowed = order && ((req.user && (req.user.id === order.userId || req.user.role === 'admin')) || (email && email === order.email));
    if (!allowed) throw new HttpError(404, 'Commande introuvable.');
    return order;
  };
  api.post('/orders/:number/pay', async (req, res) => {
    const order = orderForPayment(req);
    await refreshPayment(order.id); // déjà payée entre-temps ? on ne fait pas payer deux fois
    res.json(await startPayment(order.id, siteOrigin(req)));
  });
  api.post('/orders/:number/payment/declare', (req, res) => {
    const order = orderForPayment(req);
    declareDirectPayment(order.id, { txId: req.body?.txId, payer: req.body?.payer });
    res.json(getOrder(order.id));
  });
  api.post('/orders/:number/payment/check', async (req, res) => {
    const order = orderForPayment(req);
    await refreshPayment(order.id);
    res.json(getOrder(order.id));
  });
  // Notifications des opérateurs (adresses à déclarer dans leurs portails : voir README).
  api.post('/payments/wave/webhook', async (req, res) => {
    await handleWaveWebhook(req.rawBody, req.headers);
    res.json({ ok: true });
  });
  api.post('/payments/paydunya/ipn', express.urlencoded({ extended: true, limit: '1mb' }), async (req, res) => {
    await handlePaydunyaIpn(req.body);
    res.json({ ok: true });
  });
  api.get('/orders', requireUser, (req, res) => {
    const rows = db.prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(req.user.id);
    res.json(rows.map((r) => getOrder(r.id)));
  });
  api.get('/orders/:number', (req, res) => {
    const order = getOrderByNumber(req.params.number);
    // Accès : propriétaire connecté, administrateur, ou e-mail de commande fourni (commande sans compte).
    const email = String(req.query.email || '').toLowerCase();
    const allowed = order && ((req.user && (req.user.id === order.userId || req.user.role === 'admin')) || (email && email === order.email));
    if (!allowed) throw new HttpError(404, 'Commande introuvable.');
    res.json(order);
  });

  // ---------- Devis ----------
  api.post('/quotes', (req, res) => {
    const { productId, name, company, email, phone, quantity, message } = req.body || {};
    if (!String(name || '').trim() || !/^\S+@\S+\.\S+$/.test(String(email || ''))) {
      throw new HttpError(400, 'Nom et e-mail valides obligatoires.');
    }
    const r = db.prepare(`INSERT INTO quotes (user_id, product_id, name, company, email, phone, quantity, message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      req.user?.id ?? null, productId ? Number(productId) : null, name.trim(), company || '', email.trim().toLowerCase(),
      phone || '', Math.max(1, parseInt(quantity, 10) || 1), message || ''
    );
    res.status(201).json({ id: Number(r.lastInsertRowid), message: 'Demande de devis envoyée. Réponse sous 48 h ouvrées.' });
  });
  api.get('/quotes', requireUser, (req, res) => {
    res.json(db.prepare(`SELECT q.*, p.name AS product_name FROM quotes q LEFT JOIN products p ON p.id = q.product_id
      WHERE q.user_id = ? ORDER BY q.created_at DESC`).all(req.user.id));
  });

  // ---------- Compte client ----------
  api.post('/auth/register', (req, res) => {
    const { email, password, firstName, lastName, company, phone } = req.body || {};
    if (!/^\S+@\S+\.\S+$/.test(String(email || ''))) throw new HttpError(400, 'Adresse e-mail invalide.');
    if (String(password || '').length < 8) throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractères.');
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (exists) throw new HttpError(409, 'Un compte existe déjà avec cette adresse.');
    const r = db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, company, phone) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(email.trim().toLowerCase(), hashPassword(password), firstName || '', lastName || '', company || '', phone || '');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid));
    // Rattache les commandes passées sans compte avec la même adresse.
    db.prepare('UPDATE orders SET user_id = ? WHERE user_id IS NULL AND email = ?').run(user.id, user.email);
    res.status(201).json({ token: createSession(user.id), user: publicUser(user) });
  });
  api.post('/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
    if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
      throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
    }
    res.json({ token: createSession(user.id), user: publicUser(user) });
  });
  api.post('/auth/logout', (req, res) => {
    if (req.token) deleteSession(req.token);
    res.json({ ok: true });
  });
  api.get('/auth/me', requireUser, (req, res) => res.json(publicUser(req.user)));
  api.put('/auth/me', requireUser, (req, res) => {
    const { firstName, lastName, company, phone } = req.body || {};
    db.prepare('UPDATE users SET first_name = ?, last_name = ?, company = ?, phone = ? WHERE id = ?')
      .run(firstName || '', lastName || '', company || '', phone || '', req.user.id);
    res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
  });

  // ---------- Mes machines et SAV ----------
  api.get('/my-machines', requireUser, (req, res) => res.json(myMachines(req.user.id)));
  api.get('/tickets', requireUser, (req, res) => {
    res.json(db.prepare(`SELECT t.*, oi.name AS machine_name, oi.serial_number FROM tickets t
      LEFT JOIN order_items oi ON oi.id = t.order_item_id WHERE t.user_id = ? ORDER BY t.created_at DESC`).all(req.user.id));
  });
  api.post('/tickets', requireUser, (req, res) => {
    const { orderItemId, subject, message } = req.body || {};
    if (!String(subject || '').trim() || !String(message || '').trim()) throw new HttpError(400, 'Objet et description obligatoires.');
    if (orderItemId) {
      const owns = db.prepare(`SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ? AND o.user_id = ?`)
        .get(Number(orderItemId), req.user.id);
      if (!owns) throw new HttpError(403, 'Cet appareil n’est pas rattaché à votre compte.');
    }
    const r = db.prepare('INSERT INTO tickets (user_id, order_item_id, subject, message) VALUES (?, ?, ?, ?)')
      .run(req.user.id, orderItemId ? Number(orderItemId) : null, subject.trim(), message.trim());
    res.status(201).json({ id: Number(r.lastInsertRowid), message: 'Demande SAV enregistrée.' });
  });

  // ---------- Administration ----------
  const admin = express.Router();
  admin.use(requireAdmin);

  admin.get('/stats', (req, res) => {
    const sales = db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total_ttc),0) AS revenue FROM orders WHERE status != 'cancelled'`).get();
    const month = db.prepare(`SELECT COALESCE(SUM(total_ttc),0) AS revenue, COUNT(*) AS orders FROM orders
      WHERE status != 'cancelled' AND created_at >= date('now','start of month')`).get();
    const prevMonth = db.prepare(`SELECT COALESCE(SUM(total_ttc),0) AS revenue, COUNT(*) AS orders FROM orders
      WHERE status != 'cancelled' AND created_at >= date('now','start of month','-1 month') AND created_at < date('now','start of month')`).get();
    // Ventes par jour (30 derniers jours) et par mois (12 derniers mois), jours/mois sans vente inclus (0).
    const byDay = Object.fromEntries(db.prepare(`SELECT date(created_at) AS d, SUM(total_ttc) AS revenue, COUNT(*) AS orders FROM orders
      WHERE status != 'cancelled' AND created_at >= date('now','-29 days') GROUP BY d`).all().map((r) => [r.d, r]));
    const byMonth = Object.fromEntries(db.prepare(`SELECT strftime('%Y-%m', created_at) AS m, SUM(total_ttc) AS revenue, COUNT(*) AS orders FROM orders
      WHERE status != 'cancelled' AND created_at >= date('now','start of month','-11 months') GROUP BY m`).all().map((r) => [r.m, r]));
    const today = new Date();
    const daily = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 29 + i)).toISOString().slice(0, 10);
      return { period: d, revenueTtc: byDay[d]?.revenue || 0, orders: byDay[d]?.orders || 0 };
    });
    const monthly = Array.from({ length: 12 }, (_, i) => {
      const m = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7);
      return { period: m, revenueTtc: byMonth[m]?.revenue || 0, orders: byMonth[m]?.orders || 0 };
    });
    const count = (sql) => db.prepare(sql).get().n;
    res.json({
      adminName: req.user.first_name || '',
      prevMonthRevenueTtc: prevMonth.revenue,
      prevMonthOrders: prevMonth.orders,
      daily,
      monthly,
      ordersByStatus: Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all().map((r) => [r.status, r.n])),
      toPrepare: count(`SELECT COUNT(*) AS n FROM orders WHERE status = 'confirmed'`),
      pendingPayments: count(`SELECT COUNT(*) AS n FROM orders WHERE payment_status IN ('pending', 'awaiting', 'declared', 'failed', 'review') AND status != 'cancelled'`),
      outOfStock: count(`SELECT COUNT(*) AS n FROM products WHERE active = 1 AND quote_only = 0 AND stock = 0`),
      newCustomersMonth: count(`SELECT COUNT(*) AS n FROM users WHERE role = 'customer' AND created_at >= date('now','start of month')`),
      activeProducts: count(`SELECT COUNT(*) AS n FROM products WHERE active = 1`),
      revenueTtc: sales.revenue,
      orders: sales.orders,
      averageBasketTtc: sales.orders ? Math.round(sales.revenue / sales.orders) : 0,
      monthRevenueTtc: month.revenue,
      monthOrders: month.orders,
      customers: db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'customer'`).get().n,
      openQuotes: db.prepare(`SELECT COUNT(*) AS n FROM quotes WHERE status = 'new'`).get().n,
      openTickets: db.prepare(`SELECT COUNT(*) AS n FROM tickets WHERE status != 'closed'`).get().n,
      lowStock: db.prepare(`SELECT id, name, stock FROM products WHERE active = 1 AND stock <= 2 ORDER BY stock`).all(),
      topProducts: db.prepare(`SELECT oi.name, SUM(oi.quantity) AS qty, SUM(oi.unit_price_ht * oi.quantity) AS revenue_ht
        FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status != 'cancelled'
        GROUP BY oi.product_id ORDER BY qty DESC LIMIT 5`).all().map((t) => ({ ...t, revenueTtc: ttc(t.revenue_ht) })),
    });
  });

  admin.get('/products', (req, res) => res.json(listProducts({ ...req.query, includeInactive: true })));
  const productFields = (b) => {
    required(b, ['name', 'sku', 'priceTtc']);
    const slug = (b.slug || b.name).toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    return {
      slug,
      sku: String(b.sku).trim().toUpperCase(),
      name: String(b.name).trim(),
      brand: b.brand || '',
      category_id: b.categoryId ? Number(b.categoryId) : null,
      short_description: b.shortDescription || '',
      description: b.description || '',
      price_ht: htFromTtc(String(b.priceTtc).replace(/[\s ]/g, '')),
      stock: Math.max(0, parseInt(b.stock, 10) || 0),
      weight_kg: Number(b.weightKg) || 0,
      specs: JSON.stringify(b.specs || {}),
      options: JSON.stringify(b.options || []),
      maintenance_months: parseInt(b.maintenanceMonths, 10) || 12,
      warranty_months: parseInt(b.warrantyMonths, 10) || 12,
      model_color: /^#[0-9a-f]{6}$/i.test(b.modelColor || '') ? b.modelColor : '',
      quote_only: b.quoteOnly ? 1 : 0,
      featured: b.featured ? 1 : 0,
      active: b.active === false ? 0 : 1,
    };
  };
  admin.post('/products', (req, res) => {
    const f = productFields(req.body);
    const cols = Object.keys(f);
    try {
      const r = db.prepare(`INSERT INTO products (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...Object.values(f));
      res.status(201).json(getProduct(Number(r.lastInsertRowid)));
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Référence ou adresse (slug) déjà utilisée.');
      throw e;
    }
  });
  admin.put('/products/:id', (req, res) => {
    const f = productFields(req.body);
    const cols = Object.keys(f);
    try {
      const r = db.prepare(`UPDATE products SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(f), Number(req.params.id));
      if (!r.changes) throw new HttpError(404, 'Produit introuvable.');
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Référence ou adresse (slug) déjà utilisée.');
      throw e;
    }
    res.json(getProduct(Number(req.params.id)));
  });
  // Modification rapide depuis la liste : visibilité, stock, mise en avant.
  admin.patch('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw new HttpError(404, 'Produit introuvable.');
    const b = req.body || {};
    if (b.active !== undefined) db.prepare('UPDATE products SET active = ? WHERE id = ?').run(b.active ? 1 : 0, id);
    if (b.featured !== undefined) db.prepare('UPDATE products SET featured = ? WHERE id = ?').run(b.featured ? 1 : 0, id);
    if (b.stock !== undefined) {
      const stock = parseInt(b.stock, 10);
      if (!(stock >= 0)) throw new HttpError(400, 'Stock invalide.');
      db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(stock, id);
    }
    res.json(getProduct(id));
  });
  admin.delete('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    if (req.query.definitif === '1') {
      // Suppression définitive : seulement si le produit n'a jamais été commandé (les factures en dépendent).
      const used = db.prepare('SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?').get(id).n;
      if (used) throw new HttpError(409, `Ce produit figure dans ${used} commande(s) : désactivez-le plutôt que de le supprimer.`);
      tx(() => {
        db.prepare('UPDATE quotes SET product_id = NULL WHERE product_id = ?').run(id);
        const imgs = JSON.parse(db.prepare('SELECT images FROM products WHERE id = ?').get(id)?.images || '[]');
        if (!db.prepare('DELETE FROM products WHERE id = ?').run(id).changes) throw new HttpError(404, 'Produit introuvable.');
        imgs.forEach((i) => removeImage(i.file));
      });
      return res.json({ ok: true, deleted: true });
    }
    // Par défaut : désactivation, les commandes passées gardent leur produit.
    db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---------- Photos (produits et catégories) ----------
  // Corps de requête = le fichier image brut (Content-Type image/jpeg, image/png ou image/webp), 8 Mo au plus.
  const rawImage = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' });
  const MAX_PHOTOS = 8;
  /** Vérifie le contenu réel du fichier (pas seulement son nom) et l'enregistre sous un nom aléatoire. */
  const saveImage = (buf) => {
    if (!Buffer.isBuffer(buf) || buf.length < 12) throw new HttpError(400, 'Envoyez une image JPEG, PNG ou WebP (8 Mo au plus).');
    const ext = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'jpg'
      : buf.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
      : buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
    if (!ext) throw new HttpError(400, 'Format non pris en charge : JPEG, PNG ou WebP uniquement.');
    const file = `${randomBytes(12).toString('hex')}.${ext}`;
    writeFileSync(resolve(uploadsDir, file), buf);
    return file;
  };
  const removeImage = (file) => {
    if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(file || '')) return; // uniquement nos propres fichiers
    try { unlinkSync(resolve(uploadsDir, file)); } catch { /* déjà absent */ }
  };
  const productImages = (id) => {
    const row = db.prepare('SELECT images FROM products WHERE id = ?').get(Number(id));
    if (!row) throw new HttpError(404, 'Produit introuvable.');
    return JSON.parse(row.images || '[]');
  };
  const setProductImages = (id, list) => db.prepare('UPDATE products SET images = ? WHERE id = ?').run(JSON.stringify(list), Number(id));

  admin.post('/products/:id/images', rawImage, (req, res) => {
    const list = productImages(req.params.id);
    if (list.length >= MAX_PHOTOS) throw new HttpError(400, `${MAX_PHOTOS} photos au maximum par produit.`);
    list.push({ file: saveImage(req.body) });
    setProductImages(req.params.id, list);
    res.status(201).json(getProduct(Number(req.params.id)));
  });
  admin.post('/products/:id/images/:file/main', (req, res) => {
    const list = productImages(req.params.id);
    const i = list.findIndex((x) => x.file === req.params.file);
    if (i < 0) throw new HttpError(404, 'Photo introuvable.');
    list.unshift(...list.splice(i, 1));
    setProductImages(req.params.id, list);
    res.json(getProduct(Number(req.params.id)));
  });
  admin.delete('/products/:id/images/:file', (req, res) => {
    const list = productImages(req.params.id);
    if (!list.some((x) => x.file === req.params.file)) throw new HttpError(404, 'Photo introuvable.');
    setProductImages(req.params.id, list.filter((x) => x.file !== req.params.file));
    removeImage(req.params.file);
    res.json(getProduct(Number(req.params.id)));
  });
  admin.post('/categories/:id/image', rawImage, (req, res) => {
    const c = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(req.params.id));
    if (!c) throw new HttpError(404, 'Catégorie introuvable.');
    const file = saveImage(req.body);
    const credit = String(req.query.credit || '').trim().slice(0, 300);
    db.prepare('UPDATE categories SET image = ?, image_credit = ? WHERE id = ?').run(file, credit, c.id);
    removeImage(c.image);
    res.status(201).json({ ok: true, imageUrl: `/uploads/${file}` });
  });
  admin.delete('/categories/:id/image', (req, res) => {
    const c = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(req.params.id));
    if (!c) throw new HttpError(404, 'Catégorie introuvable.');
    db.prepare("UPDATE categories SET image = '', image_credit = '' WHERE id = ?").run(c.id);
    removeImage(c.image);
    res.json({ ok: true });
  });

  // ---------- Catégories ----------
  const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const categoryFields = (b = {}) => {
    required(b, ['name']);
    const name = String(b.name).trim().slice(0, 80);
    const slug = slugify(b.slug || name);
    if (!slug) throw new HttpError(400, 'Nom de catégorie invalide.');
    return { name, slug, description: String(b.description || '').trim().slice(0, 500), imageCredit: b.imageCredit === undefined ? null : String(b.imageCredit).trim().slice(0, 300) };
  };
  const uniqueGuard = (fn) => {
    try { return fn(); } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Cette adresse (slug) est déjà utilisée.');
      throw e;
    }
  };
  admin.get('/categories', (_req, res) => res.json(db.prepare(`SELECT c.*,
    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS products,
    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) AS count
    FROM categories c ORDER BY c.name`).all()));
  admin.post('/categories', (req, res) => {
    const f = categoryFields(req.body);
    const r = uniqueGuard(() => db.prepare('INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)').run(f.name, f.slug, f.description));
    res.status(201).json(db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(r.lastInsertRowid)));
  });
  admin.put('/categories/:id', (req, res) => {
    const f = categoryFields(req.body);
    const r = uniqueGuard(() => db.prepare('UPDATE categories SET name = ?, slug = ?, description = ?, image_credit = COALESCE(?, image_credit) WHERE id = ?').run(f.name, f.slug, f.description, f.imageCredit, Number(req.params.id)));
    if (!r.changes) throw new HttpError(404, 'Catégorie introuvable.');
    res.json(db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(req.params.id)));
  });
  admin.delete('/categories/:id', (req, res) => {
    const id = Number(req.params.id);
    const n = db.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id = ?').get(id).n;
    if (n) throw new HttpError(409, `Cette catégorie contient ${n} produit(s) : déplacez-les ou supprimez-les d’abord.`);
    const img = db.prepare('SELECT image FROM categories WHERE id = ?').get(id)?.image;
    if (!db.prepare('DELETE FROM categories WHERE id = ?').run(id).changes) throw new HttpError(404, 'Catégorie introuvable.');
    removeImage(img);
    res.json({ ok: true });
  });

  // ---------- Codes promo ----------
  const promoFields = (b = {}) => {
    required(b, ['code', 'percent']);
    const code = String(b.code).trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new HttpError(400, 'Code : 3 à 30 lettres, chiffres, - ou _.');
    const percent = parseInt(b.percent, 10);
    if (!(percent >= 1 && percent <= 90)) throw new HttpError(400, 'Remise : entre 1 et 90 %.');
    const validUntil = b.validUntil ? String(b.validUntil).slice(0, 10) : null;
    if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw new HttpError(400, 'Date de fin invalide.');
    return { code, percent, active: b.active === false ? 0 : 1, validUntil };
  };
  const promoOut = (p) => ({ code: p.code, percent: p.percent, active: !!p.active, validUntil: p.valid_until,
    uses: db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE promo_code = ? AND status != 'cancelled'`).get(p.code).n });
  admin.get('/promos', (_req, res) => res.json(db.prepare('SELECT * FROM promo_codes ORDER BY code').all().map(promoOut)));
  admin.post('/promos', (req, res) => {
    const f = promoFields(req.body);
    try {
      db.prepare('INSERT INTO promo_codes (code, percent, active, valid_until) VALUES (?, ?, ?, ?)').run(f.code, f.percent, f.active, f.validUntil);
    } catch (e) {
      if (String(e.message).includes('UNIQUE') || String(e.message).includes('PRIMARY')) throw new HttpError(409, 'Ce code existe déjà.');
      throw e;
    }
    res.status(201).json(promoOut(db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(f.code)));
  });
  admin.put('/promos/:code', (req, res) => {
    const f = promoFields({ ...req.body, code: req.params.code });
    const r = db.prepare('UPDATE promo_codes SET percent = ?, active = ?, valid_until = ? WHERE code = ?').run(f.percent, f.active, f.validUntil, f.code);
    if (!r.changes) throw new HttpError(404, 'Code promo introuvable.');
    res.json(promoOut(db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(f.code)));
  });
  admin.delete('/promos/:code', (req, res) => {
    // Les commandes gardent le code utilisé (texte) : la suppression ne touche pas aux factures.
    if (!db.prepare('DELETE FROM promo_codes WHERE code = ?').run(String(req.params.code).toUpperCase()).changes) throw new HttpError(404, 'Code promo introuvable.');
    res.json({ ok: true });
  });

  // ---------- Contenu du site ----------
  admin.get('/settings', (_req, res) => res.json(getSettings()));
  admin.put('/settings', (req, res) => res.json(saveSettings(req.body)));

  admin.get('/orders', (req, res) => {
    const status = req.query.status;
    const rows = status
      ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC, id DESC').all(status)
      : db.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC').all();
    res.json(rows.map((o) => orderOut(o)));
  });
  admin.get('/orders/:id', (req, res) => {
    const o = getOrder(req.params.id);
    if (!o) throw new HttpError(404, 'Commande introuvable.');
    res.json(o);
  });
  admin.patch('/orders/:id', (req, res) => {
    const { status, trackingNumber, paymentStatus } = req.body || {};
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id));
    if (!o) throw new HttpError(404, 'Commande introuvable.');
    if (status && !STATUS_LABELS[status]) throw new HttpError(400, 'Statut inconnu.');
    if (paymentStatus && !['paid', 'pending', 'awaiting', 'failed'].includes(paymentStatus)) throw new HttpError(400, 'Statut de paiement inconnu.');
    if (status === 'cancelled' && o.status !== 'cancelled') {
      // Remise en stock à l'annulation
      for (const it of db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(o.id)) {
        db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.quantity, it.product_id);
      }
    }
    db.prepare(`UPDATE orders SET status = ?, tracking_number = ?, payment_status = ?,
      paid_at = CASE WHEN ? = 'paid' AND paid_at IS NULL THEN datetime('now') ELSE paid_at END WHERE id = ?`).run(
      status || o.status, trackingNumber ?? o.tracking_number, paymentStatus || o.payment_status, paymentStatus || '', o.id
    );
    res.json(getOrder(o.id));
  });

  admin.get('/quotes', (_req, res) => {
    res.json(db.prepare(`SELECT q.*, p.name AS product_name FROM quotes q LEFT JOIN products p ON p.id = q.product_id ORDER BY q.created_at DESC`).all());
  });
  admin.patch('/quotes/:id', (req, res) => {
    const { status, answer } = req.body || {};
    db.prepare('UPDATE quotes SET status = COALESCE(?, status), answer = COALESCE(?, answer) WHERE id = ?')
      .run(status ?? null, answer ?? null, Number(req.params.id));
    res.json(db.prepare('SELECT * FROM quotes WHERE id = ?').get(Number(req.params.id)));
  });
  admin.delete('/quotes/:id', (req, res) => {
    if (!db.prepare('DELETE FROM quotes WHERE id = ?').run(Number(req.params.id)).changes) throw new HttpError(404, 'Demande de devis introuvable.');
    res.json({ ok: true });
  });

  admin.get('/tickets', (_req, res) => {
    res.json(db.prepare(`SELECT t.*, u.email, u.first_name, u.last_name, oi.name AS machine_name, oi.serial_number
      FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN order_items oi ON oi.id = t.order_item_id ORDER BY t.created_at DESC`).all());
  });
  admin.patch('/tickets/:id', (req, res) => {
    const { status, answer } = req.body || {};
    db.prepare('UPDATE tickets SET status = COALESCE(?, status), answer = COALESCE(?, answer) WHERE id = ?')
      .run(status ?? null, answer ?? null, Number(req.params.id));
    res.json(db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(req.params.id)));
  });
  admin.delete('/tickets/:id', (req, res) => {
    if (!db.prepare('DELETE FROM tickets WHERE id = ?').run(Number(req.params.id)).changes) throw new HttpError(404, 'Demande SAV introuvable.');
    res.json({ ok: true });
  });

  // ---------- Comptes (clients et administrateurs) ----------
  admin.get('/users', (_req, res) => {
    res.json(db.prepare(`SELECT u.id, u.email, u.first_name, u.last_name, u.company, u.phone, u.role, u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders,
      (SELECT COALESCE(SUM(total_ttc),0) FROM orders o WHERE o.user_id = u.id AND o.status != 'cancelled') AS spent_ttc
      FROM users u ORDER BY u.role = 'admin' DESC, u.created_at DESC`).all());
  });
  admin.put('/users/:id', (req, res) => {
    const id = Number(req.params.id);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) throw new HttpError(404, 'Compte introuvable.');
    const b = req.body || {};
    const role = b.role === 'admin' ? 'admin' : b.role === 'customer' ? 'customer' : u.role;
    if (id === req.user.id && role !== 'admin') throw new HttpError(400, 'Vous ne pouvez pas retirer vos propres droits d’administrateur.');
    const email = String(b.email ?? u.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Adresse e-mail invalide.');
    const s = (v, old) => String(v ?? old ?? '').trim().slice(0, 120);
    try {
      db.prepare('UPDATE users SET email = ?, first_name = ?, last_name = ?, company = ?, phone = ?, role = ? WHERE id = ?')
        .run(email, s(b.firstName, u.first_name), s(b.lastName, u.last_name), s(b.company, u.company), s(b.phone, u.phone), role, id);
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Cette adresse e-mail est déjà utilisée par un autre compte.');
      throw e;
    }
    if (role !== u.role) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); // droits changés : reconnexion
    res.json({ ok: true });
  });
  admin.delete('/users/:id', (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) throw new HttpError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
    const n = db.prepare('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?').get(id).n;
    if (n) throw new HttpError(409, `Ce compte a ${n} commande(s) : il doit être conservé pour les factures et garanties.`);
    tx(() => {
      db.prepare('DELETE FROM tickets WHERE user_id = ?').run(id);
      db.prepare('UPDATE quotes SET user_id = NULL WHERE user_id = ?').run(id);
      if (!db.prepare('DELETE FROM users WHERE id = ?').run(id).changes) throw new HttpError(404, 'Compte introuvable.');
    });
    res.json({ ok: true });
  });

  admin.get('/customers', (_req, res) => {
    res.json(db.prepare(`SELECT u.id, u.email, u.first_name, u.last_name, u.company, u.phone, u.created_at,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders,
      (SELECT COALESCE(SUM(total_ttc),0) FROM orders o WHERE o.user_id = u.id AND o.status != 'cancelled') AS spent_ttc
      FROM users u WHERE u.role = 'customer' ORDER BY u.created_at DESC`).all());
  });

  api.use('/admin', admin);
  app.use('/api', api);

  // ---------- Fichiers statiques : boutique et back office ----------
  // En ligne : l'adresse publique (PUBLIC_URL) remplace l'adresse locale dans la page d'accueil
  // (aperçu de partage WhatsApp/Facebook, adresse officielle pour Google).
  const publicUrl = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
  if (publicUrl) {
    const home = readFileSync(resolve(publicDir, 'index.html'), 'utf8').replaceAll('http://alythiobane.sn', publicUrl);
    app.get(['/', '/index.html'], (_req, res) => res.type('html').set('Cache-Control', 'no-cache').send(home));
  }
  app.use(express.static(publicDir));
  // Photos envoyées (noms aléatoires, contenu vérifié) ; jamais de SVG ni d'HTML ici.
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', index: false, dotfiles: 'deny' }));
  // Bibliothèque 3D (three.js) servie depuis node_modules : seuls les fichiers du navigateur sont exposés.
  const threeDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'three');
  app.use('/vendor/three/build', express.static(resolve(threeDir, 'build'), { maxAge: '7d' }));
  app.use('/vendor/three/addons', express.static(resolve(threeDir, 'examples', 'jsm'), { maxAge: '7d' }));
  app.get('/admin', (_req, res) => res.sendFile(resolve(publicDir, 'admin', 'index.html')));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route inconnue.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Erreur interne du serveur.' : err.message });
  });

  return app;
}

function required(obj, fields) {
  const missing = fields.filter((f) => !String(obj?.[f] ?? '').trim());
  if (missing.length) throw new HttpError(400, `Champs manquants : ${missing.join(', ')}.`);
}

// Exporté pour les tests
export { productOut };
