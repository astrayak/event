"""LUMORA computer vision prototype.

Run:
    python computer-vision/main.py --camera 0 --backend http://127.0.0.1:3000

Steps:
  1. open the camera (USB index or RTSP/HTTP URL)
  2. detect bright screen areas
  3. match each screen colour to a palette code (device identification)
  4. map the screen centre to the audience area with calibration
  5. POST detections to the LUMORA server

Nothing is written to disk. No face or person data is used.
"""

import argparse
import sys
import time

import requests

try:
    import cv2
except ImportError:
    print("OpenCV is not installed. Run: pip install -r computer-vision/requirements.txt")
    sys.exit(1)

from calibration import apply_homography
from camera import CalibrationState, Camera, start_http_server
from detection import annotate, detect_screens
from identification import match_color

POST_INTERVAL = 0.2  # 5 updates per second
PALETTE_RELOAD_SECONDS = 30


def load_palette(backend, fallback):
    try:
        response = requests.get(f"{backend}/api/cv/palette", timeout=3)
        response.raise_for_status()
        return response.json().get("palette") or fallback
    except requests.RequestException:
        return fallback


FALLBACK_PALETTE = [
    {"code": f"H{index:02d}", "hex": hex_value}
    for index, hex_value in enumerate(
        [
            "#ff0000",
            "#ff8000",
            "#ffff00",
            "#bfff00",
            "#80ff00",
            "#40ff00",
            "#00ff00",
            "#00ff40",
            "#00ff80",
            "#00ffbf",
            "#00ffff",
            "#00bfff",
            "#0080ff",
            "#0040ff",
            "#0000ff",
            "#4000ff",
            "#8000ff",
            "#bf00ff",
            "#ff00ff",
            "#ff00bf",
            "#ff0080",
            "#ff0040",
        ]
    )
]


def main():
    parser = argparse.ArgumentParser(description="LUMORA computer vision module")
    parser.add_argument("--camera", default="0", help="camera index (0, 1, ...) or stream URL")
    parser.add_argument("--backend", default="http://127.0.0.1:3000", help="LUMORA server URL")
    parser.add_argument("--port", type=int, default=8001, help="preview/calibration HTTP port")
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--height", type=int, default=720)
    parser.add_argument("--no-post", action="store_true", help="detect locally without sending")
    args = parser.parse_args()

    backend = args.backend.rstrip("/")
    camera = Camera(args.camera, width=args.width, height=args.height)
    if not camera.open():
        print(f"ERROR: {camera.error}")
        print("Check the camera connection, or pass another --camera index/URL.")
        sys.exit(2)

    calib = CalibrationState()
    start_http_server(camera, calib, port=args.port)
    print(f"Camera open: {args.camera}")
    print(f"Preview: http://127.0.0.1:{args.port}/stream")
    print(f"Backend: {backend}")
    if not calib.corners:
        print("Not calibrated yet. Use 'Calibrate 4 corners' in the dashboard.")

    palette = load_palette(backend, FALLBACK_PALETTE)
    palette_at = time.time()
    last_post = 0.0
    sent = 0
    matched_last = 0

    try:
        while True:
            frame = camera.read()
            if frame is None:
                print("No frame. Retrying…")
                time.sleep(0.5)
                continue

            height, width = frame.shape[:2]
            detections = detect_screens(frame)
            matrix = calib.homography(width, height)

            if time.time() - palette_at > PALETTE_RELOAD_SECONDS:
                palette = load_palette(backend, palette)
                palette_at = time.time()

            payload = []
            matches = {}
            for index, detection in enumerate(detections):
                match = match_color(detection["rgb"], palette)
                if not match:
                    continue
                point = None
                if matrix is not None:
                    point = apply_homography(matrix, detection["center"])
                else:
                    # No calibration: send camera-normalised coordinates so the
                    # dashboard still shows raw detection positions.
                    point = (
                        min(1.0, max(0.0, detection["center"][0] / width)),
                        min(1.0, max(0.0, detection["center"][1] / height)),
                    )
                if point is None:
                    continue
                matches[index] = match
                payload.append(
                    {
                        "code": match["code"],
                        "x": point[0],
                        "y": point[1],
                        "confidence": match["confidence"],
                        "calibrated": matrix is not None,
                    }
                )

            matched_last = len(payload)
            camera.set_preview(annotate(frame, detections, matches))

            now = time.time()
            if not args.no_post and calib.session_id and now - last_post >= POST_INTERVAL:
                last_post = now
                try:
                    requests.post(
                        f"{backend}/api/cv/detections",
                        json={
                            "sessionId": calib.session_id,
                            "camera": str(args.camera),
                            "fps": round(1 / POST_INTERVAL, 1),
                            "detections": payload,
                        },
                        timeout=1.5,
                    )
                    sent += len(payload)
                except requests.RequestException:
                    pass

    except KeyboardInterrupt:
        print(f"\nStopped. Frames posted: {sent} matches.")
    finally:
        camera.release()


if __name__ == "__main__":
    main()
