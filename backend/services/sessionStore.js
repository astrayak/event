import fs from 'node:fs';
import { listSessions, replaceSessions } from './sessionService.js';
import { listAllDevices, replaceDevices } from './deviceService.js';
import { applySeatColors } from './seatService.js';
import { assignLogoColors } from './visualService.js';
import { readStore, writeStore } from './storeService.js';

/**
 * Save rooms, settings and guest photos to database/sessions.json.
 * Saving is debounced: many changes in a row write the file once.
 * If the file would get very big, old guest photos are dropped first.
 */
const SAVE_DELAY_MS = 700;
const MAX_STORE_CHARS = 24_000_000;

let timer = null;
let saving = false;

function plainSession(session) {
  return {
    id: session.id,
    code: session.code,
    name: session.name,
    createdAt: session.createdAt,
    status: session.status || null,
    capacity: session.capacity,
    seatRows: session.seatRows || null,
    identification: session.identification || { active: false },
    visual: session.visual || { type: 'idle', params: {} },
    logo: session.logo || null,
    calibration: session.calibration || null,
    show: session.show || null,
    faceStyle: session.faceStyle || null,
    faceSlots: session.faceSlots || {},
    seatMap: session.seatMap || {},
    broadcast: session.broadcast || null,
    slides: session.slides || null
  };
}

function plainDevice(device, withFace) {
  return {
    id: device.id,
    sessionId: device.sessionId,
    joinedAt: device.joinedAt,
    userAgent: device.userAgent,
    seat: device.seat,
    seatColor: device.seatColor,
    launchedAt: device.launchedAt || 0,
    logoColor: device.logoColor || null,
    position: device.position || null,
    confidence: device.confidence || 0,
    source: device.source || null,
    positionUpdatedAt: device.positionUpdatedAt || 0,
    faceImage: withFace ? device.faceImage || null : null
  };
}

function buildPayload() {
  const sessions = listSessions().map(plainSession);
  let devices = listAllDevices().map((d) => plainDevice(d, true));

  let text = JSON.stringify({ savedAt: Date.now(), sessions, devices });
  if (text.length > MAX_STORE_CHARS) {
    // Keep the rooms; drop guest photos, oldest first, until it fits.
    devices = [...devices].sort((a, b) => a.joinedAt - b.joinedAt);
    let i = 0;
    while (text.length > MAX_STORE_CHARS && i < devices.length) {
      devices[i].faceImage = null;
      i += 1;
      text = JSON.stringify({ savedAt: Date.now(), sessions, devices });
    }
  }
  return text;
}

/** Write the file now. */
export function saveNow() {
  if (saving) return;
  saving = true;
  clearTimeout(timer);
  timer = null;
  try {
    writeStore(JSON.parse(buildPayload()));
  } catch (error) {
    console.error('[store] save failed', error.message);
  } finally {
    saving = false;
  }
}

/** Write soon; many quick changes become one file write. */
export function saveSoon() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    saveNow();
  }, SAVE_DELAY_MS);
}

/** Put the saved rooms back after a restart. */
export function restoreStore() {
  const saved = readStore();
  if (!saved) return { sessions: 0, devices: 0 };

  const sessionList = (saved.sessions || []).filter((s) => s?.id && s?.code);
  replaceSessions(sessionList);

  const deviceList = (saved.devices || [])
    .filter((d) => d?.id && d?.sessionId && sessionList.some((s) => s.id === d.sessionId))
    .map((d) => ({ ...d, connected: false, socketId: null }));
  replaceDevices(deviceList);

  // Seat colours and image-grid cells are derived data; rebuild them so a
  // restarted server shows the same colours before any phone reconnects.
  for (const session of sessionList) {
    const live = listSessions().find((s) => s.id === session.id);
    if (!live) continue;
    applySeatColors(live);
    if (live.logo) assignLogoColors(live);
  }

  return { sessions: sessionList.length, devices: deviceList.length };
}

/** Save when the server stops, so nothing is lost. */
export function installExitSave() {
  const stop = () => {
    saveNow();
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

/** Remove the slides folder for one room when the room is deleted. */
export function removeSlides(sessionId, dir) {
  if (!sessionId || !dir) return;
  try {
    fs.rmSync(`${dir}/${sessionId}`, { recursive: true, force: true });
  } catch {
    /* nothing to remove */
  }
}
