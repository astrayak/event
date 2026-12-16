import { config } from '../config.js';
import { emitToOperators, emitToSession } from '../realtime.js';
import {
  assignIdentificationColors,
  clearIdentificationColors,
  deviceView,
  disconnectDevice,
  getDevice,
  getDeviceBySocket,
  listDevices,
  listFaces,
  paletteColor,
  registerDevice,
  setDeviceFace,
  touchDevice
} from '../services/deviceService.js';
import { getSession, getSessionByCode } from '../services/sessionService.js';
import { applySeatColors, nextFreeSeat, seatView } from '../services/seatService.js';
import { stageTokenFor, validStageToken } from '../services/authService.js';
import { saveSoon } from '../services/sessionStore.js';
import { applyVisual, buildVisual, instructionFor, lightsOff } from '../services/visualService.js';

const MAX_FACE_CHARS = 500000;

/** Keep only a small inline image; anything else is ignored. */
function cleanFace(image) {
  if (typeof image !== 'string') return null;
  if (image.length > MAX_FACE_CHARS) return null;
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return null;
  return image;
}

/** Public snapshot of a session, used by the dashboard. */
export function sessionState(session) {
  return {
    id: session.id,
    code: session.code,
    name: session.name,
    createdAt: session.createdAt,
    status: session.status,
    capacity: session.capacity,
    seatRows: session.seatRows || null,
    seats: seatView(session),
    faceStyle: session.faceStyle || null,
    faceSlots: session.faceSlots || {},
    seatMap: session.seatMap || {},
    broadcast: session.broadcast || null,
    slides: session.slides ? { assetId: session.slides.assetId, urls: session.slides.urls, total: session.slides.total } : null,
    show: session.show || null,
    launch: session.launch
      ? { active: true, startAt: session.launch.startAt, endsAt: session.launch.endsAt }
      : null,
    identification: session.identification,
    visual: session.visual,
    logo: session.logo
      ? {
          cols: session.logo.cols,
          rows: session.logo.rows,
          cells: session.logo.cells,
          background: session.logo.background || '#000000',
          hasImage: true,
          updatedAt: session.logo.updatedAt
        }
      : null,
    calibration: session.calibration,
    cvStatus: session.cvStatus,
    faces: listFaces(session.id).length,
    joinUrl: `${config.baseUrl}/audience/?code=${session.code}`,
    stageToken: stageTokenFor(session.id),
    devices: listDevices(session.id).map(deviceView)
  };
}

export function broadcastSession(session) {
  const state = sessionState(session);
  emitToOperators(session.id, 'session:state', state);
  // Every change is saved to disk a moment later.
  saveSoon();
  return state;
}

/** Send the current instruction to one device or to all devices in a session. */
export function pushVisual(session, onlyDevice = null) {
  const devices = onlyDevice ? [onlyDevice] : listDevices(session.id);
  for (const device of devices) {
    if (!device.socketId) continue;
    emitToSession(session.id, 'visual:update', {
      deviceId: device.id,
      instruction: instructionFor(session, device)
    });
  }
}

export function startIdentification(session) {
  const devices = assignIdentificationColors(session.id);
  session.identification = { active: true, startedAt: Date.now() };
  for (const device of devices) {
    const color = paletteColor(device.colorCode);
    if (!device.socketId) continue;
    emitToSession(session.id, 'identification:update', {
      deviceId: device.id,
      active: true,
      colorCode: device.colorCode,
      colorHex: color ? color.hex : '#ffffff'
    });
  }
  broadcastSession(session);
  return devices;
}

export function stopIdentification(session) {
  session.identification = { active: false, stoppedAt: Date.now() };
  clearIdentificationColors(session.id);
  for (const device of listDevices(session.id)) {
    if (!device.socketId) continue;
    emitToSession(session.id, 'identification:update', {
      deviceId: device.id,
      active: false
    });
  }
  broadcastSession(session);
}

/**
 * Turn the lights on. When the lights are off, every phone first shows a
 * 5 second countdown ("Angkat layar HP ke atas") so the audience can raise
 * the screens before the show starts. Changing colour while the lights are
 * on applies at once.
 */
export function requestLights(session, input, { delayMs = config.launchCountdownMs } = {}) {
  const built = buildVisual(session, input);
  if (!built.ok) return built;

  const needsCountdown = lightsOff(session) && delayMs > 0;
  cancelLaunch(session, false);

  if (!needsCountdown) {
    applyVisual(session, built.visual);
    // The lights take the stage back from the face wall.
    session.show = null;
    pushVisual(session);
    broadcastSession(session);
    return { ...built, countdownMs: 0 };
  }

  const startAt = Date.now();
  const endsAt = startAt + delayMs;
  session.launch = { active: true, startAt, endsAt };
  session.pendingVisual = built.visual;
  emitToSession(session.id, 'launch:countdown', {
    startAt,
    endsAt,
    delayMs,
    serverTime: startAt,
    message: 'Angkat layar HP ke atas'
  });
  broadcastSession(session);

  session.launchTimer = setTimeout(() => {
    session.launchTimer = null;
    session.launch = null;
    if (!session.pendingVisual) return;
    applyVisual(session, session.pendingVisual);
    session.pendingVisual = null;
    session.show = null;
    pushVisual(session);
    broadcastSession(session);
    emitToSession(session.id, 'launch:live', { at: Date.now() });
  }, delayMs);

  return { ...built, countdownMs: delayMs, startAt, endsAt };
}

/** Stop a running countdown. The pending lights are thrown away. */
export function cancelLaunch(session, notify = true) {
  if (session.launchTimer) clearTimeout(session.launchTimer);
  session.launchTimer = null;
  session.pendingVisual = null;
  if (session.launch?.active) {
    session.launch = null;
    if (notify) emitToSession(session.id, 'launch:cancel', {});
  }
}

export function initSocket(io) {
  io.on('connection', (socket) => {
    // ---- audience device -------------------------------------------------
    socket.on('device:join', (payload, ack) => {
      try {
        const session = getSessionByCode(payload?.code) || getSession(payload?.sessionId || '');
        if (!session) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Room tidak ditemukan. Scan QR code lagi dari layar panggung.' });
          }
          return;
        }

        const preferredId = payload?.deviceId;
        const existing = preferredId ? getDevice(preferredId) : null;
        const returning = Boolean(existing && existing.sessionId === session.id);
        const seat = nextFreeSeat(session, returning ? { keepDeviceId: existing.id } : {});
        if (seat === null) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Maaf, semua kursi sudah terisi.' });
          }
          return;
        }

        const device = registerDevice({
          sessionId: session.id,
          socketId: socket.id,
          preferredId,
          userAgent: payload?.userAgent || socket.handshake.headers['user-agent'],
          seat
        });
        if (!device) {
          if (typeof ack === 'function') ack({ ok: false, error: 'HP ini tidak bisa didaftarkan.' });
          return;
        }
        socket.join(`session:${session.id}`);
        applySeatColors(session);

        const color = device.colorCode ? paletteColor(device.colorCode) : null;
        if (typeof ack === 'function') {
          ack({
            ok: true,
            deviceId: device.id,
            sessionId: session.id,
            sessionName: session.name,
            code: session.code,
            seat: device.seat,
            seatNumber: Number.isInteger(device.seat) ? device.seat + 1 : null,
            seatColor: device.seatColor,
            capacity: session.capacity,
            layout: seatView(session).layout,
            show: session.show || null,
            faces: listFaces(session.id).length,
            hasFace: Boolean(device.faceImage),
            launched: Boolean(device.launchedAt),
            launch: session.launch
              ? { active: true, startAt: session.launch.startAt, endsAt: session.launch.endsAt, message: 'Angkat layar HP ke atas' }
              : null,
            identification: {
              active: Boolean(session.identification.active && color),
              colorCode: device.colorCode,
              colorHex: color ? color.hex : null
            },
            instruction: instructionFor(session, device),
            serverTime: Date.now()
          });
        }

        broadcastSession(session);
      } catch (error) {
        console.error('[socket] device:join failed', error);
        if (typeof ack === 'function') ack({ ok: false, error: 'Server gagal mendaftarkan HP. Coba lagi.' });
      }
    });

    // A phone pressed Launch and sent a selfie.
    socket.on('device:launch', (payload, ack) => {
      const device = getDeviceBySocket(socket.id);
      if (!device) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Belum terhubung ke room.' });
        return;
      }
      const session = getSession(device.sessionId);
      if (!session) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Room sudah tidak ada.' });
        return;
      }
      const image = cleanFace(payload?.image);
      setDeviceFace(device, image);
      emitToOperators(session.id, 'face:update', {
        deviceId: device.id,
        seat: device.seat,
        image,
        at: device.launchedAt
      });
      broadcastSession(session);
      if (typeof ack === 'function') ack({ ok: true, launchedAt: device.launchedAt, serverTime: Date.now() });
    });

    socket.on('device:heartbeat', () => {
      touchDevice(getDeviceBySocket(socket.id));
    });

    socket.on('device:leave', () => {
      const device = disconnectDevice(socket.id);
      if (!device) return;
      const session = getSession(device.sessionId);
      if (session) broadcastSession(session);
    });

    socket.on('time:ping', (payload, ack) => {
      if (typeof ack === 'function') {
        ack({ clientTime: payload?.clientTime ?? null, serverTime: Date.now() });
      }
    });

    // ---- operator dashboard ---------------------------------------------
    socket.on('operator:join', (payload) => {
      const session = getSession(payload?.sessionId);
      if (!session) return;
      const allowed = socket.data?.admin || socket.data?.stageSession === session.id;
      if (!allowed) return;
      socket.join(`operators:${session.id}`);
      socket.emit('session:state', sessionState(session));
      socket.emit('faces:list', listFaces(session.id));
    });

    socket.on('operator:leave', (payload) => {
      if (payload?.sessionId) socket.leave(`operators:${payload.sessionId}`);
    });

    socket.on('disconnect', () => {
      const device = disconnectDevice(socket.id);
      if (!device) return;
      const session = getSession(device.sessionId);
      if (session) {
        socket.nsp.to(`operators:${device.sessionId}`).emit('session:state', sessionState(session));
      }
    });
  });
}
