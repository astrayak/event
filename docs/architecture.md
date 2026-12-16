# LUMORA architecture

## Components

```
        QR code                      REST + Socket.IO
Phone ─────────────────────────────► Node.js server ◄────── Operator dashboard
  │  full-screen colour                 │  sessions            │ camera preview
  │                                      │  devices             │ logo upload (Canvas)
  │  camera sees the screen              │  positions           │ effects + stop
  ▼                                      ▼                     │
Venue camera ──► Python/OpenCV module ──► POST /api/cv/detections
                 detect + identify + calibrate
```

### Node.js server (`backend/`)

- `server.js` builds the Express app and the Socket.IO server. Static folders
  are served at `/audience`, `/dashboard`, `/shared`.
- `routes/api.js` is the REST API: sessions, QR, devices, positions,
  calibration, image grid, visual control, camera detections, palette.
- `socket/index.js` handles the realtime channel. A phone joins by code and
  gets a socket room `session:<id>`. Operators join `operators:<id>` and
  receive full session snapshots.
- `services/sessionService.js` keeps sessions in memory.
- `services/deviceService.js` keeps devices and assigns palette colours.
- `services/mappingService.js` matches camera detections with devices and
  smooths positions.
- `services/visualService.js` validates effects, clamps unsafe values and maps
  devices to image-grid cells.
- `services/palette.js` holds the 18 identification colours and the matching
  rules. The Python module uses the same rules.

### Audience client (`frontend/audience/`)

Joins with the URL code, keeps a device id in `localStorage`, animates the
colour locally from server parameters, uses the Screen Wake Lock API when
available and asks for full screen. No personal data is stored.

### Admin login (`frontend/login/`)

`POST /api/auth/login` checks the password (scrypt hash) against
`database/admins.json` and sets an HttpOnly cookie signed with
`database/.secret`. The dashboard files and every admin API route need that
cookie; guests are sent to `/login/`. Operator sockets are refused without it.

### Admin dashboard (`frontend/dashboard/`)

Seats, the city stage, lights (colour, effect, image), the participant list
with selfies, QR, camera preview, calibration, mapping and the emergency stop.
`venue.js` draws a night city: buildings, a LED billboard and the seat rows.
Seats show the same colour as the phones, and the billboard shows the selfies.

### Seats and launch

- A session has `capacity` (1-2000). Each joining phone takes the lowest free
  seat and keeps it while it is connected. A full room answers
  "Maaf, semua kursi sudah terisi."
- The seat layout is `cols x rows`, computed from the capacity. The stage uses
  the same numbers, so seat numbers on the screen match the operator grid.
- Every seat has its own colour (`seatColorAt`): a scattered hue wheel plus
  four brightness levels, so 2000 seats get 2000 different colours and
  neighbours look different. A phone gets its seat colour in `seats` mode.
- For big rooms the canvas draws a sample of the empty seats (one in N), so
  the frame stays smooth with 2000 seats.
- The operator can move a phone to another seat. If the target seat is taken,
  the two phones swap; both get the colour of their new seat.
- `/stage/?session=<id>` is the projector page (admin only). It joins as an
  operator, draws the same canvas as the dashboard, and has no controls.
- `session.broadcast` puts content over the stage: `{kind:'text'}`,
  `{kind:'slides'}` or `{kind:'image'}`. The projector page draws it with HTML,
  so text stays sharp at any screen size.
- Slide import: an image is used as one slide. A `.pptx` is saved to
  `database/slides/<session>/<asset>/`, opened by PowerPoint through
  `backend/scripts/export-ppt.ps1`, and every slide is exported as a
  1920x1080 PNG. The PNG files are served at `/slides/...` (admin only).
- `session.faceStyle` (x, y, size, gap, mode) moves and scales the big middle
  block of guest photos.
- `faceRects()` in `frontend/shared/venue.js` places the photos: photos 1-10
  make the big middle block, later photos get a spot from their device id.
  `session.faceSlots[deviceId] = {x, y, size}` puts one photo where the
  operator dragged it. The dashboard editor and the stage use the same code.
- Seat rows are free: `session.seatRows = [{name, count}]`. The stage draws
  each row with its own width, so the seat shape follows the room.
- The camera feed can come from the Python module or from the dashboard webcam.
  Both post to `/api/cv/detections`. During identification the server turns a
  camera position into a row and a column and gives the phone that seat, so
  nobody types seat numbers.
- The projector page (`/stage/`) has an OBS mode: `?obs=1` hides every control
  and `&bg=transparent` makes the canvas transparent for an OBS Browser source.
  A big countdown overlay runs there too.
- Rooms are saved to `database/sessions.json` after every change (debounced).
  At start the file is read back, so rooms, seats, settings, photos and slides
  survive a restart. Devices come back offline and keep their seat numbers.
- Guests join only through the QR link; the room code is not shown or typed.
- `session.show = 'faces'` puts every selfie on the LED billboard (the
  Luncurkan menu). When the lights are applied, `show` is cleared, so the
  lights take the stage back. When the lights are off, the billboard shows
  the selfies by itself.
- On Launch the phone sends a 240x320 JPEG selfie over the socket. The server
  keeps it in memory, forwards it to the dashboard, and the billboard shows it.
- Turning the lights on from off starts a 5 second countdown. The server sends
  `launch:countdown` with a shared end time; each phone counts down locally
  with "Angkat layar HP ke atas" and then the server applies the visual. Changing
  colour while the lights are on applies at once. Stop cancels the countdown.

### Computer vision (`computer-vision/`)

- `camera.py` grabs frames and serves `/stream`, `/status`, `/session`,
  `/calibrate` on port 8001.
- `detection.py` finds bright rectangular areas (screen candidates).
- `identification.py` matches screen colour to palette codes.
- `calibration.py` maps camera pixels to the audience area by homography.
- `main.py` runs the loop and posts detections at 5 Hz.

## Data flow of one colour

1. Admin uploads a PNG. The dashboard samples a `cols x rows` grid.
2. `POST /api/sessions/:id/logo` stores the grid.
3. The server assigns each device a cell from its position (or a free cell).
4. The dashboard calls `POST /api/sessions/:id/lights` with `logo` mode. From
   off, this waits 5 seconds; otherwise it applies at once.
5. Each phone gets its own colour and the seats on the stage show it too.

## Scale notes

- One Node.js process handles the prototype. Socket.IO rooms keep broadcasts
  per session.
- Bandwidth is small because the server sends effect parameters, not frames.
- For 200+ devices, add Redis as the Socket.IO adapter and move session and
  device state to PostgreSQL. The service layer is already separate so this
  change stays local to `services/`.

## Why not React/Svelte at this stage

Phase 1 needs few moving parts. The prototype uses small ES modules with no
build step, so it runs with one `npm start`. React or Svelte can replace the
dashboard later without a backend change.
