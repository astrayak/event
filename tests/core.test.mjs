/**
 * LUMORA core test. Starts a real server on a random port, uses a real
 * Socket.IO client for the audience device, logs in as an admin, and checks
 * the REST + socket flow.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient } from 'socket.io-client';
import { matchColor, PALETTE } from '../backend/services/palette.js';
import { SAFETY } from '../backend/services/visualService.js';

// Keep admin accounts and secrets out of the project folder.
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumora-test-'));
process.env.LUMORA_DATA_DIR = testDataDir;
const { startServer } = await import('../backend/server.js');
const { createAdmin } = await import('../backend/services/adminService.js');
const { stageTokenFor } = await import('../backend/services/authService.js');
const { faceRects } = await import('../frontend/shared/venue.js');

let passed = 0;
let failed = 0;

function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  ok   ${name}`);
    })
    .catch((error) => {
      failed += 1;
      console.log(`  FAIL ${name}\n       ${error.message}`);
    });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout: ${label}`)), ms))
  ]);
}

async function main() {
  const USERNAME = 'tester';
  const PASSWORD = 'test-password-123';
  createAdmin(USERNAME, PASSWORD);

  const { server, io } = await startServer({ port: 0, host: '127.0.0.1' });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  const loginResponse = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD })
  });
  assert.equal(loginResponse.status, 200, 'admin login must work');
  const cookie = String(loginResponse.headers.get('set-cookie') || '').split(';')[0];

  const json = async (pathname, options = {}) => {
    const response = await fetch(`${base}${pathname}`, {
      headers: { 'content-type': 'application/json', cookie },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    return { status: response.status, data: await response.json() };
  };

  console.log('LUMORA core tests');

  // ---- auth -------------------------------------------------------------
  await check('dashboard needs a login', async () => {
    const denied = await fetch(`${base}/api/sessions`, { headers: { 'content-type': 'application/json' } });
    assert.equal(denied.status, 401);
    const page = await fetch(`${base}/dashboard/`, { redirect: 'manual' });
    assert.equal(page.status, 302);
    assert.match(page.headers.get('location'), /\/login/);
  });

  await check('wrong password is rejected', async () => {
    const bad = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: USERNAME, password: 'nope-nope' })
    });
    assert.equal(bad.status, 401);
  });

  // ---- palette ----------------------------------------------------------
  await check('palette matches pure red and rejects darkness', () => {
    const red = matchColor([255, 0, 0]);
    assert.equal(red.code, 'H00');
    assert.ok(red.confidence > 0.9);
    assert.equal(matchColor([10, 10, 10]), null);
    assert.equal(matchColor([255, 255, 255]).code, 'W');
    assert.equal(PALETTE.length, 18);
  });

  // ---- health and session ----------------------------------------------
  const created = await json('/api/sessions', { method: 'POST', body: { name: 'Test event', capacity: 3 } });
  const session = created.data;

  await check('creates a session with a join code and seats', () => {
    assert.equal(created.status, 201);
    assert.match(session.code, /^[A-Z0-9]{5}$/);
    assert.ok(session.id);
    assert.equal(session.capacity, 3);
  });

  await check('serves a paletted /api/config and a QR png', async () => {
    const configResponse = await json('/api/config');
    assert.ok(Array.isArray(configResponse.data.palette));
    const qr = await fetch(`${base}/api/sessions/${session.id}/qr`, { headers: { cookie } });
    assert.equal(qr.status, 200);
    assert.equal(qr.headers.get('content-type'), 'image/png');
    assert.ok((await qr.arrayBuffer()).byteLength > 100);
  });

  // ---- device joins over real socket -----------------------------------
  const device = ioClient(base, { transports: ['websocket'], reconnection: false });
  const deviceReady = new Promise((resolve) => {
    device.on('connect', () => {
      device.emit('device:join', { code: session.code }, (ack) => resolve(ack));
    });
  });
  const joined = await deviceReady;

  await check('device joins by code, gets a seat and its session', () => {
    assert.equal(joined.ok, true);
    assert.equal(joined.sessionId, session.id);
    assert.ok(joined.deviceId);
    assert.equal(joined.seat, 0);
    assert.equal(joined.capacity, 3);
  });

  const operator = ioClient(base, { reconnection: false, extraHeaders: { cookie } });
  const operatorConnected = new Promise((resolve) => operator.on('connect', resolve));
  await operatorConnected;
  const statePromise = new Promise((resolve) => {
    operator.on('session:state', (state) => {
      if (state.devices?.length) resolve(state);
    });
    operator.emit('operator:join', { sessionId: session.id });
  });
  const operatorState = await statePromise;

  await check('operator sees the connected device and the seat map', () => {
    assert.equal(operatorState.devices.length, 1);
    assert.equal(operatorState.devices[0].connected, true);
    assert.equal(operatorState.seats.capacity, 3);
    assert.equal(operatorState.seats.occupied, 1);
    assert.equal(operatorState.devices[0].seat, 0);
  });

  await check('operator socket is closed to guests', async () => {
    const guest = ioClient(base, { reconnection: false });
    await new Promise((resolve) => guest.on('connect', resolve));
    const got = await new Promise((resolve) => {
      guest.emit('operator:join', { sessionId: session.id });
      const timer = setTimeout(() => resolve(null), 400);
      guest.once('session:state', (state) => {
        clearTimeout(timer);
        resolve(state);
      });
    });
    guest.close();
    assert.equal(got, null);
  });

  // ---- seats ------------------------------------------------------------
  await check('seat count can be changed by the admin', async () => {
    const bigger = await json(`/api/sessions/${session.id}/capacity`, { method: 'POST', body: { capacity: 12 } });
    assert.equal(bigger.status, 200);
    assert.equal(bigger.data.capacity, 12);
    const tooSmall = await json(`/api/sessions/${session.id}/capacity`, { method: 'POST', body: { capacity: 0 } });
    assert.equal(tooSmall.status, 400);
    const huge = await json(`/api/sessions/${session.id}/capacity`, { method: 'POST', body: { capacity: 2000 } });
    assert.equal(huge.status, 200);
    assert.equal(huge.data.capacity, 2000);
    assert.ok(huge.data.seats?.seats?.length === 2000);
    const tooHuge = await json(`/api/sessions/${session.id}/capacity`, { method: 'POST', body: { capacity: 2001 } });
    assert.equal(tooHuge.status, 400);
    await json(`/api/sessions/${session.id}/capacity`, { method: 'POST', body: { capacity: 12 } });
  });

  await check('a full room rejects the next phone', async () => {
    const small = await json('/api/sessions', { method: 'POST', body: { name: 'Small room', capacity: 1 } });
    const first = ioClient(base, { transports: ['websocket'], reconnection: false });
    const firstAck = await new Promise((resolve) => {
      first.on('connect', () => first.emit('device:join', { code: small.data.code }, resolve));
    });
    assert.equal(firstAck.ok, true);
    const second = ioClient(base, { transports: ['websocket'], reconnection: false });
    const secondAck = await new Promise((resolve) => {
      second.on('connect', () => second.emit('device:join', { code: small.data.code }, resolve));
    });
    first.close();
    second.close();
    assert.equal(secondAck.ok, false);
    assert.match(secondAck.error, /kursi/i);
  });

  // ---- identification --------------------------------------------------
  const identUpdate = new Promise((resolve) => device.on('identification:update', resolve));
  const started = await json(`/api/sessions/${session.id}/identification/start`, { method: 'POST' });
  const ident = await identUpdate;

  await check('identification assigns a palette colour and reaches the phone', () => {
    assert.equal(started.data.ok, true);
    assert.equal(ident.active, true);
    assert.ok(ident.colorHex);
    assert.match(ident.colorCode, /^(H\d{2}|W|S)$/);
  });

  // ---- camera mapping --------------------------------------------------
  const detections = await json('/api/cv/detections', {
    method: 'POST',
    body: {
      sessionId: session.id,
      camera: 'test',
      detections: [{ code: ident.colorCode, x: 0.25, y: 0.5, confidence: 0.9 }]
    }
  });

  await check('camera detection maps to the identified device', () => {
    assert.equal(detections.status, 200);
    assert.equal(detections.data.matched.length, 1);
    const deviceState = detections.data.state.devices.find((d) => d.id === joined.deviceId);
    assert.deepEqual(deviceState.position, { x: 0.25, y: 0.5 });
    assert.equal(deviceState.source, 'camera');
  });

  await check('ignores a low-confidence detection', async () => {
    const low = await json('/api/cv/detections', {
      method: 'POST',
      body: { sessionId: session.id, detections: [{ code: ident.colorCode, x: 0.9, y: 0.9, confidence: 0.2 }] }
    });
    assert.equal(low.data.matched.length, 0);
  });

  // ---- logo grid -------------------------------------------------------
  const cols = 4;
  const rows = 2;
  const cells = Array.from({ length: cols * rows }, (_, i) => (i % 2 ? '#00ff00' : '#ff0000'));
  const logo = await json(`/api/sessions/${session.id}/logo`, {
    method: 'POST',
    body: { cols, rows, cells, background: '#000000' }
  });

  await check('stores the image grid and assigns a cell colour', () => {
    assert.equal(logo.status, 200);
    assert.equal(logo.data.assignment.length, 1);
    assert.ok(logo.data.assignment[0].color);
  });

  await check('rejects a grid with the wrong cell count', async () => {
    const bad = await json(`/api/sessions/${session.id}/logo`, {
      method: 'POST',
      body: { cols: 3, rows: 3, cells: ['#ffffff'] }
    });
    assert.equal(bad.status, 400);
  });

  await check('logo lights send the assigned cell colour to the phone', async () => {
    const update = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload.instruction.type === 'logo') {
          device.off('visual:update', handler);
          resolve(payload.instruction);
        }
      };
      device.on('visual:update', handler);
    });
    const result = await json(`/api/sessions/${session.id}/lights`, {
      method: 'POST',
      body: { type: 'logo', params: { brightness: 0.9 } }
    });
    assert.equal(result.status, 200);
    const instruction = await update;
    assert.match(instruction.color, /^#[0-9a-f]{6}$/);
  });

  // ---- launch countdown ------------------------------------------------
  await check('turning the lights on sends a 5 second countdown to the phones', async () => {
    await json(`/api/sessions/${session.id}/stop`, { method: 'POST' });
    const countdown = new Promise((resolve) => device.once('launch:countdown', resolve));
    const onAir = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload.instruction.type === 'solid') {
          device.off('visual:update', handler);
          resolve(payload.instruction);
        }
      };
      device.on('visual:update', handler);
    });
    const result = await json(`/api/sessions/${session.id}/lights`, {
      method: 'POST',
      body: { type: 'solid', params: { color: '#3de0ff', brightness: 0.6 }, delayMs: 250 }
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.countdownMs, 250);
    const tick = await countdown;
    assert.match(tick.message, /angkat layar/i);
    const instruction = await onAir;
    assert.equal(instruction.color, '#3de0ff');
  });

  await check('changing colour while the lights are on is instant', async () => {
    const result = await json(`/api/sessions/${session.id}/lights`, {
      method: 'POST',
      body: { type: 'solid', params: { color: '#ff3d6e', brightness: 0.6 } }
    });
    assert.equal(result.data.countdownMs, 0);
  });

  // ---- face / launch ---------------------------------------------------
  const faceImage = `data:image/jpeg;base64,${Buffer.from('face-photo-test'.repeat(20)).toString('base64')}`;

  await check('a face photo from the phone reaches the stage', async () => {
    const faceEvent = new Promise((resolve) => operator.once('face:update', resolve));
    const ack = await new Promise((resolve) => device.emit('device:launch', { image: faceImage }, resolve));
    assert.equal(ack.ok, true);
    const event = await faceEvent;
    assert.equal(event.deviceId, joined.deviceId);
    assert.equal(event.image, faceImage);
    const faces = await json(`/api/sessions/${session.id}/faces`);
    assert.equal(faces.data.faces.length, 1);
  });

  await check('rejects a face payload that is not an image', async () => {
    const ack = await new Promise((resolve) => device.emit('device:launch', { image: 'javascript:alert(1)' }, resolve));
    assert.equal(ack.ok, true);
    const faces = await json(`/api/sessions/${session.id}/faces`);
    assert.equal(faces.data.faces.length, 0);
  });

  // ---- seats, seat lights, launch faces -------------------------------
  await check('each seat gets its own colour and moves with the phone', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Seat colours', capacity: 4 } });
    const a = ioClient(base, { transports: ['websocket'], reconnection: false });
    const ackA = await withTimeout(
      new Promise((resolve) => {
        a.on('connect', () => a.emit('device:join', { code: room.data.code }, resolve));
      }),
      4000,
      'join A'
    );
    const b = ioClient(base, { transports: ['websocket'], reconnection: false });
    const ackB = await withTimeout(
      new Promise((resolve) => {
        b.on('connect', () => b.emit('device:join', { code: room.data.code }, resolve));
      }),
      4000,
      'join B'
    );
    assert.equal(ackA.seat, 0, 'first phone seat');
    assert.equal(ackB.seat, 1, 'second phone seat');
    assert.notEqual(ackA.seatColor, ackB.seatColor, `colours ${ackA.seatColor} ${ackB.seatColor}`);

    const seatLights = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload.instruction.type === 'seats' && payload.deviceId === ackA.deviceId) {
          a.off('visual:update', handler);
          resolve(payload.instruction);
        }
      };
      a.on('visual:update', handler);
    });
    const seatB = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload.instruction.type === 'seats' && payload.deviceId === ackB.deviceId) {
          b.off('visual:update', handler);
          resolve(payload.instruction);
        }
      };
      b.on('visual:update', handler);
    });
    const lights = await json(`/api/sessions/${room.data.id}/lights`, {
      method: 'POST',
      body: { type: 'seats', params: { brightness: 0.85 }, delayMs: 0 }
    });
    assert.equal(lights.status, 200);
    const colorA = (await withTimeout(seatLights, 4000, 'seat light A')).color;
    const colorB = (await withTimeout(seatB, 4000, 'seat light B')).color;
    assert.match(colorA, /^#[0-9a-f]{6}$/);
    assert.notEqual(colorA, colorB);

    const moved = await json(`/api/sessions/${room.data.id}/devices/${ackB.deviceId}/seat`, {
      method: 'POST',
      body: { seat: 1 }
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.data.device.seatNumber, 1);
    assert.equal(moved.data.device.id, ackB.deviceId);

    const state = await json(`/api/sessions/${room.data.id}`);
    assert.equal(state.data.seats.layout.cols >= 1, true);
    assert.equal(state.data.seats.seats[0].color, ackA.seatColor);

    const show = await json(`/api/sessions/${room.data.id}/show`, { method: 'POST', body: { mode: 'faces' } });
    assert.equal(show.data.show.mode, 'faces');
    const back = await json(`/api/sessions/${room.data.id}/show`, { method: 'POST', body: { mode: 'idle' } });
    assert.equal(back.data.show, null);

    a.close();
    b.close();
  });

  // ---- safety ----------------------------------------------------------
  await check('clamps unsafe flicker values and warns', async () => {
    const result = await json(`/api/sessions/${session.id}/visual`, {
      method: 'POST',
      body: { type: 'flicker', params: { hz: 20, brightness: 1, color: '#ffffff' } }
    });
    assert.equal(result.status, 200);
    assert.ok(result.data.visual.params.hz <= SAFETY.maxFlickerHz);
    assert.ok(result.data.visual.params.brightness <= SAFETY.maxFlickerBrightness);
    assert.ok(result.data.warnings.length >= 1);
  });

  await check('emergency stop sends black to the phone', async () => {
    const update = new Promise((resolve) => {
      const handler = (payload) => {
        if (payload.instruction.type === 'stop') {
          device.off('visual:update', handler);
          resolve(payload.instruction);
        }
      };
      device.on('visual:update', handler);
    });
    const result = await json(`/api/sessions/${session.id}/stop`, { method: 'POST' });
    assert.equal(result.status, 200);
    const instruction = await update;
    assert.equal(instruction.color, '#000000');
  });

  await check('requires an image before logo mode', async () => {
    const empty = await json('/api/sessions', { method: 'POST', body: { name: 'Empty' } });
    const result = await json(`/api/sessions/${empty.data.id}/visual`, {
      method: 'POST',
      body: { type: 'logo' }
    });
    assert.equal(result.status, 400);
  });

  await check('returns 404 for an unknown join code', () => {
    return new Promise((resolve) => {
      const client = ioClient(base, { transports: ['websocket'], reconnection: false });
      client.on('connect', () => {
        client.emit('device:join', { code: 'ZZZZZ' }, (ack) => {
          try {
            assert.equal(ack.ok, false);
            client.close();
            resolve();
          } catch (error) {
            client.close();
            throw error;
          }
        });
      });
    });
  });

  // ---- disconnect ------------------------------------------------------
  await check('device disconnect is reported to the operator', async () => {
    const offline = new Promise((resolve) => {
      const handler = (state) => {
        if (state.devices?.some((d) => !d.connected)) {
          operator.off('session:state', handler);
          resolve(state);
        }
      };
      operator.on('session:state', handler);
    });
    device.close();
    const state = await offline;
    assert.ok(state.devices.some((d) => !d.connected));
  });

  // ---- custom seat rows, face position, projector text ------------------
 await check('custom seat rows set the layout and the seat numbers', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Rows', capacity: 6 } });
    const res = await json(`/api/sessions/${room.data.id}/seat-rows`, {
      method: 'POST',
      body: { rows: 'VIP 3\nA 4\nB 5' }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.capacity, 12);
    assert.equal(res.data.seats.layout.custom, true);
    assert.equal(res.data.seats.layout.rows, 3);
    assert.equal(res.data.seats.layout.cols, 5);
    assert.equal(res.data.seats.seats.length, 12);
    assert.equal(res.data.seats.seats[2].rowName, 'VIP');
    assert.equal(res.data.seats.seats[5].row, 1);

    const bad = await json(`/api/sessions/${room.data.id}/seat-rows`, {
      method: 'POST',
      body: { rows: 'A 0' }
    });
    assert.equal(bad.status, 400);

    const cleared = await json(`/api/sessions/${room.data.id}/seat-rows`, {
      method: 'POST',
      body: { rows: [] }
    });
    assert.equal(cleared.data.seatRows, null);
  });

  await check('face position is saved and clamped', async () => {
    const style = await json(`/api/sessions/${session.id}/face-style`, {
      method: 'POST',
      body: { x: 20, y: 70, size: 60, gap: 10, mode: 'row' }
    });
    assert.equal(style.status, 200);
    assert.equal(style.data.faceStyle.x, 20);
    assert.equal(style.data.faceStyle.mode, 'row');
    const clamped = await json(`/api/sessions/${session.id}/face-style`, {
      method: 'POST',
      body: { x: 999, y: -5 }
    });
    assert.equal(clamped.data.faceStyle.x, 100);
    assert.equal(clamped.data.faceStyle.y, 0);
  });

  await check('projector text can be shown and hidden', async () => {
    const shown = await json(`/api/sessions/${session.id}/broadcast`, {
      method: 'POST',
      body: { kind: 'text', title: 'Halo', subtitle: 'Selamat datang', position: 'top' }
    });
    assert.equal(shown.status, 200);
    assert.equal(shown.data.broadcast.kind, 'text');
    assert.equal(shown.data.broadcast.position, 'top');

    const empty = await json(`/api/sessions/${session.id}/broadcast`, {
      method: 'POST',
      body: { kind: 'text', title: '   ' }
    });
    assert.equal(empty.status, 400);

    const off = await json(`/api/sessions/${session.id}/broadcast`, {
      method: 'POST',
      body: { kind: 'off' }
    });
    assert.equal(off.data.broadcast, null);
  });

  await check('a seat can be placed by hand on the stage', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Peta', capacity: 4 } });
    const placed = await json(`/api/sessions/${room.data.id}/seat-map`, {
      method: 'POST',
      body: { seat: 2, x: 15, y: 40 }
    });
    assert.equal(placed.status, 200);
    assert.equal(placed.data.seatMap['2'].x, 15);
    assert.equal(placed.data.seatMap['2'].y, 40);

    const bad = await json(`/api/sessions/${room.data.id}/seat-map`, {
      method: 'POST',
      body: { seat: 99, x: 10, y: 10 }
    });
    assert.equal(bad.status, 400);

    const cleared = await json(`/api/sessions/${room.data.id}/seat-map`, {
      method: 'POST',
      body: { clear: true }
    });
    assert.deepEqual(cleared.data.seatMap, {});
  });

  await check('one face photo can be moved by hand', async () => {
    const moved = await json(`/api/sessions/${session.id}/face-slots`, {
      method: 'POST',
      body: { deviceId: 'abc123', x: 25, y: 80, size: 30 }
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.data.faceSlots.abc123.x, 25);
    assert.equal(moved.data.faceSlots.abc123.size, 30);

    const reset = await json(`/api/sessions/${session.id}/face-slots`, {
      method: 'POST',
      body: { deviceId: 'abc123', reset: true }
    });
    assert.equal(reset.data.faceSlots.abc123, undefined);
  });

  await check('the camera puts a guest in the nearest seat', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Kamera', capacity: 9 } });
    const guest = ioClient(base, { transports: ['websocket'], reconnection: false });
    await new Promise((resolve) => {
      guest.on('connect', () => guest.emit('device:join', { code: room.data.code }, resolve));
    });
    const started = await json(`/api/sessions/${room.data.id}/identification/start`, { method: 'POST' });
    assert.equal(started.status, 200);
    const list = await json(`/api/sessions/${room.data.id}/devices`);
    const code = list.data[0].colorCode;
    assert.ok(code, 'the phone must have an identification colour');

    const seen = await json('/api/cv/detections', {
      method: 'POST',
      body: {
        sessionId: room.data.id,
        camera: 'test',
        detections: [{ code, x: 0.7, y: 0.7, confidence: 0.9 }]
      }
    });
    assert.equal(seen.status, 200);
    assert.ok(seen.data.seated >= 1, 'one seat must be set from the camera');
    const after = await json(`/api/sessions/${room.data.id}/devices`);
    assert.equal(after.data[0].seat, 6);
    guest.close();
  });

  await check('rooms are saved to disk and restored', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Simpan', capacity: 4 } });
    await json(`/api/sessions/${room.data.id}/seat-rows`, {
      method: 'POST',
      body: { rows: 'DEPAN 2\nBELAKANG 2' }
    });
    await wait(900);

    const store = await import('../backend/services/sessionStore.js');
    store.saveNow();
    const file = path.join(process.env.LUMORA_DATA_DIR, 'sessions.json');
    assert.ok(fs.existsSync(file), 'sessions.json must exist');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const found = saved.sessions.find((entry) => entry.id === room.data.id);
    assert.ok(found, 'the new room must be saved');
    assert.equal(found.seatRows.length, 2);
    assert.equal(found.seatRows[0].name, 'DEPAN');

    const restored = store.restoreStore();
    assert.ok(restored.sessions >= 1);
  });

  await check('guest photos tile the LED without overlaps', () => {
    const ids = Array.from({ length: 24 }, (_, index) => `guest-${index}`);
    const rects = [...faceRects(ids, {}, {}).values()];
    assert.equal(rects.length, 24);
    for (const rect of rects) {
      assert.ok(rect.x >= 0 && rect.y >= 0, 'a photo must start on the LED');
      assert.ok(rect.x + rect.w <= 1.0001 && rect.y + rect.h <= 1.0001, 'a photo must stay on the LED');
    }
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 0.001 || overlapY <= 0.001, `photos ${i} and ${j} overlap`);
      }
    }
  });

  await check('a projector key unlocks the stage and its slide images', async () => {
    const room = await json('/api/sessions', { method: 'POST', body: { name: 'Proyektor', capacity: 2 } });
    const token = stageTokenFor(room.data.id);

    const denied = await fetch(`${base}/stage/?session=${room.data.id}`, { redirect: 'manual' });
    assert.equal(denied.status, 302, 'a stage without a key must go to the login');

    const stage = await fetch(`${base}/stage/?session=${room.data.id}&key=${token}`, { redirect: 'manual' });
    assert.equal(stage.status, 200);
    const stageCookie = String(stage.headers.get('set-cookie') || '').split(';')[0];
    assert.match(stageCookie, /^lumora_stage=/);

    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const upload = await fetch(`${base}/api/sessions/${room.data.id}/slides?name=test.png`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'image/png' },
      body: png
    });
    assert.equal(upload.status, 200);
    const deck = await upload.json();
    assert.equal(deck.total, 1);

    const blocked = await fetch(`${base}${deck.urls[0]}`);
    assert.equal(blocked.status, 401, 'slides stay closed without a login or stage cookie');
    const allowed = await fetch(`${base}${deck.urls[0]}`, { headers: { cookie: stageCookie } });
    assert.equal(allowed.status, 200, 'the projector cookie can load its own slides');
  });

  operator.close();
  await wait(50);
  await new Promise((resolve) => io.close(resolve));
  server.close();

  console.log(`\n${passed} passed, ${failed} failed`);
  fs.rmSync(testDataDir, { recursive: true, force: true });
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Test runner error:', error);
  fs.rmSync(testDataDir, { recursive: true, force: true });
  process.exit(1);
});
