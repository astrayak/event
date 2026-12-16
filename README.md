# LUMORA

LUMORA turns the phones of an audience into one large display. An admin sets
the number of seats and the audience joins with a QR code. Every phone joins
the wall right away. A guest can optionally take a selfie so that their face
appears on the LED billboard. A venue camera can find the phones, and an
uploaded image becomes the light of the seats.

This repository is a working local prototype. It runs on one laptop over a
local Wi-Fi network. It does not need a domain, hosting or cloud services.

## What works today

| Area | Status | Notes |
| --- | --- | --- |
| Session creation, join code, QR code | Works | Tested with a real HTTP/socket test |
| Admin login | Works | HttpOnly cookie; accounts in `database/admins.json` |
| Audience client (phone browser) | Works | Instant light screen, optional selfie, countdown, full-screen colour |
| Admin dashboard | Works | Checked in the browser: seats, lights, faces, countdown |
| Seats and city stage | Works | Admin sets 1-2000 seats; the canvas draws a night city |
| Seat lights | Works | Every seat has its own colour; the stage and the phones agree |
| Seat control | Works | Seat grid, move a guest, swap two guests |
| Admin menu | Works | Tabs: Panggung, Tamu, Kursi, Lampu, Luncurkan, Tayangkan, Pengaturan |
| Projector view | Works | `/stage/` shows only the city, fits the projector screen |
| Projector content | Works | Text, one image, or a PPT turned into slides |
| Custom seat rows | Works | Add or remove seats per row in the Kursi menu; the stage shape follows |
| Seat map | Works | Drag a seat on the map in Kursi; the stage uses that place |
| Slides on the dashboard | Works | A PPT slide fills the stage in the dashboard too |
| OBS browser source | Works | `/stage/?session=…&key=…&obs=1` fills the OBS scene, no controls |
| Webcam mapping | Works | The dashboard webcam reads phone colours and sets seats |
| Face position | Works | Move and size the guest photos; up to 10 fill the middle, more switch to a tidy grid |
| Phone is the light | Works | The phone joins as a light; the wall starts after the countdown; selfie is optional |
| Countdown on all screens | Works | Phones and the projector show the countdown and "Angkat layar HP ke atas" |
| Saved rooms | Works | Rooms, seats, photos and slides live under `database/` |
| Join by QR | Works | Guests only scan the QR code; no event code is shown or typed |
| Phone first | Works | After the QR the phone joins the wall and waits for the lights |
| Launch flow | Works | Light on = 5 second countdown "Angkat layar HP ke atas" |
| Faces on the stage | Works | Lights off shows the selfies; Luncurkan shows them in the light |
| Realtime Socket.IO channel | Works | Join, live device list, disconnect handling |
| Colour identification | Works | 18 palette codes; the server assigns one colour per phone |
| Camera module (Python/OpenCV) | Code complete, not run with a camera | Needs OpenCV and a real camera |
| Automatic position mapping | Calibration + colour matching exist | Accuracy was not measured with real phones |
| Logo / image grid | Works | Image upload becomes seat colours, processed in the browser |
| Visual effects and safety clamps | Works | Flicker <= 3 Hz, brightness cap, emergency stop |
| Manual placement fallback | Works | Select a device, then click the map |

Honest limits:

- Colour identification needs a dim room and phones at full brightness.
  It does not work with many phones when colours repeat (more than 18).
- Detection does not prove device identity by itself. The colour code is the
  link between a screen and a session identity, and it can be wrong.
- Perspective calibration is one flat plane. A curved or deep audience
  section adds error.
- Rooms, settings, selfies and slides are saved under `database/`. Selfies are
  stored as data URLs inside `sessions.json`, so a large event makes that file
  grow quickly. Delete old rooms from the dashboard or remove the folder to
  start clean.
- One seat means one phone. When all seats are taken, the next phone is told
  that the room is full.
- There is no face recognition. The phone takes a selfie and the stage shows
  that photo; the system does not match faces to people.

## Requirements

- Node.js 18 or newer (tested on Node 24)
- npm
- Python 3.10+ and a camera, only for the computer-vision module
- A modern browser (Chrome, Edge, Safari)

## Install and run

```bash
npm install
cp .env.example .env      # optional; set PUBLIC_BASE_URL for the QR code
npm start
```

The first start creates one admin account and prints it once:

```
Admin account created:
  username: admin
  password: <random password>
```

It is also saved in `database/admin-login.txt`. Change it with
`ADMIN_USERNAME` and `ADMIN_PASSWORD` **before the first start**, or add an
account later with `POST /api/auth/admins` while signed in.

Open:

- Login: <http://localhost:3000/login/>
- Dashboard: <http://localhost:3000/dashboard/> (needs the admin login)
- Audience: <http://localhost:3000/audience/>

The QR code uses `PUBLIC_BASE_URL`. If it is empty, the server uses its LAN
IPv4 address, for example `http://192.168.1.20:3000`. The phones must be on
the same Wi-Fi network. If the automatic address is wrong, set it in `.env`.

Windows Firewall must allow Node.js on the private network, or the phones
cannot reach the laptop.

### Start the optional camera module

```bash
pip install -r computer-vision/requirements.txt
python computer-vision/main.py --camera 0 --backend http://127.0.0.1:3000
```

- `--camera 0` selects the first USB camera. A URL also works, for example
  `--camera rtsp://user:pass@192.168.1.50:554/stream1`.
- The preview stream is at <http://127.0.0.1:8001/stream>.
- In the dashboard, press **Calibrate 4 corners**, then click the four corners
  of the audience area on the video (top-left, top-right, bottom-right,
  bottom-left).
- Press **Start identification**. Every phone shows a colour. The camera
  matches colours to devices and the map fills in.

## Basic test run (no camera)

1. Sign in at <http://localhost:3000/login/>.
2. Create a room, then set **Jumlah kursi** and press **Simpan kursi**.
3. Scan the QR code with a phone and tap **Mulai jadi lampu**. The phone turns
   into a light straight away; no camera permission is needed. To show a face,
   tap **Ambil foto**, allow the camera, then press **LAUNCH**. The selfie
   appears on the LED billboard in the city view while the lights are off.
4. Press **Nyalakan lampu** (default: each seat has its own colour). Every
   phone shows "Angkat layar HP ke atas" with a 5 second countdown, then the
   lights start. The stage changes from faces to lights.
5. Press **Matikan** to turn the lights off. Changing colour while the lights
   are on applies at once, with no countdown.
6. Open **Kursi** to build the room: each row has a name and **+ / −** buttons
   to add or remove seats. **Tambah baris** adds a row. The stage draws the
   same shape. Drag a seat in **Peta posisi kursi** to set its place; **Reset
   posisi kursi** puts all seats back. Pick a guest and a seat number, then
   press **Pindahkan**; if the seat is taken, the two guests swap seats.
7. Open **Luncurkan** and press **LUNCURKAN WAJAH** to show every guest photo
   big on the stage. **Kembali ke lampu** hides it again.
8. Open **Tayangkan**, press **BUKA LAYAR PROYEKTOR**, and drag the new window to
   the projector. It shows only the stage. Press **F** for full screen.
   Add text (judul + subjudul), or upload a `.pptx` / image: PowerPoint turns
   each slide into a picture and the projector shows it. **◀** and **▶** move
   between slides.
   For OBS use the **URL OBS**: add a Browser source in OBS and paste it. The
   page has no controls. Tick **Latar belakang transparan** to drop the city.
9. In **Luncurkan**, use **Posisi wajah di panggung** to move, resize and space
   the guest photos on the LED. Up to ten photos fill the middle; a larger
   group switches to a tidy grid so no photo hides another one. Drag a photo
   in **Atur foto satu per satu** to put it where you want.
10. In **Pengaturan**, press **Pakai kamera web**, then **Mulai identifikasi**.
    The camera sees the colour of each phone and puts the guest in that seat.
11. Press **Pakai gambar** after choosing a PNG: the seats and phones light up
   in the colours of the image.
12. Press **EMERGENCY STOP** to black out all screens at once.

Everything is saved in `database/sessions.json`. Stop the server, start it
again, and the rooms, seat layout, settings, guest photos and slides are back.

Webcam identification, four-corner calibration and the camera preview are in
**Pengaturan**. Start identification, let the camera map the phones, then stop
it before the show starts.

## Tests

```bash
npm test
```

The test starts a real server on a random port and checks: admin login and
guarded dashboard, wrong password, palette matching, session and QR endpoints,
QR PNG, device join with a seat, operator live state, guest socket refusal,
seat change, full room rejection, identification, camera detection mapping,
confidence filtering, image grid validation, logo lights, the 5 second launch
countdown, instant colour change, face photo upload, unsafe payload rejection,
flicker safety clamps, emergency stop, unknown code handling and disconnect
reporting, plus unique seat colours, seat moves, the face wall mode, custom
seat rows, face position, projector text, the saved-room file, a non-overlapping
photo wall, and the projector link that opens the stage and its slides without
an admin login.
35 checks in total (seat map, camera-to-seat, one-photo move, stage key and
slide access included).

`python -m py_compile computer-vision/*.py` checks the Python syntax. The
camera pipeline itself was not run, because this machine had no camera test.

## Project layout

```
frontend/audience/     phone client
frontend/dashboard/    admin client
frontend/login/        admin sign-in page
frontend/shared/       effect renderer used by both
backend/               Express + Socket.IO server
computer-vision/       Python/OpenCV camera module
tests/                 end-to-end server test
docs/                  architecture and test notes
```

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Server port |
| `PUBLIC_BASE_URL` | auto LAN IP | Base URL written into the QR code |
| `CV_STREAM_URL` | `http://127.0.0.1:8001` | Camera preview server |
| `CV_BACKEND_URL` | `http://127.0.0.1:3000` | Server the camera module posts to |
| `ADMIN_USERNAME` | `admin` | User name of the first admin account |
| `ADMIN_PASSWORD` | random | Password of the first admin account |
| `ADMIN_SECRET` | random, saved in `database/.secret` | Cookie signature key |
| `ADMIN_AUTH` | `on` | `off` turns the login off (local tests only) |
| `LUMORA_DATA_DIR` | `database/` | Folder for rooms, admins and slides (`INTERA_DATA_DIR` still works) |

No secret is stored in the frontend. There are no API keys in this prototype.
