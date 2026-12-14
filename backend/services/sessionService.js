import crypto from 'node:crypto';

/**
 * Session storage. Rooms live in memory while the server runs and are saved
 * to database/sessions.json after every change (see sessionStore.js).
 */
const sessions = new Map();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length = 5) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

function uniqueCode() {
  for (let i = 0; i < 50; i += 1) {
    const code = randomCode();
    if (![...sessions.values()].some((s) => s.code === code)) return code;
  }
  throw new Error('Cannot allocate a unique join code');
}

export function createSession({ name, capacity }) {
  const session = {
    id: crypto.randomBytes(6).toString('hex'),
    code: uniqueCode(),
    name: (name || 'Untitled event').slice(0, 80),
    createdAt: Date.now(),
    capacity: Number.isInteger(Number(capacity)) && Number(capacity) > 0 ? Number(capacity) : 20,
    // Custom seat rows. null means "use capacity as one simple grid".
    seatRows: null,
    // Where the guest photos sit on the stage LED.
    faceStyle: { x: 50, y: 50, size: 100, gap: 0, mode: 'grid' },
    // One photo moved by hand: deviceId -> {x, y, size} in percent.
    faceSlots: {},
    // Seat placed by hand on the stage map: seatIndex -> {x, y} in percent.
    seatMap: {},
    // Text, image or slides on the projector.
    broadcast: null,
    slides: null,
    identification: { active: false },
    visual: { type: 'idle', params: {} },
    logo: null,
    calibration: null,
    // 'faces' shows the guest photos big on the stage, null shows the lights.
    show: null,
    launch: null,
    launchTimer: null,
    pendingVisual: null,
    cvStatus: { seenAt: 0, camera: null }
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(id) {
  return sessions.get(id) || null;
}

export function getSessionByCode(code) {
  if (!code) return null;
  const wanted = String(code).trim().toUpperCase();
  return [...sessions.values()].find((s) => s.code === wanted) || null;
}

export function listSessions() {
  return [...sessions.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export function deleteSession(id) {
  const session = sessions.get(id);
  if (session?.launchTimer) clearTimeout(session.launchTimer);
  return sessions.delete(id);
}

/** Replace every room, used when saved rooms are loaded at start. */
export function replaceSessions(list) {
  sessions.clear();
  for (const session of list || []) {
    sessions.set(session.id, {
      ...session,
      launch: null,
      launchTimer: null,
      pendingVisual: null,
      cvStatus: session.cvStatus || { seenAt: 0, camera: null }
    });
  }
  return sessions.size;
}
