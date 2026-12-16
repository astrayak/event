import crypto from 'node:crypto';
import { config } from '../config.js';
import { PALETTE } from './palette.js';

/**
 * Device registry. A device is one audience phone (or browser tab) that
 * joined a session. Identity is a random server-side id kept in the
 * phone's localStorage, so a reconnect keeps the same device.
 */
const devices = new Map(); // deviceId -> device

function newId() {
  return crypto.randomBytes(8).toString('hex');
}

/**
 * Register a device, or reuse an existing one for the same session.
 * @param {{sessionId: string, socketId: string, preferredId?: string, userAgent?: string}} input
 */
export function registerDevice({ sessionId, socketId, preferredId, userAgent, seat = null }) {
  let device = preferredId ? devices.get(preferredId) : null;
  if (device && device.sessionId !== sessionId) device = null;

  if (device) {
    device.socketId = socketId;
    device.connected = true;
    device.lastSeen = Date.now();
    if (Number.isInteger(seat)) device.seat = seat;
    return device;
  }

  device = {
    id: newId(),
    sessionId,
    socketId,
    connected: true,
    joinedAt: Date.now(),
    lastSeen: Date.now(),
    userAgent: (userAgent || '').slice(0, 200),
    seat: Number.isInteger(seat) ? seat : null,
    seatColor: null,
    faceImage: null,
    launchedAt: 0,
    colorCode: null,
    position: null, // {x: 0..1, y: 0..1} in audience/calibrated space
    confidence: 0,
    source: null, // 'camera' | 'manual'
    positionUpdatedAt: 0,
    logoColor: null
  };
  devices.set(device.id, device);
  return device;
}

export function getDevice(id) {
  return devices.get(id) || null;
}

export function getDeviceBySocket(socketId) {
  return [...devices.values()].find((d) => d.socketId === socketId) || null;
}

export function listAllDevices() {
  return [...devices.values()];
}

/** Replace every device, used when saved rooms are loaded at start. */
export function replaceDevices(list) {
  devices.clear();
  for (const device of list || []) {
    devices.set(device.id, {
      seatColor: null,
      faceImage: null,
      launchedAt: 0,
      colorCode: null,
      position: null,
      confidence: 0,
      source: null,
      positionUpdatedAt: 0,
      logoColor: null,
      joinedAt: Date.now(),
      lastSeen: 0,
      ...device,
      connected: false,
      socketId: null
    });
  }
  return devices.size;
}

export function listDevices(sessionId) {
  return [...devices.values()]
    .filter((d) => d.sessionId === sessionId)
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

export function disconnectDevice(socketId) {
  const device = getDeviceBySocket(socketId);
  if (device) {
    device.connected = false;
    device.socketId = null;
    device.lastSeen = Date.now();
  }
  return device;
}

export function removeDevice(id) {
  return devices.delete(id);
}

export function touchDevice(device) {
  if (!device) return;
  device.lastSeen = Date.now();
}

/** Assign a unique identification colour to every connected device. */
export function assignIdentificationColors(sessionId) {
  const list = listDevices(sessionId).filter((d) => d.connected);
  list.forEach((device, index) => {
    device.colorCode = PALETTE[index % PALETTE.length].code;
  });
  return list;
}

export function clearIdentificationColors(sessionId) {
  listDevices(sessionId).forEach((device) => {
    device.colorCode = null;
  });
}

export function paletteColor(code) {
  return PALETTE.find((p) => p.code === code) || null;
}

/** Public view of a device, safe to send to the browser. */
export function deviceView(device) {
  const color = device.colorCode ? paletteColor(device.colorCode) : null;
  return {
    id: device.id,
    shortId: device.id.slice(0, 4),
    connected: device.connected,
    joinedAt: device.joinedAt,
    lastSeen: device.lastSeen,
    colorCode: device.colorCode,
    colorHex: color ? color.hex : null,
    position: device.position,
    confidence: Number(device.confidence.toFixed(2)),
    source: device.source,
    positionUpdatedAt: device.positionUpdatedAt,
    logoColor: device.logoColor,
    seat: device.seat,
    seatNumber: Number.isInteger(device.seat) ? device.seat + 1 : null,
    seatColor: device.seatColor,
    launched: Boolean(device.launchedAt),
    launchedAt: device.launchedAt || 0,
    hasFace: Boolean(device.faceImage),
    stale: Date.now() - device.lastSeen > config.deviceTimeoutMs
  };
}

/** Store the selfie a phone sends when it presses Launch. */
export function setDeviceFace(device, image) {
  if (!device) return null;
  device.faceImage = image || null;
  device.launchedAt = Date.now();
  return device;
}

/** Devices of one session that sent a face, newest last. */
export function listFaces(sessionId) {
  return listDevices(sessionId)
    .filter((d) => d.faceImage)
    .map((d) => ({ deviceId: d.id, seat: d.seat, image: d.faceImage, at: d.launchedAt }));
}
