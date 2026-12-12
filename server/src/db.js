import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = resolve(root, process.env.DB_FILE || 'data/alystoretech.db');
mkdirSync(dirname(dbFile), { recursive: true });
// Photos envoyées depuis le back office : à côté de la base (dossier exclu de git, à sauvegarder avec elle).
export const uploadsDir = resolve(dirname(dbFile), 'uploads');
mkdirSync(uploadsDir, { recursive: true });

export const db = new DatabaseSync(dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT DEFAULT '',
  category_id INTEGER REFERENCES categories(id),
  short_description TEXT DEFAULT '',
  description TEXT DEFAULT '',
  price_ht INTEGER NOT NULL,            -- en centimes
  stock INTEGER NOT NULL DEFAULT 0,
  weight_kg REAL NOT NULL DEFAULT 0,
  specs TEXT NOT NULL DEFAULT '{}',     -- JSON : caractéristiques techniques
  options TEXT NOT NULL DEFAULT '[]',   -- JSON : [{code, name, price_ht}]
  maintenance_months INTEGER DEFAULT 12,
  warranty_months INTEGER DEFAULT 24,
  quote_only INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  first_name TEXT DEFAULT '',
  last_name TEXT DEFAULT '',
  company TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer', -- customer | admin
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  number TEXT UNIQUE NOT NULL,
  user_id INTEGER REFERENCES users(id),
  email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  address TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  city TEXT NOT NULL,
  shipping_method TEXT NOT NULL,
  shipping_ht INTEGER NOT NULL,
  subtotal_ht INTEGER NOT NULL,
  discount_ht INTEGER NOT NULL DEFAULT 0,
  promo_code TEXT DEFAULT '',
  total_ht INTEGER NOT NULL,
  vat INTEGER NOT NULL,
  total_ttc INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'paid_test',
  status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | preparing | shipped | delivered | cancelled
  tracking_number TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  unit_price_ht INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  options TEXT NOT NULL DEFAULT '[]',
  serial_number TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  product_id INTEGER REFERENCES products(id),
  name TEXT NOT NULL,
  company TEXT DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  message TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new', -- new | sent | accepted | refused
  answer TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  order_item_id INTEGER REFERENCES order_items(id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | in_progress | closed
  answer TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  percent INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  valid_until TEXT
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

// Migrations légères : colonnes ajoutées après la première version.
const productCols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
if (!productCols.includes('model_color')) db.exec(`ALTER TABLE products ADD COLUMN model_color TEXT NOT NULL DEFAULT ''`);
// Photos du produit : JSON [{ file }] (la première est la photo principale)
if (!productCols.includes('images')) db.exec(`ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '[]'`);
// Photo d’illustration de la catégorie (générique, utilisée tant qu’un produit n’a pas sa propre photo) et son crédit
const categoryCols = db.prepare('PRAGMA table_info(categories)').all().map((c) => c.name);
if (!categoryCols.includes('image')) db.exec(`ALTER TABLE categories ADD COLUMN image TEXT NOT NULL DEFAULT ''`);
if (!categoryCols.includes('image_credit')) db.exec(`ALTER TABLE categories ADD COLUMN image_credit TEXT NOT NULL DEFAULT ''`);

// Paiement en ligne : opérateur (wave | paydunya), référence de la session chez lui, n° de transaction, date du paiement
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
for (const [col, def] of [['payment_provider', "TEXT NOT NULL DEFAULT ''"], ['payment_ref', "TEXT NOT NULL DEFAULT ''"], ['payment_tx', "TEXT NOT NULL DEFAULT ''"], ['paid_at', 'TEXT']]) {
  if (!orderCols.includes(col)) db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${def}`);
}

export const getMeta = (key) => db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? null;
export const setMeta = (key, value) =>
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
