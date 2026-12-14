import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Admin accounts. Passwords are stored as scrypt hashes in
 * database/admins.json. The first account is created at server start and its
 * password is written once to database/admin-login.txt.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
// Tests point INTERA_DATA_DIR at a temporary folder.
const dataDir = process.env.INTERA_DATA_DIR
  ? path.resolve(process.env.INTERA_DATA_DIR)
  : path.resolve(here, '../../database');
const adminFile = path.join(dataDir, 'admins.json');
const loginFile = path.join(dataDir, 'admin-login.txt');

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}

function readAll() {
  try {
    const raw = JSON.parse(fs.readFileSync(adminFile, 'utf8'));
    return Array.isArray(raw?.admins) ? raw.admins : [];
  } catch {
    return [];
  }
}

function writeAll(admins) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(adminFile, JSON.stringify({ admins }, null, 2));
}

export function listAdmins() {
  return readAll().map((a) => ({ username: a.username, createdAt: a.createdAt }));
}

export function createAdmin(username, password) {
  const name = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(name)) {
    return { ok: false, error: 'Username: 3-32 characters, lower case letters, numbers, dot, dash.' };
  }
  if (String(password || '').length < 8) {
    return { ok: false, error: 'Password needs at least 8 characters.' };
  }
  const admins = readAll();
  if (admins.some((a) => a.username === name)) return { ok: false, error: 'That username is taken.' };
  const salt = crypto.randomBytes(16).toString('hex');
  admins.push({ username: name, salt, hash: hashPassword(password, salt), createdAt: Date.now() });
  writeAll(admins);
  return { ok: true, username: name };
}

export function setAdminPassword(username, password) {
  const name = String(username || '').trim().toLowerCase();
  if (String(password || '').length < 8) return { ok: false, error: 'Password needs at least 8 characters.' };
  const admins = readAll();
  const admin = admins.find((a) => a.username === name);
  if (!admin) return { ok: false, error: 'Unknown admin.' };
  admin.salt = crypto.randomBytes(16).toString('hex');
  admin.hash = hashPassword(password, admin.salt);
  writeAll(admins);
  return { ok: true };
}

export function verifyAdmin(username, password) {
  const name = String(username || '').trim().toLowerCase();
  const admin = readAll().find((a) => a.username === name);
  if (!admin) return false;
  const check = Buffer.from(hashPassword(password, admin.salt), 'hex');
  const stored = Buffer.from(admin.hash, 'hex');
  return check.length === stored.length && crypto.timingSafeEqual(check, stored);
}

/** Create the first admin when no account exists. Returns the new credentials once. */
export function ensureDefaultAdmin() {
  if (readAll().length) return null;
  const username = String(process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const result = createAdmin(username, password);
  if (!result.ok) return null;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(loginFile, `INTERA admin login\nusername: ${username}\npassword: ${password}\n`);
  } catch {
    /* the console message below still shows the password */
  }
  return { username, password };
}
