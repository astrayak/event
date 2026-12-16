import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

/**
 * Admin session cookie. The cookie holds "username.expires.signature"; the
 * signature is an HMAC with a secret kept in database/.secret.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDirEnv = process.env.LUMORA_DATA_DIR || process.env.INTERA_DATA_DIR;
const dataDir = dataDirEnv ? path.resolve(dataDirEnv) : path.resolve(here, '../../database');
const secretFile = path.join(dataDir, '.secret');

export const COOKIE_NAME = 'lumora_admin';
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let cachedSecret = null;

function secret() {
  if (cachedSecret) return cachedSecret;
  if (process.env.ADMIN_SECRET) {
    cachedSecret = process.env.ADMIN_SECRET;
    return cachedSecret;
  }
  try {
    cachedSecret = fs.readFileSync(secretFile, 'utf8').trim();
    if (cachedSecret) return cachedSecret;
  } catch {
    /* create one below */
  }
  cachedSecret = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(secretFile, cachedSecret);
  } catch {
    /* still works for this process */
  }
  return cachedSecret;
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex');
}

export function signToken(username, expires = Date.now() + MAX_AGE_MS) {
  const payload = `${username}.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function readToken(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const [username, expires, signature] = parts;
  const expected = sign(`${username}.${expires}`);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null;
  if (!Number(expires) || Number(expires) < Date.now()) return null;
  return { username };
}

/**
 * A key for one projector page. OBS Browser sources have their own cookie jar,
 * so the stage link carries this key instead of needing the admin cookie.
 */
export function stageTokenFor(sessionId) {
  if (!sessionId) return '';
  return crypto.createHmac('sha256', secret()).update(`stage:${sessionId}`).digest('hex');
}

export function validStageToken(sessionId, token) {
  if (!sessionId || !token) return false;
  const expected = Buffer.from(stageTokenFor(sessionId));
  const given = Buffer.from(String(token));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export function cookieValue(cookieHeader, name) {
  if (!cookieHeader) return null;
  for (const part of String(cookieHeader).split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Admin behind this request, or null. Set ADMIN_AUTH=off to skip the login. */
export function adminFromRequest(request) {
  if (!config.adminAuth) return { username: 'open-access' };
  return readToken(cookieValue(request.headers?.cookie, COOKIE_NAME));
}

export function requireAdmin(req, res, next) {
  const admin = adminFromRequest(req);
  if (!admin) return res.status(401).json({ error: 'Masuk sebagai admin dulu.' });
  req.admin = admin;
  next();
}

export function setAdminCookie(res, username) {
  const token = signToken(username);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(MAX_AGE_MS / 1000)}`
  );
}

export function clearAdminCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}
