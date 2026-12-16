import express from 'express';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { PALETTE } from '../services/palette.js';
import { createSession, deleteSession, getSession, listSessions } from '../services/sessionService.js';
import {
  deviceView,
  getDevice,
  listDevices,
  listFaces,
  removeDevice
} from '../services/deviceService.js';
import { applyDetections, clearPositions, setManualPosition } from '../services/mappingService.js';
import {
  applySeatColors,
  assignSeatsFromPositions,
  moveDeviceSeat,
  seatView,
  setCapacity,
  setSeatRows
} from '../services/seatService.js';
import { importSlides, removeDeck } from '../services/slideService.js';
import { saveNow, saveSoon, removeSlides } from '../services/sessionStore.js';
import { slidesDir } from '../services/storeService.js';
import { requireAdmin } from '../services/authService.js';
import { assignLogoColors, setVisual } from '../services/visualService.js';
import {
  broadcastSession,
  cancelLaunch,
  pushVisual,
  requestLights,
  sessionState,
  startIdentification,
  stopIdentification
} from '../socket/index.js';

export function apiRouter() {
  const router = express.Router();

  // ---- public -----------------------------------------------------------
  router.get('/config', (req, res) => {
    res.json({ baseUrl: config.baseUrl, cvStreamUrl: config.cvStreamUrl, palette: PALETTE });
  });

  router.get('/cv/palette', (req, res) => {
    res.json({ palette: PALETTE, deviceTimeoutMs: config.deviceTimeoutMs });
  });

  // The Python module posts what the camera sees. It runs on this machine.
  router.post('/cv/detections', (req, res) => {
    const session = getSession(req.body?.sessionId);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const detections = Array.isArray(req.body?.detections) ? req.body.detections.slice(0, 200) : [];
    const result = applyDetections(session.id, detections);
    session.cvStatus = {
      seenAt: Date.now(),
      camera: req.body?.camera || 'unknown',
      fps: Number(req.body?.fps) || null,
      blobs: detections.length,
      matched: result.matched.length
    };
    assignLogoColors(session);
    // During identification the camera can also put guests in their seats.
    const seated = session.identification?.active ? assignSeatsFromPositions(session) : 0;
    if (seated && (session.visual.type === 'logo' || session.visual.type === 'image' || session.visual.type === 'seats')) {
      pushVisual(session);
    }
    const state = broadcastSession(session);
    res.json({ ok: true, matched: result.matched, ignored: result.ignored.length, seated, state });
  });

  // ---- everything below needs the admin login ---------------------------
  const admin = express.Router();
  admin.use(requireAdmin);

  admin.get('/sessions', (req, res) => {
    res.json(
      listSessions().map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        createdAt: s.createdAt,
        status: s.status,
        capacity: s.capacity,
        seats: seatView(s).occupied,
        devices: listDevices(s.id).filter((d) => d.connected).length
      }))
    );
  });

  admin.post('/sessions', (req, res) => {
    const session = createSession({ name: req.body?.name, capacity: req.body?.capacity });
    saveSoon();
    res.status(201).json({ ...session, joinUrl: `${config.baseUrl}/audience/?code=${session.code}` });
  });

  admin.get('/sessions/:id', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    res.json({
      ...sessionState(session),
      logoCells: session.logo ? session.logo.cells : null,
      joinUrl: `${config.baseUrl}/audience/?code=${session.code}`
    });
  });

  admin.delete('/sessions/:id', (req, res) => {
    if (!deleteSession(req.params.id)) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    removeSlides(req.params.id, slidesDir);
    saveNow();
    res.json({ ok: true });
  });

  admin.get('/sessions/:id/qr', async (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const url = `${config.baseUrl}/audience/?code=${session.code}`;
    try {
      const png = await QRCode.toBuffer(url, { width: 512, margin: 1, errorCorrectionLevel: 'M' });
      res.type('png').send(png);
    } catch (error) {
      console.error('[api] QR failed', error);
      res.status(500).json({ error: 'QR code gagal dibuat.' });
    }
  });

  admin.get('/sessions/:id/show', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    res.json({ show: session.show || null });
  });

  admin.get('/sessions/:id/faces', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    res.json({ faces: listFaces(session.id) });
  });

  // Custom seat structure: one line per row, e.g. "VIP 8" then "A 12".
  admin.post('/sessions/:id/seat-rows', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const input = req.body?.text ?? req.body?.rows;
    const clear = req.body?.clear === true || input === '' || (Array.isArray(input) && input.length === 0);
    if (clear) {
      session.seatRows = null;
      applySeatColors(session);
      if (session.visual?.type === 'seats') pushVisual(session);
      broadcastSession(session);
      return res.json({ ok: true, capacity: session.capacity, seatRows: null, seats: seatView(session) });
    }
    const result = setSeatRows(session, input);
    if (!result.ok) return res.status(400).json({ error: result.error });
    if (session.visual?.type === 'seats') pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, capacity: session.capacity, seatRows: session.seatRows, seats: seatView(session) });
  });

  // Put one seat where the operator wants it (x, y in percent of the stage).
  admin.post('/sessions/:id/seat-map', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const map = session.seatMap && typeof session.seatMap === 'object' ? { ...session.seatMap } : {};
    if (req.body?.clear === true) {
      session.seatMap = {};
      broadcastSession(session);
      return res.json({ ok: true, seatMap: {} });
    }
    const seat = Math.round(Number(req.body?.seat));
    if (!Number.isInteger(seat) || seat < 0 || seat >= session.capacity) {
      return res.status(400).json({ error: 'Nomor kursi tidak ada di room ini.' });
    }
    if (req.body?.reset === true) {
      delete map[seat];
      session.seatMap = map;
      broadcastSession(session);
      return res.json({ ok: true, seatMap: map });
    }
    const clamp = (value, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(99, Math.max(1, Math.round(n * 10) / 10)) : fallback;
    };
    map[seat] = { x: clamp(req.body?.x, 50), y: clamp(req.body?.y, 85) };
    session.seatMap = map;
    broadcastSession(session);
    res.json({ ok: true, seatMap: map });
  });

  // Move one guest photo on the LED by hand (x, y, size in percent).
  admin.post('/sessions/:id/face-slots', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const slots = session.faceSlots && typeof session.faceSlots === 'object' ? { ...session.faceSlots } : {};
    if (req.body?.clear === true) {
      session.faceSlots = {};
      broadcastSession(session);
      return res.json({ ok: true, faceSlots: {} });
    }
    const deviceId = String(req.body?.deviceId || '');
    if (!deviceId) return res.status(400).json({ error: 'Pilih foto dulu.' });
    if (req.body?.reset === true) {
      delete slots[deviceId];
      session.faceSlots = slots;
      broadcastSession(session);
      return res.json({ ok: true, faceSlots: slots });
    }
    const clamp = (value, min, max, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : fallback;
    };
    const current = slots[deviceId] || { x: 50, y: 50, size: 20 };
    slots[deviceId] = {
      x: clamp(req.body?.x, 0, 100, current.x),
      y: clamp(req.body?.y, 0, 100, current.y),
      size: clamp(req.body?.size, 5, 100, current.size)
    };
    session.faceSlots = slots;
    broadcastSession(session);
    res.json({ ok: true, faceSlots: slots });
  });

  // Where the guest photos sit on the stage LED.
  admin.post('/sessions/:id/face-style', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const clamp = (value, min, max, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
    };
    const current = session.faceStyle || { x: 50, y: 50, size: 100, gap: 0, mode: 'grid' };
    session.faceStyle = {
      x: clamp(req.body?.x, 0, 100, current.x),
      y: clamp(req.body?.y, 0, 100, current.y),
      size: clamp(req.body?.size, 30, 160, current.size),
      gap: clamp(req.body?.gap, 0, 40, current.gap),
      mode: req.body?.mode === 'row' ? 'row' : 'grid'
    };
    broadcastSession(session);
    res.json({ ok: true, faceStyle: session.faceStyle });
  });

  // Text, image or slides on the projector. kind "off" clears it.
  admin.post('/sessions/:id/broadcast', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const kind = req.body?.kind;
    if (kind === 'off' || !kind) {
      session.broadcast = null;
      broadcastSession(session);
      return res.json({ ok: true, broadcast: null });
    }
    if (kind === 'text') {
      const title = String(req.body?.title || '').trim().slice(0, 120);
      const subtitle = String(req.body?.subtitle || '').trim().slice(0, 200);
      if (!title && !subtitle) return res.status(400).json({ error: 'Isi judul atau subjudul dulu.' });
      session.broadcast = {
        kind: 'text',
        title,
        subtitle,
        position: ['top', 'middle', 'bottom'].includes(req.body?.position) ? req.body.position : 'bottom',
        at: Date.now()
      };
      broadcastSession(session);
      return res.json({ ok: true, broadcast: session.broadcast });
    }
    if (kind === 'slides') {
      if (!session.slides?.urls?.length) return res.status(400).json({ error: 'Belum ada slide yang diunggah.' });
      const index = Math.min(
        session.slides.urls.length - 1,
        Math.max(0, Math.round(Number(req.body?.index) || 0))
      );
      session.broadcast = {
        kind: 'slides',
        assetId: session.slides.assetId,
        urls: session.slides.urls,
        index,
        total: session.slides.urls.length,
        at: Date.now()
      };
      broadcastSession(session);
      return res.json({ ok: true, broadcast: session.broadcast });
    }
    res.status(400).json({ error: 'Jenis tayangan tidak dikenal.' });
  });

  // Upload a PPT (or one image) and turn it into slides for the projector.
  admin.post('/sessions/:id/slides', express.raw({ type: '*/*', limit: '80mb' }), async (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const filename = String(req.query?.name || 'slides.pptx');
    try {
      const oldAsset = session.slides?.assetId || null;
      const deck = await importSlides(session.id, { buffer: req.body, filename });
      if (oldAsset && oldAsset !== deck.assetId) removeDeck(session.id, oldAsset);
      session.slides = { ...deck, name: filename.slice(0, 120), at: Date.now() };
      session.broadcast = {
        kind: 'slides',
        assetId: deck.assetId,
        urls: deck.urls,
        index: 0,
        total: deck.total,
        at: Date.now()
      };
      broadcastSession(session);
      res.json({ ok: true, ...deck, broadcast: session.broadcast });
    } catch (error) {
      console.error('[api] slide import failed', error.message);
      res.status(400).json({ error: error.message });
    }
  });

  admin.delete('/sessions/:id/slides', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    if (session.slides?.assetId) removeDeck(session.id, session.slides.assetId);
    session.slides = null;
    if (session.broadcast?.kind === 'slides') session.broadcast = null;
    broadcastSession(session);
    res.json({ ok: true });
  });

  admin.post('/sessions/:id/capacity', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const result = setCapacity(session, req.body?.capacity);
    if (!result.ok) return res.status(400).json({ error: result.error });
    if (session.visual?.type === 'seats') pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, capacity: session.capacity, seats: seatView(session) });
  });

  // Move a phone to another seat (seat numbers start at 1).
  admin.post('/sessions/:id/devices/:deviceId/seat', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const device = getDevice(req.params.deviceId);
    if (!device || device.sessionId !== session.id) {
      return res.status(404).json({ error: 'HP tidak ditemukan di room ini.' });
    }
    const result = moveDeviceSeat(session, device.id, req.body?.seat);
    if (!result.ok) return res.status(400).json({ error: result.error });
    applySeatColors(session);
    if (session.visual?.type === 'seats') pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, swappedWith: result.swappedWith, seats: seatView(session), device: deviceView(device) });
  });

  // Show the guest photos on the stage (Launch) or go back to the lights.
  admin.post('/sessions/:id/show', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const mode = req.body?.mode === 'faces' ? 'faces' : 'idle';
    session.show = mode === 'faces' ? { mode, startedAt: Date.now() } : null;
    broadcastSession(session);
    res.json({ ok: true, show: session.show });
  });

  admin.get('/sessions/:id/devices', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    res.json(listDevices(session.id).map(deviceView));
  });

  admin.delete('/sessions/:id/devices/:deviceId', (req, res) => {
    const session = getSession(req.params.id);
    const device = getDevice(req.params.deviceId);
    if (!session || !device || device.sessionId !== session.id) {
      return res.status(404).json({ error: 'HP tidak ditemukan di room ini.' });
    }
    removeDevice(device.id);
    broadcastSession(session);
    res.json({ ok: true });
  });

  // Manual position (operator fallback when the camera cannot see a phone).
  admin.post('/sessions/:id/devices/:deviceId/position', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const device = setManualPosition(req.params.deviceId, req.body?.x, req.body?.y);
    if (!device || device.sessionId !== session.id) {
      return res.status(404).json({ error: 'HP tidak ditemukan di room ini.' });
    }
    assignLogoColors(session);
    pushVisual(session, device);
    broadcastSession(session);
    res.json(deviceView(device));
  });

  admin.post('/sessions/:id/positions/clear', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    clearPositions(session.id);
    broadcastSession(session);
    res.json({ ok: true });
  });

  // ---- lights -----------------------------------------------------------
  // Turning the lights on from off runs a short countdown on the phones.
  admin.post('/sessions/:id/lights', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const delayMs = Number.isFinite(Number(req.body?.delayMs)) ? Number(req.body.delayMs) : config.launchCountdownMs;
    const result = requestLights(session, req.body || {}, { delayMs });
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.json({
      ok: true,
      visual: result.visual,
      warnings: result.warnings,
      countdownMs: result.countdownMs,
      endsAt: result.endsAt || null
    });
  });

  admin.post('/sessions/:id/lights/cancel', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    cancelLaunch(session);
    broadcastSession(session);
    res.json({ ok: true });
  });

  // Direct visual change, used by the advanced panel and camera tests.
  admin.post('/sessions/:id/visual', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const result = setVisual(session, req.body);
    if (!result.ok) return res.status(400).json({ error: result.error });
    pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, visual: result.visual, warnings: result.warnings });
  });

  admin.post('/sessions/:id/stop', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    session.identification = { active: false, stoppedAt: Date.now() };
    cancelLaunch(session);
    const result = setVisual(session, { type: 'stop' });
    pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, visual: result.visual });
  });

  admin.post('/sessions/:id/identification/start', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const devices = startIdentification(session);
    res.json({ ok: true, devices: devices.length });
  });

  admin.post('/sessions/:id/identification/stop', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    stopIdentification(session);
    res.json({ ok: true });
  });

  // ---- logo / image grid ------------------------------------------------
  admin.post('/sessions/:id/logo', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    const { cols, rows, cells, background } = req.body || {};
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols > 64 || rows > 64) {
      return res.status(400).json({ error: 'Kolom dan baris harus bilangan bulat 1-64.' });
    }
    if (!Array.isArray(cells) || cells.length !== cols * rows) {
      return res.status(400).json({ error: 'Jumlah warna harus sama dengan kolom × baris.' });
    }
    if (!cells.every((c) => /^#[0-9a-fA-F]{6}$/.test(c))) {
      return res.status(400).json({ error: 'Setiap sel harus warna #rrggbb.' });
    }
    session.logo = {
      cols,
      rows,
      cells: cells.map((c) => c.toLowerCase()),
      background: /^#[0-9a-fA-F]{6}$/.test(background || '') ? background.toLowerCase() : '#000000',
      updatedAt: Date.now()
    };
    const assignment = assignLogoColors(session);
    if (session.visual.type === 'logo' || session.visual.type === 'image') pushVisual(session);
    broadcastSession(session);
    res.json({ ok: true, assignment, cols, rows });
  });

  admin.post('/sessions/:id/calibration', (req, res) => {
    const session = getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Room tidak ditemukan.' });
    if (req.body?.clear) {
      session.calibration = null;
      broadcastSession(session);
      return res.json({ ok: true, calibration: null });
    }
    const corners = req.body?.corners;
    if (!Array.isArray(corners) || corners.length !== 4) {
      return res.status(400).json({ error: 'Kalibrasi butuh 4 titik [{x,y},...] di ruang 0..1.' });
    }
    session.calibration = {
      corners: corners.map((p) => ({ x: Number(p.x), y: Number(p.y) })),
      updatedAt: Date.now()
    };
    broadcastSession(session);
    res.json({ ok: true, calibration: session.calibration });
  });

  router.use(admin);
  return router;
}
