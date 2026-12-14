"""Bright screen detection for phone displays in a camera frame.

This is a classical computer-vision prototype: find bright, roughly
rectangular areas that are much brighter than their surroundings.
It works best when the venue is dim and the phones are at full brightness.
It does not detect phones in a bright hall, and it cannot know a device
identity by itself - identification.py matches the screen colour instead.
"""

import cv2
import numpy as np

MIN_BRIGHTNESS = 140  # 0..255 value channel
MIN_AREA_RATIO = 0.0006  # of the whole frame
MAX_AREA_RATIO = 0.12
MIN_ASPECT = 0.35
MAX_ASPECT = 3.2


def _inner_mean_rgb(frame_bgr, quad):
    """Mean colour of the inner 50% of a quad, in RGB."""
    mask = np.zeros(frame_bgr.shape[:2], dtype=np.uint8)
    cv2.fillConvexPoly(mask, quad.astype(np.int32), 255)
    # erode so that screen borders and glare do not dominate the average
    kernel = np.ones((5, 5), np.uint8)
    inner = cv2.erode(mask, kernel, iterations=2)
    if cv2.countNonZero(inner) < 20:
        inner = mask
    mean = cv2.mean(frame_bgr, mask=inner)
    return [float(mean[2]), float(mean[1]), float(mean[0])]  # BGR -> RGB


def _quad_from_contour(contour):
    rect = cv2.minAreaRect(contour)
    (cx, cy), (w, h), angle = rect
    if w <= 0 or h <= 0:
        return None
    aspect = w / h
    if aspect < MIN_ASPECT:
        aspect = 1.0 / aspect
    if aspect > MAX_ASPECT:
        return None
    box = cv2.boxPoints(((cx, cy), (w, h), angle))
    return np.float32(box)


def detect_screens(frame_bgr):
    """Detect bright screen-like blobs.

    Returns a list of dicts: {quad, center (px), width, height, area_ratio,
    rgb (mean inner colour), brightness (0..255 mean value)}.
    """
    if frame_bgr is None:
        return []
    height, width = frame_bgr.shape[:2]
    frame_area = float(width * height)

    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    value = hsv[:, :, 2]
    # bright areas only, plus a light blur to merge screen sub-pixels
    blurred = cv2.GaussianBlur(value, (5, 5), 0)
    _, mask = cv2.threshold(blurred, MIN_BRIGHTNESS, 255, cv2.THRESH_BINARY)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    results = []
    for contour in contours:
        area = cv2.contourArea(contour)
        ratio = area / frame_area
        if ratio < MIN_AREA_RATIO or ratio > MAX_AREA_RATIO:
            continue
        quad = _quad_from_contour(contour)
        if quad is None:
            continue
        center = quad.mean(axis=0)
        rgb = _inner_mean_rgb(frame_bgr, quad)
        brightness = float(np.mean(rgb))
        results.append(
            {
                "quad": quad.tolist(),
                "center": [float(center[0]), float(center[1])],
                "width": float(np.linalg.norm(quad[0] - quad[1])),
                "height": float(np.linalg.norm(quad[1] - quad[2])),
                "area_ratio": float(ratio),
                "rgb": rgb,
                "brightness": brightness,
            }
        )
    # biggest first - the strongest candidates are most likely real screens
    results.sort(key=lambda item: item["area_ratio"], reverse=True)
    return results[:80]


def annotate(frame_bgr, detections, matches_by_index=None):
    """Draw detection boxes for the MJPEG preview stream."""
    output = frame_bgr.copy()
    for index, detection in enumerate(detections):
        quad = np.array(detection["quad"], dtype=np.int32)
        match = (matches_by_index or {}).get(index)
        color = (60, 220, 120) if match else (60, 160, 255)
        cv2.polylines(output, [quad], True, color, 2)
        label = f"{match['code']} {int(match['confidence'] * 100)}%" if match else "unknown"
        x, y = int(detection["center"][0]), int(detection["center"][1])
        cv2.putText(output, label, (x - 20, y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
    return output
