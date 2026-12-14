"""Camera capture plus a small HTTP server for the dashboard.

Endpoints (default port 8001):
  GET  /stream     MJPEG stream with detection boxes
  GET  /snapshot   one JPEG frame
  GET  /status     JSON status
  POST /session    {"sessionId": "..."} choose the session to send detections to
  POST /calibrate  {"corners": [{"x":..,"y":..} x4]} or {"clear": true}

The video is processed locally only. No frame is stored or uploaded.
"""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import cv2

import calibration


class Camera:
    """Background frame grabber. The latest frame is always available."""

    def __init__(self, source=0, width=1280, height=720):
        self.source = source
        self.width = width
        self.height = height
        self.capture = None
        self.lock = threading.Lock()
        self.frame = None
        self.preview = None
        self.running = False
        self.error = None

    def open(self):
        source = self.source
        if isinstance(source, str) and source.isdigit():
            source = int(source)
        self.capture = cv2.VideoCapture(source)
        if isinstance(source, int):
            self.capture.set(cv2.CAP_PROP_FRAME_WIDTH, self.width)
            self.capture.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height)
        if not self.capture.isOpened():
            self.error = f"Cannot open camera source {source!r}"
            return False
        return True

    def read(self):
        if self.capture is None:
            return None
        ok, frame = self.capture.read()
        if not ok:
            self.error = "Camera read failed"
            return None
        with self.lock:
            self.frame = frame
            if self.preview is None:
                self.preview = frame
        return frame

    def set_preview(self, frame):
        with self.lock:
            self.preview = frame

    def get_preview(self):
        with self.lock:
            return self.preview

    def get_frame(self):
        with self.lock:
            return self.frame

    def release(self):
        if self.capture is not None:
            self.capture.release()


class CalibrationState:
    def __init__(self):
        self.corners = None  # normalised {x,y} list, from the dashboard
        self.calibrated_at = None
        self.session_id = None
        self._matrix = None
        self._size = None

    def set_corners(self, corners):
        self.corners = corners
        self.calibrated_at = time.time()
        self._matrix = None
        self._size = None

    def clear(self):
        self.corners = None
        self.calibrated_at = None
        self._matrix = None
        self._size = None

    def homography(self, width, height):
        if not self.corners:
            return None
        if self._matrix is None or self._size != (width, height):
            self._matrix = calibration.compute_homography(self.corners, width, height)
            self._size = (width, height)
        return self._matrix


def make_handler(camera, calib):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):  # keep the console readable
            return

        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "content-type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self.path.startswith("/stream"):
                self._stream()
            elif self.path.startswith("/snapshot"):
                frame = camera.get_preview()
                if frame is None:
                    self._json(503, {"error": camera.error or "no frame yet"})
                    return
                ok, buffer = cv2.imencode(".jpg", frame)
                if not ok:
                    self._json(500, {"error": "encode failed"})
                    return
                data = buffer.tobytes()
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            elif self.path.startswith("/status"):
                frame = camera.get_frame()
                self._json(
                    200,
                    {
                        "ok": camera.error is None,
                        "error": camera.error,
                        "source": str(camera.source),
                        "frame": list(frame.shape[:2]) if frame is not None else None,
                        "calibrated": calib.corners is not None,
                        "calibratedAt": calib.calibrated_at,
                        "sessionId": calib.session_id,
                    },
                )
            elif self.path == "/":
                self._json(200, {"name": "INTERA computer vision", "endpoints": ["/stream", "/snapshot", "/status"]})
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self):
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b"{}"
            try:
                body = json.loads(raw or b"{}")
            except json.JSONDecodeError:
                self._json(400, {"error": "invalid JSON"})
                return

            if self.path.startswith("/calibrate"):
                if body.get("clear"):
                    calib.clear()
                    self._json(200, {"ok": True, "calibration": None})
                    return
                corners = body.get("corners")
                if not isinstance(corners, list) or len(corners) != 4:
                    self._json(400, {"error": "corners must have 4 points"})
                    return
                try:
                    points = [{"x": float(p["x"]), "y": float(p["y"])} for p in corners]
                except (KeyError, TypeError, ValueError):
                    self._json(400, {"error": "corners must be {x,y} objects"})
                    return
                calib.set_corners(points)
                if body.get("sessionId"):
                    calib.session_id = body["sessionId"]
                self._json(200, {"ok": True, "corners": points})
                return

            if self.path.startswith("/session"):
                session_id = body.get("sessionId")
                if not session_id:
                    self._json(400, {"error": "sessionId is required"})
                    return
                calib.session_id = session_id
                self._json(200, {"ok": True, "sessionId": session_id})
                return

            self._json(404, {"error": "not found"})

        def _stream(self):
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                while True:
                    frame = camera.get_preview()
                    if frame is None:
                        time.sleep(0.05)
                        continue
                    ok, buffer = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 70])
                    if not ok:
                        time.sleep(0.05)
                        continue
                    payload = buffer.tobytes()
                    self.wfile.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: " + str(len(payload)).encode() + b"\r\n\r\n")
                    self.wfile.write(payload)
                    self.wfile.write(b"\r\n")
                    time.sleep(0.1)
            except (BrokenPipeError, ConnectionResetError):
                return

        def _json(self, status, payload):
            data = json.dumps(payload).encode()
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return Handler


def start_http_server(camera, calib, host="127.0.0.1", port=8001):
    server = ThreadingHTTPServer((host, port), make_handler(camera, calib))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server
