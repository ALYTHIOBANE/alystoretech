import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';

const SESSION_DAYS = 30;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function createSession(userId) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString()); // ménage
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  return token;
}

export function deleteSession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    firstName: u.first_name,
    lastName: u.last_name,
    company: u.company,
    phone: u.phone,
    role: u.role,
  };
}

/** Lit le jeton "Authorization: Bearer ..." et attache req.user si valide. */
export function loadUser(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  req.user = null;
  req.token = token;
  if (token) {
    const now = Date.now();
    const row = db
      .prepare(
        `SELECT u.*, s.expires_at AS session_expires_at FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > ?`
      )
      .get(token, new Date(now).toISOString());
    if (row) {
      // Session glissante : un client qui utilise le site ou l'application reste connecté.
      // Prolongée de SESSION_DAYS quand il reste moins de la moitié de la durée.
      if (Date.parse(row.session_expires_at) - now < (SESSION_DAYS / 2) * 864e5) {
        db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?')
          .run(new Date(now + SESSION_DAYS * 864e5).toISOString(), token);
      }
      delete row.session_expires_at;
      req.user = row;
    }
  }
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Connexion requise.' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Connexion requise.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
  next();
}
