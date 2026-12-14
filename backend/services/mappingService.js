import { deviceView, getDevice, listDevices, paletteColor } from './deviceService.js';

/**
 * Mapping between camera detections and devices.
 *
 * A detection from the camera module looks like:
 *   { code: 'H05', x: 0.42, y: 0.71, confidence: 0.8, width: 0.04, height: 0.05 }
 * where x/y are normalised coordinates inside the calibrated audience area.
 *
 * The match is colour based, so it is only as reliable as the camera image.
 * Low confidence detections are ignored instead of guessing.
 */
const MIN_CAMERA_CONFIDENCE = 0.45;
const SMOOTHING = 0.6; // 0 = ignore new, 1 = jump to new position

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Apply camera detections to a session's devices.
 * @returns {{matched: Array, ignored: Array}}
 */
export function applyDetections(sessionId, detections) {
  const matched = [];
  const ignored = [];
  const sessionDevices = listDevices(sessionId);

  for (const detection of detections || []) {
    const confidence = Number(detection.confidence) || 0;
    const code = detection.code;
    if (!code || confidence < MIN_CAMERA_CONFIDENCE) {
      ignored.push({ reason: 'low-confidence', detection });
      continue;
    }

    const candidates = sessionDevices.filter((d) => d.colorCode === code);
    if (candidates.length === 0) {
      ignored.push({ reason: 'unknown-colour', detection });
      continue;
    }

    // Prefer the candidate that was seen least recently by the camera, so two
    // detections with the same colour spread over the devices.
    const device = candidates
      .slice()
      .sort((a, b) => a.positionUpdatedAt - b.positionUpdatedAt)
      .find((d) => !d.position || d.positionUpdatedAt < Date.now() - 1000) || candidates[0];

    const x = clamp01(detection.x);
    const y = clamp01(detection.y);
    const next =
      device.position && device.source === 'camera'
        ? {
            x: device.position.x * (1 - SMOOTHING) + x * SMOOTHING,
            y: device.position.y * (1 - SMOOTHING) + y * SMOOTHING
          }
        : { x, y };

    device.position = next;
    device.confidence = Math.min(1, confidence);
    device.source = 'camera';
    device.positionUpdatedAt = Date.now();
    device.lastSeen = Date.now();

    matched.push({
      deviceId: device.id,
      code,
      colorHex: paletteColor(code)?.hex || null,
      position: next,
      confidence: Number(confidence.toFixed(2))
    });
  }

  return { matched, ignored };
}

/** Operator fallback: set a device position by hand. */
export function setManualPosition(deviceId, x, y) {
  const device = getDevice(deviceId);
  if (!device) return null;
  device.position = { x: clamp01(x), y: clamp01(y) };
  device.confidence = 1;
  device.source = 'manual';
  device.positionUpdatedAt = Date.now();
  return device;
}

export function clearPositions(sessionId) {
  listDevices(sessionId).forEach((device) => {
    device.position = null;
    device.confidence = 0;
    device.source = null;
    device.positionUpdatedAt = 0;
  });
}

export function devicePositions(sessionId) {
  return listDevices(sessionId)
    .filter((d) => d.position)
    .map((d) => deviceView(d));
}
