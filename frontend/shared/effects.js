/**
 * Shared visual rendering. The server sends an instruction; the phone
 * calculates the colour locally so animations stay smooth and use little
 * network bandwidth. All values are already validated by the server.
 */

function hexToRgb(hex) {
  const v = (hex || '#000000').replace('#', '');
  return [parseInt(v.slice(0, 2), 16) || 0, parseInt(v.slice(2, 4), 16) || 0, parseInt(v.slice(4, 6), 16) || 0];
}

function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function scaleColor(hex, brightness) {
  const b = Math.max(0, Math.min(1, brightness));
  return rgbToHex(hexToRgb(hex).map((c) => c * b));
}

function mix(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(ca.map((c, i) => c + (cb[i] - c) * t));
}

/** Deterministic pseudo-random value 0..1 from a seed and a time bucket. */
function noise(seed, t) {
  const x = Math.sin(seed * 12.9898 + t * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Colour for one instruction at a given time.
 * @param {object} instruction from the server
 * @param {number} nowMs client clock, corrected with the server offset
 * @param {number} seed per-device seed for candle flicker
 */
export function colorForInstruction(instruction, nowMs, seed = 1) {
  if (!instruction) return '#101010';
  const startedAt = instruction.startedAt || 0;
  const t = Math.max(0, nowMs - startedAt);
  const brightness = instruction.brightness ?? 0.6;

  switch (instruction.type) {
    case 'solid':
    case 'seats':
      return scaleColor(instruction.color || '#ffffff', brightness);

    case 'transition': {
      const colors = instruction.colors?.length ? instruction.colors : ['#ff3366', '#3366ff'];
      const period = instruction.periodMs || 6000;
      const phase = (t % period) / period;
      const pos = phase * colors.length;
      const i = Math.floor(pos) % colors.length;
      const j = (i + 1) % colors.length;
      const frac = pos - Math.floor(pos);
      const eased = frac * frac * (3 - 2 * frac);
      return scaleColor(mix(colors[i], colors[j], eased), brightness);
    }

    case 'flicker': {
      const hz = instruction.hz || 1;
      const on = (t / 1000 * hz) % 1 < 0.5;
      return scaleColor(instruction.color || '#ffffff', on ? brightness : brightness * 0.08);
    }

    case 'candle': {
      const speed = instruction.speed || 1;
      const bucket = Math.floor((t / 1000) * 8 * speed);
      const n = noise(seed, bucket) * 0.5 + noise(seed + 7, bucket * 1.7) * 0.5;
      return scaleColor(instruction.color || '#ff9955', brightness * (0.65 + n * 0.35));
    }

    case 'logo':
    case 'image':
      return scaleColor(instruction.color || '#000000', brightness);

    case 'stop':
      return '#000000';

    case 'idle':
    default:
      return '#151a22';
  }
}
