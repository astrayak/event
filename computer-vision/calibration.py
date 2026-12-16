"""Perspective calibration from four camera corners to the audience area.

The dashboard sends four corner points in normalised screen space
(top-left, top-right, bottom-right, bottom-left). They are converted to
pixels of the camera frame, and a homography maps every detected screen
centre into 0..1 audience space.
"""

import numpy as np

try:
    import cv2
except ImportError:  # pragma: no cover - opencv is an optional runtime dep
    cv2 = None

TARGET = np.float32([[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]])


def corners_to_pixels(corners, width, height):
    """Convert normalised corners to pixel points."""
    return np.float32([[c["x"] * width, c["y"] * height] for c in corners])


def compute_homography(corners, width, height):
    """Return a 3x3 homography camera pixels -> audience 0..1, or None."""
    if cv2 is None or not corners or len(corners) != 4:
        return None
    try:
        points = corners_to_pixels(corners, width, height)
        matrix, _ = cv2.findHomography(points, TARGET)
        return matrix
    except Exception:
        return None


def apply_homography(matrix, point):
    """Map one camera pixel point to audience space. Returns None when invalid."""
    if matrix is None:
        return None
    vec = np.array([point[0], point[1], 1.0])
    try:
        out = matrix @ vec
    except Exception:
        return None
    if abs(out[2]) < 1e-6:
        return None
    x = out[0] / out[2]
    y = out[1] / out[2]
    if not (np.isfinite(x) and np.isfinite(y)):
        return None
    if x < -0.05 or x > 1.05 or y < -0.05 or y > 1.05:
        return None
    return float(min(1.0, max(0.0, x))), float(min(1.0, max(0.0, y)))
