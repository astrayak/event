/**
 * Visual identification palette.
 *
 * Each audience screen shows one palette colour during identification.
 * The camera module finds bright screen areas, averages their colour and
 * matches the nearest palette entry. 16 hues + white + silver = 18 codes.
 * More devices than codes means colours repeat, so matching becomes
 * ambiguous; the operator can then fix positions by hand.
 */

const HUE_STEP = 22.5;
const HUES = Array.from({ length: 16 }, (_, i) => i * HUE_STEP);

function hueToHex(h) {
  const c = 1;
  const x = 1 - Math.abs(((h / 60) % 2) - 1);
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

export const PALETTE = [
  ...HUES.map((h, i) => ({
    code: `H${String(i).padStart(2, '0')}`,
    name: `${Math.round(h)}deg`,
    hex: hueToHex(h)
  })),
  { code: 'W', name: 'White', hex: '#ffffff' },
  { code: 'S', name: 'Silver', hex: '#bfbfbf' }
];

const CHROMATIC = PALETTE.filter((p) => p.code.startsWith('H'));

export function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ];
}

export function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hueDistance(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Match an observed RGB colour to a palette code.
 * Returns null when the colour is too dark or too ambiguous.
 * confidence is 0..1 and is reported on the dashboard.
 */
export function matchColor(rgb) {
  const [r, g, b] = rgb;
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.25) return null;

  if (s < 0.2) {
    if (v < 0.6) return null;
    const pick = v >= 0.88 ? PALETTE.find((p) => p.code === 'W') : PALETTE.find((p) => p.code === 'S');
    return {
      code: pick.code,
      hex: pick.hex,
      confidence: Math.min(1, (v - 0.5) / 0.5) * 0.8,
      hueDistance: null
    };
  }

  let best = null;
  for (const entry of CHROMATIC) {
    const target = rgbToHsv(...hexToRgb(entry.hex)).h;
    const dist = hueDistance(h, target);
    if (!best || dist < best.dist) best = { entry, dist };
  }
  if (!best || best.dist > 18) return null;

  const hueScore = Math.max(0, 1 - best.dist / 22.5);
  const satScore = Math.min(1, s / 0.55);
  const valScore = Math.min(1, v / 0.5);
  const confidence = hueScore * satScore * valScore;
  if (confidence < 0.35) return null;

  return { code: best.entry.code, hex: best.entry.hex, confidence, hueDistance: best.dist };
}
