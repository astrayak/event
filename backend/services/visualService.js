import { listDevices } from './deviceService.js';

/**
 * Visual effects. The server validates every request, clamps unsafe values,
 * and sends parameters; each phone renders the animation locally.
 *
 * Safety limits (photosensitive epilepsy guidance):
 *  - flicker never faster than 3 flashes per second
 *  - flicker brightness capped at 60%
 *  - all effects can be stopped at once
 */
export const SAFETY = {
  maxFlickerHz: 3,
  maxFlickerBrightness: 0.6,
  minTransitionMs: 2000,
  maxTransitionMs: 30000,
  maxBrightness: 1
};

export const VISUAL_TYPES = ['idle', 'solid', 'seats', 'transition', 'flicker', 'candle', 'image', 'logo', 'stop'];

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanHex(hex, fallback) {
  return /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex.toLowerCase() : fallback;
}

const OFF_TYPES = ['idle', 'stop'];

/** True when the lights are currently off. */
export function lightsOff(session) {
  return OFF_TYPES.includes(session.visual?.type || 'idle');
}

/**
 * Validate a visual request without changing the session.
 * Use applyVisual() to turn it on, or keep it for a later launch.
 */
export function buildVisual(session, input) {
  const type = VISUAL_TYPES.includes(input?.type) ? input.type : null;
  if (!type) return { ok: false, error: `Efek tidak dikenal. Pilih salah satu: ${VISUAL_TYPES.join(', ')}` };
  if ((type === 'logo' || type === 'image') && !session.logo) {
    return { ok: false, error: 'Unggah gambar dulu, lalu nyalakan mode gambar.' };
  }

  const params = input.params || {};
  const warnings = [];
  let visual;

  if (type === 'solid') {
    visual = {
      type,
      params: {
        color: cleanHex(params.color, '#ffffff'),
        brightness: clamp(params.brightness, 0.05, SAFETY.maxBrightness, 0.6)
      }
    };
  } else if (type === 'seats') {
    // Every phone shows the colour of its own seat.
    visual = {
      type,
      params: { brightness: clamp(params.brightness, 0.05, SAFETY.maxBrightness, 0.85) }
    };
  } else if (type === 'transition') {
    visual = {
      type,
      params: {
        colors: (Array.isArray(params.colors) ? params.colors : ['#ff3366', '#3366ff'])
          .slice(0, 6)
          .map((c) => cleanHex(c, '#ffffff')),
        periodMs: clamp(params.periodMs, SAFETY.minTransitionMs, SAFETY.maxTransitionMs, 6000),
        brightness: clamp(params.brightness, 0.05, SAFETY.maxBrightness, 0.6)
      }
    };
  } else if (type === 'flicker') {
    const hz = clamp(params.hz, 0.5, SAFETY.maxFlickerHz, 1.5);
    if (Number(params.hz) > SAFETY.maxFlickerHz) {
      warnings.push(`Kedip dibatasi ${SAFETY.maxFlickerHz} Hz supaya aman untuk mata.`);
    }
    visual = {
      type,
      params: {
        color: cleanHex(params.color, '#ffffff'),
        hz,
        brightness: clamp(params.brightness, 0.05, SAFETY.maxFlickerBrightness, 0.4),
        durationMs: clamp(params.durationMs, 1000, 300000, 10000)
      }
    };
  } else if (type === 'candle') {
    visual = {
      type,
      params: {
        color: cleanHex(params.color, '#ff9955'),
        brightness: clamp(params.brightness, 0.05, 0.9, 0.5),
        speed: clamp(params.speed, 0.2, 3, 1)
      }
    };
  } else if (type === 'logo' || type === 'image') {
    visual = {
      type: type === 'image' ? 'image' : 'logo',
      params: {
        brightness: clamp(params.brightness, 0.05, SAFETY.maxBrightness, 0.85),
        background: cleanHex(params.background, '#000000'),
        durationMs: clamp(params.durationMs, 0, 3600000, 0)
      }
    };
    assignLogoColors(session);
  } else if (type === 'stop') {
    visual = { type: 'stop', params: {} };
  } else {
    visual = { type: 'idle', params: {} };
  }

  return { ok: true, visual, warnings };
}

/** Put a validated visual on the session and timestamp it. */
export function applyVisual(session, visual) {
  visual.updatedAt = Date.now();
  visual.startedAt = Date.now();
  session.status = OFF_TYPES.includes(visual.type) ? 'idle' : 'running';
  session.visual = visual;
  return visual;
}

/** Validate and apply in one step. */
export function setVisual(session, input) {
  const built = buildVisual(session, input);
  if (!built.ok) return built;
  applyVisual(session, built.visual);
  return built;
}

/**
 * Map every device to a cell of the uploaded grid.
 * Devices with a camera position use it; devices without a position are
 * placed row by row into free cells, so the prototype still works before
 * camera mapping is calibrated.
 */
export function assignLogoColors(session) {
  const devices = listDevices(session.id);
  if (!session.logo) return [];
  const { cols, rows, cells } = session.logo;
  const used = new Set();
  const fallbackCells = [];

  for (const device of devices) {
    if (device.position) {
      const col = Math.min(cols - 1, Math.max(0, Math.floor(device.position.x * cols)));
      const row = Math.min(rows - 1, Math.max(0, Math.floor(device.position.y * rows)));
      const key = row * cols + col;
      if (!used.has(key)) {
        used.add(key);
        device.logoColor = cells[key] || null;
        device.logoCell = { col, row };
        continue;
      }
    }
    fallbackCells.push(device);
  }

  let cursor = 0;
  for (const device of fallbackCells) {
    while (cursor < cols * rows && used.has(cursor)) cursor += 1;
    if (cursor >= cols * rows) {
      device.logoColor = null;
      device.logoCell = null;
      continue;
    }
    used.add(cursor);
    device.logoColor = cells[cursor] || null;
    device.logoCell = { col: cursor % cols, row: Math.floor(cursor / cols) };
    cursor += 1;
  }

  return devices.map((d) => ({ deviceId: d.id, color: d.logoColor, cell: d.logoCell }));
}

/** The instruction sent to one audience screen. */
export function instructionFor(session, device) {
  const visual = session.visual || { type: 'idle', params: {} };
  const base = {
    type: visual.type,
    startedAt: visual.startedAt || Date.now(),
    updatedAt: visual.updatedAt || Date.now(),
    ...visual.params
  };

  if (visual.type === 'logo' || visual.type === 'image') {
    const color = device.logoColor || session.logo?.background || '#000000';
    return { ...base, color };
  }
  if (visual.type === 'seats') {
    return { ...base, color: device.seatColor || '#ffffff' };
  }
  if (visual.type === 'stop') {
    return { ...base, type: 'stop', color: '#000000' };
  }
  return base;
}
