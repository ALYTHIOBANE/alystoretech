import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'alystore-'));
process.env.DB_FILE = join(dir, 'test.db');
process.env.ADMIN_EMAIL = 'admin@alystoretech.test';
process.env.ADMIN_PASSWORD = 'Admin-Test-2026!';

const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { db } = await import('../src/db.js');
const { htFromTtc } = await import('../src/pricing.js');

let server, base;
before(async () => {
  seed();
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => {
  server.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('catalogue, recherche et fiche produit', async () => {
  const all = await call('/products');
  assert.equal(all.status, 200);
  assert.ok(all.data.length >= 10);
  const search = await call('/products?q=ipad');
  assert.ok(search.data.length >= 4);
  assert.ok(search.data.some((p) => p.slug === 'ipad-11-128'));
  assert.ok(search.data.every((p) => /ipad/i.test(p.name + p.category.name + p.shortDescription)));
  const acc = await call('/products?category=accessoires');
  assert.ok(acc.data.length >= 5);
  const p = await call('/products/macbook-air-13-m4');
  assert.equal(p.data.priceTtc, 849000);
  assert.equal(p.data.currency, 'XOF');
  assert.ok(p.data.modelColor.startsWith('#'));
  assert.ok(p.data.related.length > 0);
  const cats = await call('/categories');
  assert.deepEqual(cats.data.map((c) => c.slug).sort(), ['accessoires', 'ipad', 'ordinateurs-portables', 'tablettes']);
});

test('parcours client complet : compte, commande, machines, SAV', async () => {
  const reg = await call('/auth/register', { method: 'POST', body: { email: 'client@exemple.test', password: 'motdepasse1', firstName: 'Léa' } });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  const prod = (await call('/products/thinkpad-e14')).data;

  const quote = await call('/cart/quote', { method: 'POST', body: { items: [{ productId: prod.id, quantity: 1, options: ['housse'] }], promoCode: 'BIENVENUE5', shippingMethod: 'dakar' } });
  assert.equal(quote.data.errors.length, 0);
  assert.equal(quote.data.promo.percent, 5);
  assert.equal(quote.data.subtotalHt, htFromTtc(599000) + htFromTtc(15000));
  assert.equal(quote.data.shippingHt, 0, 'Livraison à Dakar offerte dès 100 000 FCFA');

  const small = await call('/cart/quote', { method: 'POST', body: { items: [{ productId: prod.id, quantity: 1 }], shippingMethod: 'regions' } });
  assert.equal(small.data.shippingTtc, 5000);

  const order = await call('/orders', {
    method: 'POST', token,
    body: {
      items: [{ productId: prod.id, quantity: 1, options: ['housse'] }],
      customer: { name: 'Awa Test', email: 'client@exemple.test', phone: '+221 77 000 00 00', address: 'Rue 10, Point E', city: 'Dakar' },
      shippingMethod: 'dakar', paymentMethod: 'wave_test', promoCode: 'BIENVENUE5', acceptTerms: true,
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.match(order.data.number, /^ALY-\d{4}-\d{5}$/);
  assert.equal(order.data.totalTtc, quote.data.totalTtc);
  assert.equal((await call('/products/thinkpad-e14')).data.stock, prod.stock - 1);

  const machines = await call('/my-machines', { token });
  assert.equal(machines.data.length, 1);
  assert.ok(machines.data[0].underWarranty);

  const ticket = await call('/tickets', { method: 'POST', token, body: { orderItemId: machines.data[0].orderItemId, subject: 'Écran qui scintille', message: 'L’écran scintille au démarrage.' } });
  assert.equal(ticket.status, 201);

  const lookup = await call(`/lookup/${machines.data[0].serialNumber}`);
  assert.equal(lookup.data.slug, 'thinkpad-e14');
});

test('règles : sur devis, rupture de stock, CGV', async () => {
  const lot = (await call('/products/dell-latitude-lot-entreprise')).data;
  const base = { customer: { name: 'A', email: 'a@b.test', phone: '770000000', address: 'x', city: 'Dakar' }, shippingMethod: 'pickup', paymentMethod: 'cod', acceptTerms: true };
  const r1 = await call('/orders', { method: 'POST', body: { ...base, items: [{ productId: lot.id, quantity: 1 }] } });
  assert.equal(r1.status, 409);
  const surface = (await call('/products/surface-pro-11')).data;
  const r2 = await call('/orders', { method: 'POST', body: { ...base, items: [{ productId: surface.id, quantity: 1 }] } });
  assert.equal(r2.status, 409);
  const ipad = (await call('/products/ipad-11-128')).data;
  const r3 = await call('/orders', { method: 'POST', body: { ...base, acceptTerms: false, items: [{ productId: ipad.id, quantity: 1 }] } });
  assert.equal(r3.status, 400);
  const r4 = await call('/orders', { method: 'POST', body: { ...base, customer: { ...base.customer, phone: '12' }, items: [{ productId: ipad.id, quantity: 1 }] } });
  assert.equal(r4.status, 400, 'téléphone obligatoire');
  const r5 = await call('/orders', { method: 'POST', body: { ...base, items: [{ productId: ipad.id, quantity: 1 }] } });
  assert.equal(r5.status, 201);
  assert.equal(r5.data.paymentStatus, 'pending', 'paiement à la livraison');
});

test('administration protégée et fonctionnelle', async () => {
  assert.equal((await call('/admin/stats')).status, 401);
  const login = await call('/auth/login', { method: 'POST', body: { email: 'admin@alystoretech.test', password: 'Admin-Test-2026!' } });
  assert.equal(login.status, 200);
  const token = login.data.token;
  const stats = await call('/admin/stats', { token });
  assert.ok(stats.data.orders >= 1);
  const orders = await call('/admin/orders', { token });
  const upd = await call(`/admin/orders/${orders.data[0].id}`, { method: 'PATCH', token, body: { status: 'shipped', trackingNumber: 'XY123' } });
  assert.equal(upd.data.status, 'shipped');
  const created = await call('/admin/products', { method: 'POST', token, body: { name: 'Lenovo Tab M11', sku: 'tab-lnv-m11', priceTtc: '149 000', stock: 4, categoryId: 2, modelColor: '#334455' } });
  assert.equal(created.status, 201);
  assert.equal(created.data.priceTtc, 149000);
  assert.equal(created.data.modelColor, '#334455');

  const customer = await call('/auth/login', { method: 'POST', body: { email: 'client@exemple.test', password: 'motdepasse1' } });
  assert.equal((await call('/admin/stats', { token: customer.data.token })).status, 403);
});

test('session : prolongée à l’usage, refusée après expiration ou déconnexion', async () => {
  const reg = await call('/auth/register', { method: 'POST', body: { email: 'session@exemple.test', password: 'motdepasse1' } });
  const token = reg.data.token;
  const expiresAt = () => db.prepare('SELECT expires_at FROM sessions WHERE token = ?').get(token)?.expires_at;
  const day = 864e5;

  // Il reste 5 jours : la session est repoussée à environ 30 jours.
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(new Date(Date.now() + 5 * day).toISOString(), token);
  assert.equal((await call('/auth/me', { token })).status, 200);
  assert.ok(Date.parse(expiresAt()) > Date.now() + 29 * day);

  // Expirée : refusée.
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(new Date(Date.now() - 1000).toISOString(), token);
  assert.equal((await call('/auth/me', { token })).status, 401);

  // Déconnexion : le jeton n'est plus accepté.
  const login = await call('/auth/login', { method: 'POST', body: { email: 'session@exemple.test', password: 'motdepasse1' } });
  assert.equal(login.status, 200);
  assert.equal(expiresAt(), undefined, 'la session expirée est supprimée à la connexion suivante');
  await call('/auth/logout', { method: 'POST', token: login.data.token });
  assert.equal((await call('/auth/me', { token: login.data.token })).status, 401);
});

test('QR code d’un appareil : SVG et PNG, uniquement pour un code existant', async () => {
  const serial = db.prepare("SELECT serial_number FROM order_items WHERE length(serial_number) > 0 LIMIT 1").get()?.serial_number;
  assert.ok(serial, 'une commande précédente a créé un n° de série');

  const svg = await fetch(`${base}/qr/${encodeURIComponent(serial)}.svg`);
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await svg.text(), /^<svg[\s\S]*<\/svg>\s*$/);

  const png = await fetch(`${base}/qr/${encodeURIComponent(serial)}.png`);
  assert.equal(png.status, 200);
  assert.equal(png.headers.get('content-type'), 'image/png');
  const bytes = new Uint8Array(await png.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  assert.equal((await fetch(`${base}/qr/ACC-APL-PENCIL.svg`)).status, 200, 'une référence produit fonctionne aussi');
  assert.equal((await fetch(`${base}/qr/SN-INCONNU.svg`)).status, 404);
  assert.equal((await fetch(`${base}/qr/${encodeURIComponent(serial)}.gif`)).status, 400);
});

test('coordonnées de la boutique : WhatsApp au format international et e-mail', async () => {
  const { data } = await call('/shop');
  assert.equal(data.whatsapp, '221773533798');
  assert.equal(data.whatsappDisplay, '+221 77 353 37 98');
  assert.equal(data.email, 'alythiobane2000@gmail.com');
  const { normalizeWhatsapp } = await import('../src/shop.js');
  assert.equal(normalizeWhatsapp('+221 77 353 37 98'), '221773533798');
  assert.equal(normalizeWhatsapp('00221773533798'), '221773533798');
  assert.equal(normalizeWhatsapp('77 353 37 98'), '221773533798');
});

test('back office : contenu du site, catégories, codes promo, suppressions, comptes', async () => {
  const token = (await call('/auth/login', { method: 'POST', body: { email: 'admin@alystoretech.test', password: 'Admin-Test-2026!' } })).data.token;
  const customerToken = (await call('/auth/login', { method: 'POST', body: { email: 'client@exemple.test', password: 'motdepasse1' } })).data.token;
  for (const path of ['/admin/settings', '/admin/promos', '/admin/users']) assert.equal((await call(path, { token: customerToken })).status, 403, path);

  // Contenu du site : modifié dans le back office, visible publiquement, et frais de livraison appliqués
  const s = (await call('/admin/settings', { token })).data;
  const saved = await call('/admin/settings', { method: 'PUT', token, body: { ...s, heroTitle: 'Nouveau titre', whatsapp: '+221 76 000 00 00', shipping: { ...s.shipping, regionsTtc: 6000 }, pages: { cgv: { title: 'CGV', text: 'Texte des CGV' } } } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const pub = (await call('/shop')).data;
  assert.equal(pub.heroTitle, 'Nouveau titre');
  assert.equal(pub.whatsapp, '221760000000');
  assert.equal(pub.pages.cgv.text, 'Texte des CGV');
  assert.equal(pub.pages.mentions.title, 'Mentions légales', 'les autres pages gardent leur contenu');
  const prod = (await call('/products/thinkpad-e14')).data;
  const q = (await call('/cart/quote', { method: 'POST', body: { items: [{ productId: prod.id, quantity: 1 }], shippingMethod: 'regions' } })).data;
  assert.equal(q.shippingTtc, 6000);
  assert.equal((await call('/admin/settings', { method: 'PUT', token, body: { email: 'pas-un-email' } })).status, 400);
  await call('/admin/settings', { method: 'PUT', token, body: s }); // remise en l'état

  // Catégories
  const cat = await call('/admin/categories', { method: 'POST', token, body: { name: 'Écrans & moniteurs' } });
  assert.equal(cat.status, 201);
  assert.equal(cat.data.slug, 'ecrans-moniteurs');
  assert.equal((await call(`/admin/categories/${cat.data.id}`, { method: 'PUT', token, body: { name: 'Écrans' } })).data.slug, 'ecrans');
  const occupied = (await call('/admin/categories', { token })).data.find((c) => c.products > 0);
  assert.equal((await call(`/admin/categories/${occupied.id}`, { method: 'DELETE', token })).status, 409);
  assert.equal((await call(`/admin/categories/${cat.data.id}`, { method: 'DELETE', token })).status, 200);

  // Codes promo
  const promo = await call('/admin/promos', { method: 'POST', token, body: { code: 'tabaski10', percent: 10, validUntil: '2099-12-31' } });
  assert.equal(promo.status, 201);
  assert.equal(promo.data.code, 'TABASKI10');
  assert.equal((await call('/admin/promos', { method: 'POST', token, body: { code: 'TABASKI10', percent: 5 } })).status, 409);
  const withPromo = (await call('/cart/quote', { method: 'POST', body: { items: [{ productId: prod.id, quantity: 1 }], promoCode: 'TABASKI10' } })).data;
  assert.equal(withPromo.promo.percent, 10);
  await call('/admin/promos/TABASKI10', { method: 'PUT', token, body: { percent: 10, active: false } });
  assert.equal((await call('/cart/quote', { method: 'POST', body: { items: [{ productId: prod.id, quantity: 1 }], promoCode: 'TABASKI10' } })).data.promo, null);
  assert.equal((await call('/admin/promos/TABASKI10', { method: 'DELETE', token })).status, 200);

  // Produits : modification rapide, suppression définitive refusée si déjà commandé
  const fresh = await call('/admin/products', { method: 'POST', token, body: { name: 'Produit test', sku: 'TEST-DEL', priceTtc: 1000, categoryId: 1 } });
  assert.equal((await call(`/admin/products/${fresh.data.id}`, { method: 'PATCH', token, body: { stock: 7, featured: true } })).data.stock, 7);
  assert.equal((await call(`/admin/products/${prod.id}?definitif=1`, { method: 'DELETE', token })).status, 409);
  assert.equal((await call(`/admin/products/${fresh.data.id}?definitif=1`, { method: 'DELETE', token })).status, 200);
  assert.equal((await call('/products/produit-test')).status, 404);

  // Comptes : promotion en administrateur, suppression refusée si commandes, autoprotection
  const users = (await call('/admin/users', { token })).data;
  const me = users.find((u) => u.email === 'admin@alystoretech.test');
  assert.equal((await call(`/admin/users/${me.id}`, { method: 'DELETE', token })).status, 400);
  assert.equal((await call(`/admin/users/${me.id}`, { method: 'PUT', token, body: { role: 'customer' } })).status, 400);
  const buyer = users.find((u) => u.email === 'client@exemple.test');
  assert.equal((await call(`/admin/users/${buyer.id}`, { method: 'DELETE', token })).status, 409);
  const reg = await call('/auth/register', { method: 'POST', body: { email: 'vendeur@exemple.test', password: 'motdepasse1' } });
  const newbie = (await call('/admin/users', { token })).data.find((u) => u.email === 'vendeur@exemple.test');
  assert.equal((await call(`/admin/users/${newbie.id}`, { method: 'PUT', token, body: { role: 'admin', firstName: 'Moussa' } })).status, 200);
  assert.equal((await call('/auth/me', { token: reg.data.token })).status, 401, 'changement de droits : reconnexion obligatoire');
  const relog = await call('/auth/login', { method: 'POST', body: { email: 'vendeur@exemple.test', password: 'motdepasse1' } });
  assert.equal((await call('/admin/stats', { token: relog.data.token })).status, 200);
  assert.equal((await call(`/admin/users/${newbie.id}`, { method: 'DELETE', token })).status, 200);
});

test('tableau de bord : ventes par jour et par mois, tâches à traiter', async () => {
  const token = (await call('/auth/login', { method: 'POST', body: { email: 'admin@alystoretech.test', password: 'Admin-Test-2026!' } })).data.token;
  const s = (await call('/admin/stats', { token })).data;
  assert.equal(s.daily.length, 30);
  assert.equal(s.monthly.length, 12);
  assert.equal(s.daily.at(-1).period, new Date().toISOString().slice(0, 10), 'le dernier jour est aujourd’hui');
  const sumDaily = s.daily.reduce((n, d) => n + d.revenueTtc, 0);
  assert.equal(s.monthly.at(-1).revenueTtc, s.monthRevenueTtc, 'le mois en cours du graphique = CA du mois');
  assert.ok(s.revenueTtc >= sumDaily);
  for (const k of ['toPrepare', 'pendingPayments', 'outOfStock', 'newCustomersMonth', 'activeProducts', 'prevMonthRevenueTtc']) assert.equal(typeof s[k], 'number', k);
  assert.equal(s.adminName, 'Admin');
});

test('photos : envoi vérifié, photo principale, photo d’illustration de la catégorie', async () => {
  const token = (await call('/auth/login', { method: 'POST', body: { email: 'admin@alystoretech.test', password: 'Admin-Test-2026!' } })).data.token;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const upload = (path, body, type = 'image/png', tok = token) => fetch(base + path, { method: 'POST', headers: { 'content-type': type, authorization: `Bearer ${tok}` }, body });
  const prod = (await call('/products/thinkpad-e14')).data;
  const cat = (await call('/admin/categories', { token })).data.find((c) => c.id === prod.categoryId);

  // Sans photo : rien, puis la photo de la catégorie (générique)
  assert.equal(prod.photo, null);
  assert.equal((await upload(`/admin/categories/${cat.id}/image?credit=${encodeURIComponent('Photo X, CC BY 4.0')}`, png)).status, 201);
  let p = (await call('/products/thinkpad-e14')).data;
  assert.equal(p.photoGeneric, true);
  assert.equal(p.photoCredit, 'Photo X, CC BY 4.0');
  assert.equal((await fetch(base.replace('/api', '') + p.photo)).status, 200, 'la photo est servie');

  // Photo du produit : elle remplace la photo générique
  assert.equal((await upload(`/admin/products/${prod.id}/images`, Buffer.from('<html>pas une image</html>'))).status, 400, 'contenu vérifié');
  assert.equal((await upload(`/admin/products/${prod.id}/images`, Buffer.from('GIF89a......'), 'image/jpeg')).status, 400, 'format refusé');
  const customer = (await call('/auth/login', { method: 'POST', body: { email: 'client@exemple.test', password: 'motdepasse1' } })).data.token;
  assert.equal((await upload(`/admin/products/${prod.id}/images`, png, 'image/png', customer)).status, 403);
  const r1 = await (await upload(`/admin/products/${prod.id}/images`, png)).json();
  const r2 = await (await upload(`/admin/products/${prod.id}/images`, png)).json();
  assert.equal(r2.images.length, 2);
  assert.equal(r2.photoGeneric, false);
  assert.equal(r2.photo, r1.images[0].url, 'la première photo est la principale');
  const second = r2.images[1].file;
  const main = await call(`/admin/products/${prod.id}/images/${second}/main`, { method: 'POST', token });
  assert.equal(main.data.photo, `/uploads/${second}`);
  for (const img of main.data.images) assert.equal((await call(`/admin/products/${prod.id}/images/${img.file}`, { method: 'DELETE', token })).status, 200);
  assert.equal((await fetch(base.replace('/api', '') + `/uploads/${second}`)).status, 404, 'fichier supprimé du disque');
  assert.equal((await call('/products/thinkpad-e14')).data.photoGeneric, true, 'retour à la photo générique');
  assert.equal((await call(`/admin/categories/${cat.id}/image`, { method: 'DELETE', token })).status, 200);
  assert.equal((await call('/products/thinkpad-e14')).data.photo, null);
});

test('paiements en ligne : Wave en direct, Orange Money via PayDunya, vérification auprès de l’opérateur', async () => {
  const { createServer } = await import('node:http');
  const { createHmac, createHash } = await import('node:crypto');
  // Faux serveurs Wave et PayDunya : ils répondent comme les API officielles.
  const fake = { wave: { payment_status: 'processing', amount: '0' }, paydunya: { status: 'pending', total: 0 }, calls: [] };
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      fake.calls.push({ url: req.url, headers: req.headers, body });
      const send = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
        const b = JSON.parse(body);
        fake.wave.client_reference = b.client_reference;
        return send({ id: 'cos-test1', wave_launch_url: 'https://pay.wave.com/c/cos-test1', checkout_status: 'open', payment_status: 'processing', amount: b.amount });
      }
      if (req.url === '/v1/checkout/sessions/cos-test1') return send({ id: 'cos-test1', checkout_status: 'complete', transaction_id: 'T_1', ...fake.wave });
      if (req.method === 'POST' && req.url === '/checkout-invoice/create') return send({ response_code: '00', response_text: 'https://app.paydunya.com/sandbox-checkout/invoice/test_abc', token: 'test_abc' });
      if (req.url === '/checkout-invoice/confirm/test_abc') return send({ response_code: '00', status: fake.paydunya.status, invoice: { token: 'test_abc', total_amount: fake.paydunya.total } });
      res.statusCode = 404; send({});
    });
  }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const fakeBase = `http://127.0.0.1:${srv.address().port}`;
  const saved = { ...process.env };
  Object.assign(process.env, {
    WAVE_API_KEY: 'wave_sn_prod_test', WAVE_API_BASE: fakeBase, WAVE_WEBHOOK_SECRET: 'wave_sn_WHS_test',
    PAYDUNYA_MASTER_KEY: 'master-test', PAYDUNYA_PRIVATE_KEY: 'test_private', PAYDUNYA_TOKEN: 'tok', PAYDUNYA_API_BASE: fakeBase,
    PUBLIC_URL: 'https://www.alythiobane.sn',
  });
  try {
    const pm = await call('/payment-methods');
    assert.equal(pm.data.simulation, false);
    assert.deepEqual(pm.data.methods.filter((m) => m.online).map((m) => m.code), ['wave', 'orange_money', 'free_money', 'card']);

    const customer = { name: 'Awa Diop', email: 'awa@exemple.test', phone: '77 000 00 01', address: 'Plateau', city: 'Dakar' };
    const order = (paymentMethod) => call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 1 }], customer, shippingMethod: 'pickup', paymentMethod, acceptTerms: true } });

    // Wave : session créée avec le bon montant, client renvoyé vers Wave, rien n'est payé avant vérification.
    const w = await order('wave');
    assert.equal(w.status, 201);
    assert.equal(w.data.payment.redirectUrl, 'https://pay.wave.com/c/cos-test1');
    assert.equal(w.data.paymentStatus, 'awaiting');
    const sent = JSON.parse(fake.calls.find((c) => c.url === '/v1/checkout/sessions').body);
    assert.equal(sent.amount, String(w.data.totalTtc));
    assert.equal(sent.currency, 'XOF');
    assert.match(sent.success_url, /^https:\/\/www\.alythiobane\.sn\/#\/confirmation\//);
    const check = () => call(`/orders/${w.data.number}/payment/check`, { method: 'POST', body: { email: customer.email } });
    assert.equal((await check()).data.paymentStatus, 'awaiting');
    // Montant différent du total : jamais « payé ».
    fake.wave = { payment_status: 'succeeded', amount: '1', client_reference: w.data.number };
    assert.equal((await check()).data.paymentStatus, 'review');
    db.prepare(`UPDATE orders SET payment_status = 'awaiting' WHERE number = ?`).run(w.data.number);
    // Webhook à la signature fausse : refusé. Signature correcte : la commande est revérifiée puis payée.
    const evt = JSON.stringify({ id: 'EV_1', type: 'checkout.session.completed', data: { id: 'cos-test1' } });
    const hook = (sig) => fetch(`${base}/payments/wave/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'wave-signature': sig }, body: evt });
    const t = Math.floor(Date.now() / 1000);
    assert.equal((await hook(`t=${t},v1=${'0'.repeat(64)}`)).status, 401);
    fake.wave = { payment_status: 'succeeded', amount: String(w.data.totalTtc), client_reference: w.data.number };
    assert.equal((await hook(`t=${t},v1=${createHmac('sha256', 'wave_sn_WHS_test').update(t + evt).digest('hex')}`)).status, 200);
    const paid = await call(`/orders/${w.data.number}?email=${customer.email}`);
    assert.equal(paid.data.paymentStatus, 'paid');
    assert.equal(paid.data.paymentStatusLabel, 'Payée');
    assert.equal((await call(`/orders/${w.data.number}/pay`, { method: 'POST', body: { email: customer.email } })).status, 409, 'pas de second paiement');
    // Un inconnu ne peut ni vérifier ni relancer le paiement d'une commande.
    assert.equal((await call(`/orders/${w.data.number}/payment/check`, { method: 'POST', body: { email: 'pirate@x.test' } })).status, 404);

    // Orange Money via PayDunya : facture limitée au canal Orange Money, IPN authentifiée par le hash SHA-512.
    const om = await order('orange_money');
    assert.equal(om.data.payment.provider, 'paydunya');
    const inv = JSON.parse(fake.calls.find((c) => c.url === '/checkout-invoice/create').body);
    assert.deepEqual(inv.invoice.channels, ['orange-money-senegal']);
    assert.equal(inv.invoice.total_amount, om.data.totalTtc);
    assert.equal(fake.calls.find((c) => c.url === '/checkout-invoice/create').headers['paydunya-master-key'], 'master-test');
    const ipn = (hash) => fetch(`${base}/payments/paydunya/ipn`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ 'data[hash]': hash, 'data[invoice][token]': 'test_abc', 'data[status]': 'completed' }) });
    fake.paydunya = { status: 'completed', total: om.data.totalTtc };
    assert.equal((await ipn('faux')).status, 401);
    let o2 = await call(`/orders/${om.data.number}?email=${customer.email}`);
    assert.equal(o2.data.paymentStatus, 'awaiting', 'une IPN non authentifiée ne change rien');
    assert.equal((await ipn(createHash('sha512').update('master-test').digest('hex'))).status, 200);
    o2 = await call(`/orders/${om.data.number}?email=${customer.email}`);
    assert.equal(o2.data.paymentStatus, 'paid');

    // Paiement annulé chez l'opérateur : « échoué », et le client peut relancer.
    const fm = await order('free_money');
    fake.paydunya = { status: 'cancelled', total: 0 };
    const c3 = await call(`/orders/${fm.data.number}/payment/check`, { method: 'POST', body: { email: customer.email } });
    assert.equal(c3.data.paymentStatus, 'failed');
    const again = await call(`/orders/${fm.data.number}/pay`, { method: 'POST', body: { email: customer.email } });
    assert.equal(again.status, 200);
    assert.match(again.data.redirectUrl, /paydunya/);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    srv.close();
  }
  // Sans clés : moyens en ligne refusés, envoi direct au numéro de la boutique proposé.
  const off = await call('/payment-methods');
  assert.equal(off.data.simulation, false);
  assert.deepEqual(off.data.methods.map((m) => m.code), ['wave_direct', 'orange_money_direct', 'cod', 'transfer']);
  assert.match(off.data.methods[0].hint, /77 353 37 98/);
  const refused = await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 1 }], customer: { name: 'A', email: 'a@b.test', phone: '770000000', address: 'x', city: 'Dakar' }, shippingMethod: 'pickup', paymentMethod: 'wave', acceptTerms: true } });
  assert.equal(refused.status, 400);
});

test('paiement direct Wave / Orange Money au numéro de la boutique, confirmé par l’administrateur', async () => {
  const customer = { name: 'Moussa Ndiaye', email: 'moussa@exemple.test', phone: '76 000 00 02', address: 'Médina', city: 'Dakar' };
  const r = await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 1 }], customer, shippingMethod: 'pickup', paymentMethod: 'orange_money_direct', acceptTerms: true } });
  assert.equal(r.status, 201);
  assert.equal(r.data.paymentStatus, 'awaiting');
  assert.equal(r.data.payment, undefined, 'pas de redirection');
  assert.equal(r.data.directPayment.number, '77 353 37 98');
  const declare = (body) => call(`/orders/${r.data.number}/payment/declare`, { method: 'POST', body });
  assert.equal((await declare({ email: 'inconnu@x.test', txId: 'CI1234567' })).status, 404, 'un inconnu ne déclare rien');
  assert.equal((await declare({ email: customer.email, txId: '12' })).status, 400, 'identifiant trop court');
  const d = await declare({ email: customer.email, txId: '  CI251212.1530.A12345 ', payer: '76 000 00 02' });
  assert.equal(d.status, 200);
  assert.equal(d.data.paymentStatus, 'declared');
  assert.equal(d.data.paymentTx, 'CI251212.1530.A12345');
  // Déclarer ne suffit pas : seul l'administrateur marque la commande payée, après vérification.
  const token = (await call('/auth/login', { method: 'POST', body: { email: 'admin@alystoretech.test', password: 'Admin-Test-2026!' } })).data.token;
  assert.ok((await call('/admin/stats', { token })).data.pendingPayments >= 1);
  const paid = await call(`/admin/orders/${r.data.id}`, { method: 'PATCH', token, body: { paymentStatus: 'paid' } });
  assert.equal(paid.data.paymentStatus, 'paid');
  assert.ok(paid.data.paidAt);
  assert.equal((await declare({ email: customer.email, txId: 'AUTRE1234' })).status, 409, 'déjà payée');
  assert.equal((await call(`/admin/orders/${r.data.id}`, { method: 'PATCH', token, body: { paymentStatus: 'nimporte' } })).status, 400);
});
