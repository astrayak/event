import { colorForInstruction } from '../shared/effects.js';

/**
 * The stage view: a city at night, a big LED billboard on the tallest
 * building, and the seat rows in front of it. Every seat is one phone.
 *
 * Rules:
 *  - countdown > launch faces > lights
 *  - when the lights are off, the billboard shows the guest photos
 *  - when the lights are on, the billboard shows the light show (image or
 *    seat colours), so the stage matches the phones
 */

function seeded(index) {
  const v = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function seedOf(text) {
  let sum = 0;
  for (let i = 0; i < (text || '').length; i += 1) sum += text.charCodeAt(i) * (i + 3);
  return sum || 1;
}

function rounded(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Pick columns and rows so the photos tile the wide LED without big gaps. */
function balancedGrid(count) {
  let best = { cols: count, rows: 1, score: Infinity };
  for (let rows = 1; rows <= count; rows += 1) {
    const cols = Math.ceil(count / rows);
    if (cols > 16) continue;
    const empty = cols * rows - count;
    // On a 16:9 stage the LED is about twice as wide as it is high. Aim for a
    // portrait cell (roughly 3:4) and punish empty spaces in the last row.
    const cellAspect = (2 * rows) / cols;
    const aspectError = Math.abs(Math.log(cellAspect / 0.75));
    const score = (empty / count) * 2 + aspectError;
    if (score < best.score) best = { cols, rows, score };
  }
  return best;
}

/**
 * Where every guest photo sits on the LED, in 0..1 fractions of the LED.
 * The photos form one block that is moved by `style`; inside the block they
 * follow a balanced grid, so no face hides another one. `slots` overrides one
 * photo: {x, y, size} in percent.
 */
export function faceRects(ids = [], style = {}, slots = {}) {
  const list = Array.isArray(ids) ? ids : [];
  const rects = new Map();
  if (!list.length) return rects;

  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const size = Math.min(1.6, Math.max(0.3, num(style.size, 100) / 100));
  const gap = Math.min(0.4, Math.max(0, num(style.gap, 0) / 100));
  const oneRow = style.mode === 'row';
  const grid = oneRow ? { cols: list.length, rows: 1 } : balancedGrid(list.length);
  const { cols, rows } = grid;

  const blockW = size;
  const blockH = size * 0.9; // leave the bottom strip free for the caption
  const stepW = blockW / cols;
  const stepH = blockH / rows;
  const faceW = stepW * (1 - gap);
  const faceH = stepH * (1 - gap);
  const offsetX = (stepW - faceW) / 2;
  const offsetY = (stepH - faceH) / 2;
  const centerX = num(style.x, 50) / 100;
  const centerY = num(style.y, 50) / 100;
  const fitStart = (center, extent, span) =>
    extent >= span
      ? span / 2 - extent / 2
      : Math.min(span - extent, Math.max(0, center - extent / 2));
  const startX = fitStart(centerX, blockW, 1);
  const startY = fitStart(centerY * 0.9, blockH, 0.9);

  list.forEach((id, index) => {
    const custom = slots?.[id];
    if (custom) {
      const w = Math.min(1, Math.max(0.05, num(custom.size, 20) / 100));
      const h = Math.min(1, w * 1.78);
      const x = Math.min(1 - w, Math.max(0, num(custom.x, 50) / 100 - w / 2));
      const y = Math.min(1 - h, Math.max(0, num(custom.y, 50) / 100 - h / 2));
      rects.set(id, { x, y, w, h });
      return;
    }
    rects.set(id, {
      x: startX + (index % cols) * stepW + offsetX,
      y: startY + Math.floor(index / cols) * stepH + offsetY,
      w: faceW,
      h: faceH
    });
  });
  return rects;
}

function instructionOf(session) {
  const visual = session.visual || { type: 'idle', params: {} };
  return { type: visual.type, startedAt: visual.startedAt || 0, ...(visual.params || {}) };
}

function lightsOn(session) {
  return !['idle', 'stop', undefined, null].includes(session?.visual?.type);
}

function seatColorFor(device, session, now) {
  if (session.identification?.active) return device.colorHex || '#ffffff';
  const visual = session.visual || { type: 'idle', params: {} };
  if (visual.type === 'seats') return device.seatColor || seatUrlFallback(device);
  if (visual.type === 'logo' || visual.type === 'image') {
    return device.logoColor || visual.params?.background || '#000000';
  }
  return colorForInstruction(instructionOf(session), now, seedOf(device.shortId));
}

function seatUrlFallback(device) {
  return device.seatColor || '#ffffff';
}

function makeCity(width, height) {
  const buildings = [];
  let seed = 9173;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  let x = -width * 0.03;
  while (x < width * 1.03) {
    const w = width * (0.05 + rand() * 0.08);
    const h = height * (0.1 + rand() * 0.26);
    buildings.push({ x, w, h, seed: Math.floor(rand() * 1000) });
    x += w + width * 0.004;
  }
  return buildings;
}

export function seatLayout(capacity, layout, width, height, seatMap = {}) {
  const counts = Array.isArray(layout?.counts) && layout.counts.length ? layout.counts : null;
  const rows = counts ? counts.length : Math.max(1, layout?.rows || Math.ceil(capacity / Math.max(1, layout?.cols || 1)));
  const cols = counts ? Math.max(...counts) : Math.max(1, layout?.cols || 1);
  const top = height * 0.68;
  const bottom = height * 0.91;
  const seats = [];
  let index = 0;

  for (let row = 0; row < rows && index < capacity; row += 1) {
    const inRow = counts ? Math.min(counts[row], capacity - index) : Math.min(cols, capacity - row * cols);
    if (inRow <= 0) continue;
    const t = rows <= 1 ? 0.5 : row / (rows - 1);
    const y = top + (bottom - top) * t ** 1.15;
    // A shorter row is drawn narrower, so the seat shape follows the room.
    const widthFactor = counts ? inRow / cols : 1;
    const spread = width * (0.3 + t * 0.24) * widthFactor;
    const gap = (spread * 2) / Math.max(1, inRow);
    for (let col = 0; col < inRow; col += 1) {
      const placed = seatMap?.[index];
      seats.push({
        x: placed ? (Number(placed.x) / 100) * width : width / 2 + (col - (inRow - 1) / 2) * gap,
        y: placed ? (Number(placed.y) / 100) * height : y,
        scale: 0.42 + t * 0.95,
        index
      });
      index += 1;
    }
  }
  return seats;
}

export function startVenue(canvas, getState, options = {}) {
  const ctx = canvas.getContext('2d');
  const transparent = Boolean(options.transparent);
  let city = [];
  let cityKey = '';

  /**
   * Guest photos on the LED. Photos 1-10 sit in the middle and large; the
   * other photos are spread over the rest of the LED. The operator can move
   * any photo by hand (`slots`), and `style` moves the big middle block.
   */
  function drawFaces(images, lx, ly, lw, lh, caption, style = {}, slots = {}) {
    const list = images.filter((f) => f.picture?.complete && f.picture.naturalWidth);
    if (!list.length) return false;
    const rects = faceRects(list.map((f) => f.id), style, slots);

    list.forEach((face) => {
      const rect = rects.get(face.id);
      if (!rect) return;
      const cellW = rect.w * lw;
      const cellH = rect.h * lh;
      const cx = lx + rect.x * lw;
      const cy = ly + rect.y * lh;
      const img = face.picture;
      const cover = Math.max(cellW / img.naturalWidth, cellH / img.naturalHeight);
      const dw = img.naturalWidth * cover;
      const dh = img.naturalHeight * cover;
      ctx.save();
      rounded(ctx, cx, cy, cellW, cellH, Math.min(8, cellW * 0.06));
      ctx.clip();
      ctx.drawImage(img, cx + (cellW - dw) / 2, cy + (cellH - dh) / 2, dw, dh);
      ctx.restore();
    });
    if (caption) {
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(lx, ly + lh - lh * 0.1, lw, lh * 0.1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.font = `500 ${Math.max(8, lh * 0.045)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText(caption, lx + lw / 2, ly + lh - lh * 0.055);
    }
    return true;
  }

  function drawLights(session, lx, ly, lw, lh, now) {
    const visual = session.visual || { type: 'idle', params: {} };

    if (visual.type === 'seats' && session.seats?.seats?.length) {
      const cols = session.seats.layout?.cols || 1;
      const rows = session.seats.layout?.rows || 1;
      const cw = lw / cols;
      const ch = lh / rows;
      const simple = session.seats.seats.length > 300;
      const backdrop = ctx.createLinearGradient(lx, ly, lx, ly + lh);
      backdrop.addColorStop(0, '#0d0a18');
      backdrop.addColorStop(1, '#050409');
      ctx.fillStyle = backdrop;
      ctx.fillRect(lx, ly, lw, lh);

      for (const seat of session.seats.seats) {
        const cx = lx + seat.col * cw + cw / 2;
        const cy = ly + seat.row * ch + ch / 2;
        if (!seat.connected) {
          // A seat with no phone is a small, unlit dot: the wall looks calm.
          const r = Math.max(1, Math.min(cw, ch) * 0.07);
          ctx.fillStyle = '#1b1726';
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const w = Math.min(cw, ch) * 0.78;
        const h = w;
        if (simple) {
          ctx.fillStyle = seat.color;
          ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
        } else {
          ctx.save();
          ctx.shadowColor = seat.color;
          ctx.shadowBlur = w * 0.9;
          ctx.fillStyle = seat.color;
          rounded(ctx, cx - w / 2, cy - h / 2, w, h, w * 0.22);
          ctx.fill();
          ctx.restore();
        }
      }
      return;
    }

    if (session.logo?.cells?.length) {
      const { cols, rows, cells } = session.logo;
      const cw = lw / cols;
      const ch = lh / rows;
      cells.forEach((color, index) => {
        ctx.fillStyle = color;
        ctx.fillRect(lx + (index % cols) * cw, ly + Math.floor(index / cols) * ch, cw + 0.5, ch + 0.5);
      });
      return;
    }

    ctx.fillStyle = colorForInstruction(instructionOf(session), now, 7);
    ctx.fillRect(lx, ly, lw, lh);
  }

  function drawBillboard(lx, ly, lw, lh, session, faces, now) {
    ctx.save();
    rounded(ctx, lx, ly, lw, lh, Math.min(12, lh * 0.04));
    ctx.clip();
    ctx.fillStyle = '#0a0812';
    ctx.fillRect(lx, ly, lw, lh);

    const faceList = faces
      ? [...faces.entries()].map(([id, value]) => ({ id, picture: value?.picture ?? value }))
      : [];
    const showFaces = session?.show?.mode === 'faces';
    const counting = session?.launch?.active;

    if (counting) {
      const left = Math.max(1, Math.ceil((session.launch.endsAt - now) / 1000));
      // Faces stay visible behind the countdown.
      drawFaces(faceList, lx, ly, lw, lh, null, session?.faceStyle, session?.faceSlots);
      ctx.fillStyle = 'rgba(6,4,12,.74)';
      ctx.fillRect(lx, ly, lw, lh);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffb648';
      ctx.font = `600 ${Math.max(9, lh * 0.06)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText('LIVE DALAM', lx + lw / 2, ly + lh * 0.26);
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.max(26, lh * 0.4)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText(String(left), lx + lw / 2, ly + lh * 0.56);
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.font = `500 ${Math.max(8, lh * 0.05)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText('ANGKAT LAYAR HP KE ATAS', lx + lw / 2, ly + lh * 0.82, lw * 0.92);
      ctx.restore();
      return;
    }

    if (showFaces && drawFaces(faceList, lx, ly, lw, lh, `${faceList.length} TAMU DI PANGGUNG`, session?.faceStyle, session?.faceSlots)) {
      ctx.restore();
      return;
    }

    if (!lightsOn(session)) {
      // Lights off: the stage shows the guests, like a waiting room.
      if (drawFaces(faceList, lx, ly, lw, lh, `${faceList.length} TAMU SIAP`, session?.faceStyle, session?.faceSlots)) {
        ctx.restore();
        return;
      }
      const gradient = ctx.createLinearGradient(lx, ly, lx + lw, ly + lh);
      gradient.addColorStop(0, '#161128');
      gradient.addColorStop(1, '#0b0912');
      ctx.fillStyle = gradient;
      ctx.fillRect(lx, ly, lw, lh);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.font = `600 ${Math.max(11, lh * 0.085)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText('MENUNGGU TAMU', lx + lw / 2, ly + lh * 0.42, lw * 0.9);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.font = `500 ${Math.max(8, lh * 0.05)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText('SCAN QR · LAUNCH · LAMPU MENYALA', lx + lw / 2, ly + lh * 0.6, lw * 0.9);
      ctx.restore();
      return;
    }

    drawLights(session, lx, ly, lw, lh, now);
    ctx.restore();
  }

  function frame() {
    requestAnimationFrame(frame);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { session, faces } = getState();
    const now = Date.now();

    // night sky (or a clear frame for OBS with a transparent background)
    if (transparent) {
      ctx.clearRect(0, 0, width, height);
    } else {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#0b0718');
    sky.addColorStop(0.55, '#080510');
    sky.addColorStop(1, '#020203');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 70; i += 1) {
      const x = seeded(i * 3.1) * width;
      const y = seeded(i * 7.7) * height * 0.5;
      const twinkle = 0.35 + 0.35 * Math.sin(now / 1400 + i);
      ctx.fillStyle = `rgba(255,255,255,${twinkle.toFixed(2)})`;
      ctx.fillRect(x, y, 1.4, 1.4);
    }

    const moonX = width * 0.85;
    const moonY = height * 0.15;
    const moonR = Math.max(10, width * 0.02);
    const moonGlow = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 4);
    moonGlow.addColorStop(0, 'rgba(255,235,190,.45)');
    moonGlow.addColorStop(1, 'rgba(255,235,190,0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffeec8';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // skyline
    const key = `${Math.round(width)}x${Math.round(height)}`;
    if (!transparent) {
    if (key !== cityKey) {
      cityKey = key;
      city = makeCity(width, height);
    }
    const baseline = height * 0.7;
    for (const building of city) {
      const top = baseline - building.h;
      ctx.fillStyle = '#0c0a14';
      ctx.fillRect(building.x, top, building.w, building.h);
      ctx.strokeStyle = 'rgba(255,255,255,.04)';
      ctx.strokeRect(building.x + 0.5, top + 0.5, building.w - 1, building.h - 1);
      const cols = Math.max(2, Math.floor(building.w / 12));
      const rows = Math.max(2, Math.floor(building.h / 14));
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < rows; r += 1) {
          if ((c * 7 + r * 13 + building.seed) % 6 >= 2) continue;
          ctx.fillStyle = 'rgba(255,214,150,.18)';
          ctx.fillRect(building.x + 4 + c * 12, top + 6 + r * 14, 4, 6);
        }
      }
    }
    }
    }

    // billboard: wide and high on screen, so the show fills the projector
    const lw = Math.min(width * 0.62, height * 0.98 * (16 / 9));
    const lh = (lw * 9) / 16;
    const lx = (width - lw) / 2;
    const ly = height * 0.055;
    ctx.save();
    ctx.shadowColor = session?.launch?.active
      ? 'rgba(255,182,72,.5)'
      : lightsOn(session)
        ? 'rgba(160,120,255,.35)'
        : 'rgba(90,80,140,.25)';
    ctx.shadowBlur = 70;
    ctx.fillStyle = '#0d0b18';
    ctx.fillRect(lx - 4, ly - 4, lw + 8, lh + 8);
    ctx.restore();

    drawBillboard(lx, ly, lw, lh, session, faces, now);

    ctx.strokeStyle = 'rgba(255,255,255,.09)';
    ctx.lineWidth = 1;
    rounded(ctx, lx + 0.5, ly + 0.5, lw - 1, lh - 1, Math.min(12, lh * 0.04));
    ctx.stroke();

    // stage edge and caption
    ctx.fillStyle = '#16131f';
    ctx.fillRect(lx + lw * 0.06, ly + lh + height * 0.018, lw * 0.88, height * 0.016);

    const capacity = session?.capacity || 0;
    const devices = (session?.devices || []).filter((d) => d.connected);
    const occupied = new Set(devices.map((d) => d.seat).filter((s) => Number.isInteger(s))).size;
    if (session) {
      ctx.textAlign = 'center';
      ctx.font = `500 ${Math.max(9, width * 0.011)}px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.fillText(`${occupied} / ${capacity} kursi terisi`, width / 2, ly + lh + height * 0.052);
    }

    // seats
    const seats = seatLayout(capacity || 20, session?.seats?.layout, width, height, session?.seatMap || {});
    const bySeat = new Map();
    for (const device of devices) {
      if (Number.isInteger(device.seat)) bySeat.set(device.seat, device);
    }

    // Big rooms draw a sample of the empty seats so the frame stays smooth.
    const sampleStep = Math.max(1, Math.ceil((capacity || 1) / 160));
    const simpleSeats = capacity > 150;

    for (const seat of seats) {
      const device = bySeat.get(seat.index);
      if (!device && seat.index % sampleStep !== 0) continue;
      const w = 6 * seat.scale;
      const h = 7 * seat.scale;
      if (!device) {
        ctx.fillStyle = '#15121d';
        if (simpleSeats) {
          ctx.fillRect(seat.x - w, seat.y - h, w * 2, h * 1.5);
        } else {
          rounded(ctx, seat.x - w, seat.y - h, w * 2, h * 1.5, Math.max(1, w * 0.4));
          ctx.fill();
        }
        continue;
      }
      const color = seatColorFor(device, session, now);
      if (simpleSeats) {
        ctx.fillStyle = color;
        ctx.fillRect(seat.x - w, seat.y - h, w * 2, h * 1.5);
      } else {
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = w * 2.4;
        ctx.fillStyle = color;
        rounded(ctx, seat.x - w, seat.y - h, w * 2, h * 1.5, Math.max(1, w * 0.4));
        ctx.fill();
        ctx.restore();
      }

      if (capacity <= 40) {
        ctx.fillStyle = 'rgba(255,255,255,.45)';
        ctx.textAlign = 'center';
        ctx.font = `500 ${Math.max(7, w * 0.9)}px 'Space Grotesk', system-ui, sans-serif`;
        ctx.fillText(String(seat.index + 1), seat.x, seat.y + h * 1.8);
      }
    }

    if (!session) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.font = `500 13px 'Space Grotesk', system-ui, sans-serif`;
      ctx.fillText('Pilih atau buat room untuk mulai', width / 2, height * 0.63);
    }
  }

  frame();
}
