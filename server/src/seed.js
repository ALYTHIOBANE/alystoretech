import { db, tx, getMeta, setMeta } from './db.js';
import { hashPassword } from './auth.js';
import { htFromTtc, CURRENCY } from './pricing.js';

const categories = [
  ['ordinateurs-portables', 'Ordinateurs portables', 'PC portables et MacBook pour le travail, les études et la création.'],
  ['tablettes', 'Tablettes', 'Tablettes Android et Windows pour la maison et l’entreprise.'],
  ['ipad', 'iPad', 'iPad, iPad Air, iPad mini et iPad Pro.'],
  ['accessoires', 'Accessoires', 'Claviers, stylets, chargeurs, souris, housses et sacoches.'],
];

// Options communes : prix TTC en FCFA
const opt = (code, name, ttcPrice) => ({ code, name, price_ht: htFromTtc(ttcPrice) });
const GARANTIE_PLUS = opt('garantie-plus', 'Extension de garantie +1 an', 35000);
const CASSE = opt('casse', 'Assurance casse et vol 2 ans', 55000);
const CONFIG = opt('config', 'Préparation et configuration (comptes, logiciels, transfert de données)', 25000);
const HOUSSE = opt('housse', 'Housse de protection', 15000);
const COQUE = opt('coque', 'Coque et protection d’écran', 25000);
const STYLET = opt('stylet', 'Stylet', 59000);
const CLAVIER = opt('clavier', 'Clavier détachable', 89000);

// Catalogue d'exemple. price = prix TTC indicatif en FCFA, à remplacer par vos vrais prix.
// color = couleur du modèle 3D.
const products = [
  {
    slug: 'macbook-air-13-m4', sku: 'PC-MBA13-M4', name: 'MacBook Air 13" puce M4 — 16 Go / 256 Go', brand: 'Apple',
    category: 'ordinateurs-portables', price: 849000, stock: 8, weight_kg: 1.24, featured: 1, color: '#c9ccd2',
    short: 'Ultra-fin et silencieux, jusqu’à 18 h d’autonomie.',
    specs: { Processeur: 'Apple M4 (10 cœurs)', Mémoire: '16 Go', Stockage: 'SSD 256 Go', Écran: '13,6" Liquid Retina', Autonomie: 'Jusqu’à 18 h', Système: 'macOS', Poids: '1,24 kg' },
    options: [GARANTIE_PLUS, CASSE, CONFIG, HOUSSE],
  },
  {
    slug: 'macbook-pro-14-m4-pro', sku: 'PC-MBP14-M4P', name: 'MacBook Pro 14" puce M4 Pro — 24 Go / 512 Go', brand: 'Apple',
    category: 'ordinateurs-portables', price: 1649000, stock: 3, weight_kg: 1.6, color: '#3b3d42',
    short: 'Pour la vidéo, le développement et la création 3D.',
    specs: { Processeur: 'Apple M4 Pro (12 cœurs)', Mémoire: '24 Go', Stockage: 'SSD 512 Go', Écran: '14,2" Liquid Retina XDR', Autonomie: 'Jusqu’à 22 h', Système: 'macOS', Poids: '1,60 kg' },
    options: [GARANTIE_PLUS, CASSE, CONFIG, HOUSSE],
  },
  {
    slug: 'thinkpad-e14', sku: 'PC-LNV-E14', name: 'Lenovo ThinkPad E14 — Core Ultra 5 / 16 Go / 512 Go', brand: 'Lenovo',
    category: 'ordinateurs-portables', price: 599000, stock: 12, weight_kg: 1.41, featured: 1, color: '#1d1f24',
    short: 'Le portable professionnel robuste, clavier rétroéclairé.',
    specs: { Processeur: 'Intel Core Ultra 5', Mémoire: '16 Go', Stockage: 'SSD 512 Go', Écran: '14" WUXGA IPS', Autonomie: 'Jusqu’à 10 h', Système: 'Windows 11 Pro', Poids: '1,41 kg' },
    options: [GARANTIE_PLUS, CASSE, CONFIG, HOUSSE],
  },
  {
    slug: 'hp-elitebook-840', sku: 'PC-HP-EB840', name: 'HP EliteBook 840 — Core Ultra 7 / 32 Go / 1 To', brand: 'HP',
    category: 'ordinateurs-portables', price: 999000, stock: 2, weight_kg: 1.36, color: '#a7abb3',
    short: 'Sécurité renforcée et webcam 5 MP pour le télétravail.',
    specs: { Processeur: 'Intel Core Ultra 7', Mémoire: '32 Go', Stockage: 'SSD 1 To', Écran: '14" WUXGA', Autonomie: 'Jusqu’à 12 h', Système: 'Windows 11 Pro', Poids: '1,36 kg' },
    options: [GARANTIE_PLUS, CASSE, CONFIG, HOUSSE],
  },
  {
    slug: 'asus-vivobook-15', sku: 'PC-ASU-VB15', name: 'ASUS Vivobook 15 — Ryzen 5 / 16 Go / 512 Go', brand: 'ASUS',
    category: 'ordinateurs-portables', price: 399000, stock: 15, weight_kg: 1.7, color: '#4a6fa5',
    short: 'Grand écran 15,6" pour les études et la maison.',
    specs: { Processeur: 'AMD Ryzen 5', Mémoire: '16 Go', Stockage: 'SSD 512 Go', Écran: '15,6" Full HD', Autonomie: 'Jusqu’à 8 h', Système: 'Windows 11 Famille', Poids: '1,70 kg' },
    options: [GARANTIE_PLUS, CASSE, CONFIG, HOUSSE],
  },
  {
    slug: 'dell-latitude-lot-entreprise', sku: 'PC-DEL-LOT', name: 'Dell Latitude 5450 — lot pour entreprise (10 postes et plus)', brand: 'Dell',
    category: 'ordinateurs-portables', price: 699000, stock: 40, weight_kg: 1.5, quote_only: 1, color: '#2a2d33',
    short: 'Parc informatique préparé, étiqueté et livré prêt à l’emploi.',
    specs: { Processeur: 'Intel Core Ultra 5', Mémoire: '16 Go', Stockage: 'SSD 512 Go', Écran: '14" Full HD', Système: 'Windows 11 Pro', Service: 'Déploiement et masterisation inclus' },
    options: [],
  },
  {
    slug: 'galaxy-tab-s10', sku: 'TAB-SAM-S10', name: 'Samsung Galaxy Tab S10 — 12 Go / 256 Go', brand: 'Samsung',
    category: 'tablettes', price: 599000, stock: 6, weight_kg: 0.57, featured: 1, color: '#5b5f66',
    short: 'Écran AMOLED 11", S Pen inclus.',
    specs: { Écran: '11" Dynamic AMOLED', Mémoire: '12 Go', Stockage: '256 Go', Connectivité: 'Wi-Fi 7', Autonomie: 'Jusqu’à 15 h', Système: 'Android', Poids: '570 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE, CLAVIER],
  },
  {
    slug: 'galaxy-tab-a9-plus', sku: 'TAB-SAM-A9P', name: 'Samsung Galaxy Tab A9+ — 4 Go / 64 Go', brand: 'Samsung',
    category: 'tablettes', price: 149000, stock: 20, weight_kg: 0.48, color: '#8d9097',
    short: 'La tablette familiale à petit prix, écran 11".',
    specs: { Écran: '11" LCD 90 Hz', Mémoire: '4 Go', Stockage: '64 Go (extensible)', Connectivité: 'Wi-Fi', Système: 'Android', Poids: '480 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE],
  },
  {
    slug: 'surface-pro-11', sku: 'TAB-MS-SP11', name: 'Microsoft Surface Pro 11 — 16 Go / 512 Go', brand: 'Microsoft',
    category: 'tablettes', price: 999000, stock: 0, weight_kg: 0.9, color: '#b8bcc4',
    short: 'Tablette et PC en un, avec Windows 11.',
    specs: { Processeur: 'Snapdragon X Plus', Écran: '13" PixelSense', Mémoire: '16 Go', Stockage: 'SSD 512 Go', Système: 'Windows 11', Poids: '895 g' },
    options: [GARANTIE_PLUS, CASSE, STYLET, CLAVIER],
  },
  {
    slug: 'ipad-11-128', sku: 'IPD-11-128', name: 'iPad 11" — 128 Go Wi-Fi', brand: 'Apple',
    category: 'ipad', price: 299000, stock: 18, weight_kg: 0.48, featured: 1, color: '#6d8fc9',
    short: 'L’iPad pour tout faire, puce A16.',
    specs: { Puce: 'Apple A16', Écran: '11" Liquid Retina', Stockage: '128 Go', Connectivité: 'Wi-Fi 6', Autonomie: 'Jusqu’à 10 h', Système: 'iPadOS', Poids: '477 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE, STYLET],
  },
  {
    slug: 'ipad-air-13-m3', sku: 'IPD-AIR13-M3', name: 'iPad Air 13" puce M3 — 256 Go Wi-Fi', brand: 'Apple',
    category: 'ipad', price: 849000, stock: 5, weight_kg: 0.62, color: '#9b8fc4',
    short: 'Grand écran et puissance M3 pour créer et travailler.',
    specs: { Puce: 'Apple M3', Écran: '13" Liquid Retina', Stockage: '256 Go', Connectivité: 'Wi-Fi 6E', Autonomie: 'Jusqu’à 10 h', Système: 'iPadOS', Poids: '617 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE, STYLET, CLAVIER],
  },
  {
    slug: 'ipad-mini-128', sku: 'IPD-MINI-128', name: 'iPad mini — 128 Go Wi-Fi', brand: 'Apple',
    category: 'ipad', price: 399000, stock: 1, weight_kg: 0.29, color: '#d8c3b0',
    short: 'Format compact 8,3", tient dans une poche.',
    specs: { Puce: 'Apple A17 Pro', Écran: '8,3" Liquid Retina', Stockage: '128 Go', Connectivité: 'Wi-Fi 6E', Système: 'iPadOS', Poids: '293 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE, STYLET],
  },
  {
    slug: 'ipad-pro-11-m4', sku: 'IPD-PRO11-M4', name: 'iPad Pro 11" puce M4 — 256 Go Wi-Fi', brand: 'Apple',
    category: 'ipad', price: 799000, stock: 4, weight_kg: 0.44, color: '#3a3b3f',
    short: 'Écran Ultra Retina XDR OLED, le plus fin des iPad.',
    specs: { Puce: 'Apple M4', Écran: '11" Ultra Retina XDR (OLED)', Stockage: '256 Go', Connectivité: 'Wi-Fi 6E', Système: 'iPadOS', Poids: '444 g' },
    options: [GARANTIE_PLUS, CASSE, COQUE, STYLET, CLAVIER],
  },
  {
    slug: 'apple-pencil-pro', sku: 'ACC-APL-PENCIL', name: 'Apple Pencil Pro', brand: 'Apple',
    category: 'accessoires', price: 99000, stock: 14, weight_kg: 0.02, featured: 1, color: '#f2f2f2',
    short: 'Stylet de précision avec retour haptique pour iPad Air et iPad Pro.',
    specs: { Compatibilité: 'iPad Air (M2 et M3), iPad Pro (M4)', Recharge: 'Magnétique', Fonctions: 'Pression, inclinaison, pression latérale, retour haptique' },
    options: [],
  },
  {
    slug: 'magic-keyboard-ipad-pro-11', sku: 'ACC-APL-MKB11', name: 'Magic Keyboard pour iPad Pro 11" (M4) — AZERTY', brand: 'Apple',
    category: 'accessoires', price: 199000, stock: 3, weight_kg: 0.6, color: '#2b2c30',
    short: 'Clavier rétroéclairé et pavé tactile en verre, rangée de touches de fonction.',
    specs: { Compatibilité: 'iPad Pro 11" (M4)', Disposition: 'Français AZERTY', Connexion: 'Smart Connector', Port: 'USB-C pour la recharge' },
    options: [],
  },
  {
    slug: 'chargeur-usb-c-65w', sku: 'ACC-CHG-65W', name: 'Chargeur USB-C GaN 65 W, 2 ports', brand: 'Anker',
    category: 'accessoires', price: 29000, stock: 35, weight_kg: 0.12, featured: 1, color: '#f4f4f4',
    short: 'Recharge un portable et une tablette en même temps, format compact.',
    specs: { Puissance: '65 W (USB Power Delivery)', Ports: '2 × USB-C', Technologie: 'GaN', Compatibilité: 'MacBook, PC USB-C, iPad, tablettes, smartphones' },
    options: [],
  },
  {
    slug: 'hub-usb-c-7-en-1', sku: 'ACC-HUB-7EN1', name: 'Hub USB-C 7 en 1 (HDMI 4K, USB-A, SD, Ethernet)', brand: 'UGREEN',
    category: 'accessoires', price: 29000, stock: 22, weight_kg: 0.09, color: '#6f7379',
    short: 'Ajoute un écran, des clés USB et le réseau filaire à votre portable.',
    specs: { Ports: 'HDMI 4K, 2 × USB-A, USB-C PD 100 W, SD, microSD, Ethernet', Connexion: 'USB-C' },
    options: [],
  },
  {
    slug: 'souris-mx-master-3s', sku: 'ACC-LOG-MX3S', name: 'Souris sans fil Logitech MX Master 3S', brand: 'Logitech',
    category: 'accessoires', price: 69000, stock: 9, weight_kg: 0.14, color: '#33363b',
    short: 'Souris ergonomique silencieuse, multi-appareils.',
    specs: { Connexion: 'Bluetooth ou récepteur USB', Autonomie: 'Jusqu’à 70 jours', Capteur: '8 000 DPI', Compatibilité: 'Windows, macOS, iPadOS' },
    options: [],
  },
  {
    slug: 'sacoche-15-pouces', sku: 'ACC-SAC-156', name: 'Sacoche pour ordinateur portable 15,6"', brand: 'Targus',
    category: 'accessoires', price: 25000, stock: 0, weight_kg: 0.7, color: '#2d3a4f',
    short: 'Compartiment rembourré, poche tablette et bandoulière.',
    specs: { Taille: 'Portables jusqu’à 15,6"', 'Poche tablette': 'Jusqu’à 11"', Matière: 'Polyester déperlant' },
    options: [],
  },
  {
    slug: 'coque-ipad-11', sku: 'ACC-COQ-IPD11', name: 'Coque Smart Folio pour iPad 11"', brand: 'Apple',
    category: 'accessoires', price: 49000, stock: 11, weight_kg: 0.15, color: '#6d8fc9',
    short: 'Protège l’avant et l’arrière, sert de support, veille automatique.',
    specs: { Compatibilité: 'iPad 11" (A16)', Fonctions: 'Support, veille et réveil automatiques' },
    options: [],
  },
];

const PRODUCT_COLS = `(slug, sku, name, brand, category_id, short_description, description, price_ht, stock, weight_kg, specs, options,
  maintenance_months, warranty_months, quote_only, featured, model_color)`;
const productValues = (p, catId) => [
  p.slug, p.sku, p.name, p.brand, catId[p.category], p.short,
  `${p.short} Produit neuf, livré avec sa facture et sa garantie constructeur.`,
  htFromTtc(p.price), p.stock, p.weight_kg, JSON.stringify(p.specs), JSON.stringify(p.options || []),
  12, 12, p.quote_only ? 1 : 0, p.featured ? 1 : 0, p.color || '',
];

export function seed({ reset = false } = {}) {
  const already = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (already && !reset) return false;

  tx(() => {
    if (reset) {
      db.exec(`DELETE FROM tickets; DELETE FROM quotes; DELETE FROM order_items; DELETE FROM orders;
               DELETE FROM sessions; DELETE FROM users; DELETE FROM products; DELETE FROM categories; DELETE FROM promo_codes;`);
    }
    const insCat = db.prepare('INSERT INTO categories (slug, name, description) VALUES (?, ?, ?)');
    for (const c of categories) insCat.run(...c);
    const catId = Object.fromEntries(db.prepare('SELECT id, slug FROM categories').all().map((c) => [c.slug, c.id]));
    const insProd = db.prepare(`INSERT INTO products ${PRODUCT_COLS} VALUES (${Array(17).fill('?').join(',')})`);
    for (const p of products) insProd.run(...productValues(p, catId));

    db.prepare('INSERT INTO promo_codes (code, percent, active, valid_until) VALUES (?, ?, 1, ?)').run('BIENVENUE5', 5, '2027-12-31');

    // Administrateur de départ : seulement si ADMIN_EMAIL et ADMIN_PASSWORD sont fournis (jamais de mot de passe par défaut).
    // Sinon : créer son compte sur la boutique, puis « npm.cmd run admin -- son@email.com ».
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
      db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES (?, ?, 'Admin', 'ALYSTORETECH', 'admin')`)
        .run(adminEmail.toLowerCase(), hashPassword(adminPassword));
    }
  });
  setMeta('currency', CURRENCY);
  return true;
}

/** Ajoute les catégories et produits d'exemple absents, sans toucher aux données existantes. */
export function syncCatalog() {
  let added = 0;
  tx(() => {
    const insCat = db.prepare('INSERT OR IGNORE INTO categories (slug, name, description) VALUES (?, ?, ?)');
    for (const c of categories) added += insCat.run(...c).changes;
    const catId = Object.fromEntries(db.prepare('SELECT id, slug FROM categories').all().map((c) => [c.slug, c.id]));
    const insProd = db.prepare(`INSERT OR IGNORE INTO products ${PRODUCT_COLS} VALUES (${Array(17).fill('?').join(',')})`);
    for (const p of products) added += insProd.run(...productValues(p, catId)).changes;
  });
  return added;
}

const EUR_TO_XOF = 655.957; // parité fixe euro / franc CFA

/**
 * Passage d'une base créée en euros (centimes) au franc CFA :
 * les produits d'exemple reprennent leurs prix FCFA, les montants existants sont convertis à la parité fixe.
 */
export function migrateCurrency() {
  if (getMeta('currency') === CURRENCY) return false;
  const conv = (cents) => Math.round((Number(cents) / 100) * EUR_TO_XOF);
  tx(() => {
    const updSeed = db.prepare('UPDATE products SET price_ht = ?, options = ?, model_color = ?, warranty_months = 12 WHERE slug = ?');
    const seeded = new Set();
    for (const p of products) {
      updSeed.run(htFromTtc(p.price), JSON.stringify(p.options || []), p.color || '', p.slug);
      seeded.add(p.slug);
    }
    for (const p of db.prepare('SELECT id, slug, price_ht, options FROM products').all()) {
      if (seeded.has(p.slug)) continue;
      const options = JSON.parse(p.options || '[]').map((o) => ({ ...o, price_ht: conv(o.price_ht) }));
      db.prepare('UPDATE products SET price_ht = ?, options = ? WHERE id = ?').run(conv(p.price_ht), JSON.stringify(options), p.id);
    }
    for (const o of db.prepare('SELECT * FROM orders').all()) {
      const total_ht = conv(o.total_ht);
      const total_ttc = conv(o.total_ttc);
      db.prepare(`UPDATE orders SET shipping_ht = ?, subtotal_ht = ?, discount_ht = ?, total_ht = ?, vat = ?, total_ttc = ? WHERE id = ?`)
        .run(conv(o.shipping_ht), conv(o.subtotal_ht), conv(o.discount_ht), total_ht, total_ttc - total_ht, total_ttc, o.id);
    }
    db.exec(`UPDATE orders SET shipping_method = 'dakar' WHERE shipping_method IN ('colissimo', 'pallet');
             UPDATE orders SET shipping_method = 'regions' WHERE shipping_method IN ('express', 'install');`);
    for (const i of db.prepare('SELECT id, unit_price_ht FROM order_items').all()) {
      db.prepare('UPDATE order_items SET unit_price_ht = ? WHERE id = ?').run(conv(i.unit_price_ht), i.id);
    }
  });
  setMeta('currency', CURRENCY);
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const done = seed({ reset: process.argv.includes('--reset') });
  console.log(done ? 'Base remplie avec le catalogue d’exemple.' : 'Base déjà remplie (utilisez --reset pour repartir de zéro).');
}
