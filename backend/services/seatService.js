import { listDevices } from './deviceService.js';

/**
 * Seats. The operator chooses how many seats the room has. Every phone that
 * joins takes the lowest free seat and keeps it, also after a reconnect.
 * Each seat has its own light colour, so no two phones show the same colour
 * in "Kursi" light mode.
 */
export const MIN_CAPACITY = 1;
export const MAX_CAPACITY = 2000;
export const DEFAULT_CAPACITY = 20;

function readCapacity(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < MIN_CAPACITY || n > MAX_CAPACITY) return null;
  return n;
}

/**
 * Read the seat structure the operator typed. One line per row:
 * "VIP 8" or "A: 12". Returns the rows and the total seat count.
 */
export function parseSeatRows(input) {
  let rows = [];
  if (Array.isArray(input)) {
    rows = input.map((row) => ({
      name: String(row?.name || '').trim().slice(0, 24),
      count: Math.round(Number(row?.count))
    }));
  } else if (typeof input === 'string') {
    for (const line of input.split(/\r?\n/)) {
      const text = line.trim();
      if (!text) continue;
      const match = text.match(/^(.*?)[\s:=]*(\d+)$/);
      if (!match) {
        return { ok: false, error: `Baris "${text}" harus berisi nama dan jumlah, contoh: A 12` };
      }
      rows.push({
        name: (match[1] || '').trim().slice(0, 24) || `Baris ${rows.length + 1}`,
        count: Number(match[2])
      });
    }
  } else {
    return { ok: false, error: 'Struktur kursi tidak terbaca.' };
  }

  if (!rows.length) return { ok: false, error: 'Isi minimal satu baris, contoh: A 12' };
  if (rows.length > 60) return { ok: false, error: 'Maksimal 60 baris.' };

  let total = 0;
  for (const row of rows) {
    if (!Number.isInteger(row.count) || row.count < 1 || row.count > 200) {
      return { ok: false, error: 'Jumlah kursi tiap baris 1-200.' };
    }
    total += row.count;
  }
  if (total > MAX_CAPACITY) {
    return { ok: false, error: `Total kursi maksimal ${MAX_CAPACITY}.` };
  }
  return { ok: true, rows, total };
}

/** Set a custom seat structure. Every phone keeps its order number. */
export function setSeatRows(session, input) {
  const parsed = parseSeatRows(input);
  if (!parsed.ok) return parsed;
  const used = listDevices(session.id).length;
  if (parsed.total < used) {
    return { ok: false, error: `Sudah ada ${used} HP di room ini. Total kursi minimal ${used}.` };
  }
  session.seatRows = parsed.rows;
  session.capacity = parsed.total;
  applySeatColors(session);
  return { ok: true, rows: parsed.rows, capacity: parsed.total };
}

/** Rows and columns of the seat area. The stage uses the same numbers. */
export function layoutFor(capacity) {
  const cols = Math.max(1, Math.min(16, Math.round(Math.sqrt(capacity * 1.7))));
  return { cols, rows: Math.ceil(capacity / cols) };
}

function hslToHex(h, s, l) {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

/** One distinct colour per seat index. */
export function seatColorAt(index) {
  // 7919 is coprime with 2000, so this spreads the seats over the whole wheel:
  // neighbours look different, and 2000 seats get 2000 different colours.
  const j = (index * 7919) % 2000;
  const hue = (j * 0.54) % 360;
  const lightness = 46 + (j % 4) * 8;
  return hslToHex(hue, 85, lightness);
}

/** Give every device the colour of its seat. */
export function applySeatColors(session) {
  const devices = listDevices(session.id);
  for (const device of devices) {
    device.seatColor = Number.isInteger(device.seat) ? seatColorAt(device.seat) : null;
  }
  return devices;
}

export function seatColorFor(seat) {
  return Number.isInteger(seat) ? seatColorAt(seat) : null;
}

export function setCapacity(session, value) {
  const capacity = readCapacity(value);
  if (!capacity) return { ok: false, error: `Jumlah kursi harus antara ${MIN_CAPACITY} dan ${MAX_CAPACITY}.` };
  const used = listDevices(session.id).length;
  if (capacity < used) {
    return { ok: false, error: `Sudah ada ${used} HP di room ini. Pilih ${used} kursi atau lebih.` };
  }
  session.capacity = capacity;
  session.seatRows = null;
  applySeatColors(session);
  return { ok: true, capacity };
}

export function usedSeats(sessionId, { connectedOnly = true } = {}) {
  const used = new Set();
  for (const device of listDevices(sessionId)) {
    if (!Number.isInteger(device.seat)) continue;
    if (connectedOnly && !device.connected) continue;
    used.add(device.seat);
  }
  return used;
}

/**
 * Lowest free seat number, or null when the room is full.
 * A phone that reconnects keeps its own seat when it is still free.
 */
export function nextFreeSeat(session, { keepDeviceId = null } = {}) {
  const used = usedSeats(session.id);
  if (keepDeviceId) {
    const me = listDevices(session.id).find((d) => d.id === keepDeviceId);
    if (me && Number.isInteger(me.seat)) used.delete(me.seat);
  }
  for (let i = 0; i < session.capacity; i += 1) {
    if (!used.has(i)) return i;
  }
  return null;
}

/**
 * Move a phone to another seat. `targetSeat` is the seat number shown to the
 * operator (1, 2, 3 ...). If that seat is taken, the two phones swap.
 */
export function moveDeviceSeat(session, deviceId, targetSeat) {
  const seat = Math.round(Number(targetSeat)) - 1;
  if (!Number.isInteger(seat) || seat < 0 || seat >= session.capacity) {
    return { ok: false, error: `Kursi harus antara 1 dan ${session.capacity}.` };
  }
  const devices = listDevices(session.id);
  const device = devices.find((d) => d.id === deviceId);
  if (!device) return { ok: false, error: 'HP tidak ditemukan di room ini.' };
  if (!device.connected) return { ok: false, error: 'HP itu sedang offline.' };
  if (device.seat === seat) return { ok: true, swappedWith: null };

  const other = devices.find((d) => d.seat === seat && d.connected && d.id !== device.id) || null;
  const from = device.seat;
  device.seat = seat;
  if (other) other.seat = from;
  applySeatColors(session);
  return { ok: true, swappedWith: other ? other.id : null };
}

/** Where each seat number sits when the room has custom rows. */
function placementsOf(session) {
  const rows = Array.isArray(session.seatRows) ? session.seatRows.filter((r) => r && r.count > 0) : [];
  if (rows.length) {
    const placements = [];
    rows.forEach((row, rowIndex) => {
      for (let col = 0; col < row.count; col += 1) placements.push({ row: rowIndex, col });
    });
    return {
      placements,
      layout: {
        cols: Math.max(...rows.map((r) => r.count)),
        rows: rows.length,
        names: rows.map((r) => r.name),
        counts: rows.map((r) => r.count),
        custom: true
      }
    };
  }

  const layout = layoutFor(session.capacity);
  const placements = Array.from({ length: session.capacity }, (_, i) => ({
    row: Math.floor(i / layout.cols),
    col: i % layout.cols
  }));
  return {
    placements,
    layout: { ...layout, names: null, counts: null, custom: false }
  };
}

/**
 * Give seats to phones the camera can see, without the operator doing it.
 * The camera position is turned into a row and a column of the seat grid.
 * A phone keeps a seat it already has when that seat is still right.
 */
export function assignSeatsFromPositions(session) {
  const view = seatView(session);
  const seats = view.seats;
  const rows = view.layout.rows;
  const cols = view.layout.cols;
  if (!seats.length || !rows || !cols) return 0;

  const devices = listDevices(session.id).filter((d) => d.connected && d.position);
  if (!devices.length) return 0;

  const used = new Set();
  for (const device of listDevices(session.id)) {
    if (Number.isInteger(device.seat) && !devices.includes(device)) used.add(device.seat);
  }

  let changed = 0;
  for (const device of devices) {
    const row = Math.min(rows - 1, Math.max(0, Math.round(device.position.y * (rows - 1))));
    const col = Math.min(cols - 1, Math.max(0, Math.round(device.position.x * (cols - 1))));
    const wanted = seats.find((seat) => seat.row === row && seat.col === col);
    const target = wanted && !used.has(wanted.index) ? wanted.index : null;
    if (target === null) continue;
    if (device.seat === target) {
      used.add(target);
      continue;
    }
    if (Number.isInteger(device.seat)) used.delete(device.seat);
    device.seat = target;
    used.add(target);
    changed += 1;
  }
  if (changed) applySeatColors(session);
  return changed;
}

/** Seat layout for the stage: index, row, column, colour and the phone. */
export function seatView(session) {
  const { placements, layout } = placementsOf(session);
  const total = placements.length;
  const bySeat = new Map();
  for (const device of listDevices(session.id)) {
    if (Number.isInteger(device.seat)) bySeat.set(device.seat, device);
  }
  const seats = [];
  for (let i = 0; i < total; i += 1) {
    const device = bySeat.get(i) || null;
    const place = placements[i];
    seats.push({
      index: i,
      number: i + 1,
      row: place.row,
      col: place.col,
      rowName: layout.names ? layout.names[place.row] : null,
      color: seatColorAt(i),
      deviceId: device ? device.id : null,
      shortId: device ? device.id.slice(0, 4).toUpperCase() : null,
      connected: Boolean(device?.connected),
      launched: Boolean(device?.launchedAt)
    });
  }
  return {
    capacity: total,
    occupied: bySeat.size,
    layout,
    seats
  };
}
