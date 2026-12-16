"""Colour-code identification.

The audience screen shows a palette colour during identification. We average
the screen colour and match the nearest palette entry with the same rules as
backend/services/palette.js. The confidence value is sent to the dashboard.

Limitation: every phone must be clearly visible, at high brightness and not
washed out by stage light. With more devices than palette codes, colours
repeat and matching becomes ambiguous; the operator then places devices
by hand on the map.
"""

import colorsys
import math


def hex_to_rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def rgb_to_hsv(rgb):
    r, g, b = [channel / 255.0 for channel in rgb]
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    return h * 360.0, s, v


def hue_distance(a, b):
    diff = abs(a - b) % 360.0
    return 360.0 - diff if diff > 180.0 else diff


def match_color(rgb, palette):
    """Return {code, hex, confidence} or None for the observed colour."""
    r, g, b = rgb
    hue, sat, val = rgb_to_hsv((r, g, b))
    if val < 0.25:
        return None

    if sat < 0.2:
        if val < 0.6:
            return None
        for entry in palette:
            if entry["code"] == "W" and val >= 0.88:
                return {"code": "W", "hex": entry["hex"], "confidence": min(1.0, (val - 0.5) / 0.5) * 0.8}
            if entry["code"] == "S" and val < 0.88:
                return {"code": "S", "hex": entry["hex"], "confidence": 0.5}
        return None

    best = None
    for entry in palette:
        if not entry["code"].startswith("H"):
            continue
        target_hue = rgb_to_hsv(hex_to_rgb(entry["hex"]))[0]
        dist = hue_distance(hue, target_hue)
        if best is None or dist < best[1]:
            best = (entry, dist)
    if best is None or best[1] > 18:
        return None

    entry, dist = best
    hue_score = max(0.0, 1.0 - dist / 22.5)
    sat_score = min(1.0, sat / 0.55)
    val_score = min(1.0, val / 0.5)
    confidence = hue_score * sat_score * val_score
    if confidence < 0.35:
        return None
    return {"code": entry["code"], "hex": entry["hex"], "confidence": round(confidence, 3)}
