import { colorForInstruction } from '../shared/effects.js';

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const screenEl = $('screen');
const joinEl = $('join');
const joinError = $('join-error');
const scanHint = $('scan-hint');
const launchView = $('launch-view');
const cameraVideo = $('camera');
const cameraOff = $('cam-off');
const launchButton = $('launch-button');
const launchStatus = $('launch-status');
const seatLabel = $('seat-label');
const countdownEl = $('countdown');
const countNumber = $('count-number');
const hud = $('hud');
const statusDot = $('status-dot');
const statusText = $('status-text');
const deviceLabel = $('device-label');
const retakeButton = $('retake');
const fullscreenBtn = $('fullscreen');
const startOverlay = $('start-overlay');
const startButton = $('start-button');
const standby = $('standby');

const STORAGE_DEVICE = 'lumora.deviceId';

let socket = null;
let instruction = null;
let identification = { active: false, colorHex: null };
let serverOffsetMs = 0;
let deviceId = localStorage.getItem(STORAGE_DEVICE) || undefined;
let inSession = false;
let launched = false;
let hasFace = false;
let seat = null;
let capacity = null;
let stream = null;
let wakeLock = null;
let countdownTimer = null;
let renderRunning = false;

const code = (params.get('code') || '').toUpperCase();

function setStatus(text, state = 'wait') {
  statusText.textContent = text;
  statusDot.className = `dot ${state === 'ok' ? 'online' : state === 'bad' ? 'offline' : ''}`;
}

function deviceSeed() {
  return (deviceId || 'anon').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
}

function render() {
  requestAnimationFrame(render);
  if (!inSession || !launched) return;
  const now = Date.now() + serverOffsetMs;
  let color;
  if (identification.active && identification.colorHex) {
    color = identification.colorHex;
  } else {
    color = colorForInstruction(instruction, now, deviceSeed());
  }
  screenEl.style.backgroundColor = color;
}

async function measureTime() {
  return new Promise((resolve) => {
    const sentAt = Date.now();
    socket.timeout(4000).emit('time:ping', { clientTime: sentAt }, (err, res) => {
      if (err || !res) return resolve(0);
      const receivedAt = Date.now();
      const roundTrip = receivedAt - sentAt;
      resolve(res.serverTime + roundTrip / 2 - receivedAt);
    });
  });
}

// --------------------------------------------------------------------- camera
async function startCamera() {
  if (stream) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraOff.classList.remove('hidden');
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
      audio: false
    });
    cameraVideo.srcObject = stream;
    await cameraVideo.play().catch(() => {});
    cameraOff.classList.add('hidden');
  } catch {
    stream = null;
    cameraOff.classList.remove('hidden');
  }
}

function stopCamera() {
  for (const track of stream?.getTracks() || []) track.stop();
  stream = null;
  cameraVideo.srcObject = null;
}

/** One JPEG frame from the camera, small enough to send over the socket. */
function captureFace() {
  if (!stream || cameraVideo.readyState < 2 || !cameraVideo.videoWidth) return null;
  const scale = Math.min(1, 320 / cameraVideo.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cameraVideo.videoWidth * scale);
  canvas.height = Math.round(cameraVideo.videoHeight * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.6);
}

// ------------------------------------------------------------------ countdown
function hideCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = null;
  countdownEl.classList.add('hidden');
}

function showCountdown(endsAt) {
  countdownEl.classList.remove('hidden');
  clearInterval(countdownTimer);
  const tick = () => {
    const left = endsAt - (Date.now() + serverOffsetMs);
    if (left <= 0) {
      hideCountdown();
      return;
    }
    countNumber.textContent = String(Math.max(1, Math.ceil(left / 1000)));
  };
  tick();
  countdownTimer = setInterval(tick, 100);
}

// ---------------------------------------------------------------------- views
function showJoinScreen(message) {
  joinEl.classList.remove('hidden');
  hud.classList.add('hidden');
  launchView.classList.add('hidden');
  startOverlay.classList.add('hidden');
  standby.classList.add('hidden');
  inSession = false;
  joinError.textContent = message || 'Room tidak ditemukan. Scan QR code lagi dari layar panggung.';
}

function showLaunchView() {
  startOverlay.classList.add('hidden');
  standby.classList.add('hidden');
  launchView.classList.remove('hidden');
  retakeButton.classList.add('hidden');
  launchStatus.textContent = 'Tekan Launch saat kamu siap.';
  launchButton.disabled = false;
  startCamera();
}

// The phone is a light first: this screen is the main view. The selfie is
// optional, from the small button in the corner.
function enterLightsMode() {
  launched = true;
  stopCamera();
  launchView.classList.add('hidden');
  retakeButton.classList.remove('hidden');
  retakeButton.textContent = hasFace ? 'Foto ulang' : 'Ambil foto';
  retakeButton.title = hasFace ? 'Ambil foto baru' : 'Tampilkan wajahmu di panggung';
  if (seat !== null) setStatus(`Kursi ${seat + 1} siap`, 'ok');
  updateStandby();
}

function updateStandby() {
  const type = instruction?.type || 'idle';
  const waiting = inSession && !identification.active && type === 'idle';
  standby.classList.toggle('hidden', !waiting);
}

function updateSeatLabel() {
  if (seat === null) return;
  seatLabel.textContent = capacity ? `Kursi ${seat + 1} / ${capacity}` : `Kursi ${seat + 1}`;
  deviceLabel.textContent = `#${String(deviceId).slice(0, 4).toUpperCase()}`;
}

// ---------------------------------------------------------------------- launch
function pressLaunch() {
  if (!socket?.connected) {
    launchStatus.textContent = 'Belum terhubung. Tunggu sebentar lalu coba lagi.';
    return;
  }
  launchButton.disabled = true;
  launchStatus.textContent = 'Mengirim foto ke layar…';
  const image = captureFace();
  socket.emit('device:launch', { image }, (res) => {
    if (!res?.ok) {
      launchButton.disabled = false;
      launchStatus.textContent = res?.error || 'Gagal mengirim. Coba lagi.';
      return;
    }
    hasFace = Boolean(image);
    enterLightsMode();
  });
}

// ---------------------------------------------------------------------- socket
function applyInstruction(update) {
  instruction = update || null;
  updateStandby();
}

function connect() {
  if (socket) socket.disconnect();
  socket = io({ transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    setStatus('Masuk ke room…');
    socket.emit('device:join', { code, deviceId, userAgent: navigator.userAgent }, async (res) => {
      if (!res || !res.ok) {
        setStatus(res?.error || 'Tidak bisa join', 'bad');
        showJoinScreen(res?.error || 'Tidak bisa join');
        return;
      }
      inSession = true;
      deviceId = res.deviceId;
      seat = Number.isInteger(res.seat) ? res.seat : null;
      capacity = res.capacity || null;
      localStorage.setItem(STORAGE_DEVICE, deviceId);
      identification = res.identification || identification;
      applyInstruction(res.instruction);
      hud.classList.remove('hidden');
      joinEl.classList.add('hidden');
      updateSeatLabel();
      setStatus(`Tersambung · ${res.sessionName}`, 'ok');
      serverOffsetMs = await measureTime();
      hasFace = Boolean(res.hasFace);
      enterLightsMode();
      if (res.launch?.active) showCountdown(res.launch.endsAt);
      if (!renderRunning) {
        renderRunning = true;
        requestAnimationFrame(render);
      }
    });
  });

  socket.on('disconnect', () => setStatus('Menyambung ulang…', 'bad'));
  socket.on('connect_error', () => setStatus('Server tidak terjangkau', 'bad'));

  socket.on('visual:update', (payload) => {
    if (payload?.deviceId && payload.deviceId !== deviceId) return;
    applyInstruction(payload?.instruction);
  });

  socket.on('identification:update', (payload) => {
    if (payload?.deviceId && payload.deviceId !== deviceId) return;
    identification = {
      active: Boolean(payload?.active && payload?.colorHex),
      colorHex: payload?.colorHex || null
    };
    updateStandby();
    setStatus(identification.active ? 'Warna identifikasi' : 'Tersambung', 'ok');
  });

  socket.on('launch:countdown', (payload) => showCountdown(payload.endsAt));
  socket.on('launch:cancel', hideCountdown);
  socket.on('launch:live', hideCountdown);
}

// ------------------------------------------------------------------- handlers
launchButton?.addEventListener('click', pressLaunch);

retakeButton?.addEventListener('click', () => {
  showLaunchView();
  setStatus('Siap foto ulang', 'ok');
});

fullscreenBtn?.addEventListener('click', async () => {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    await document.exitFullscreen?.().catch(() => {});
  }
});

startButton?.addEventListener('click', () => {
  startOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  if (!code) {
    showJoinScreen('Scan QR code dari layar panggung untuk bergabung.');
    return;
  }
  connect();
  try {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } catch {
    /* full screen is optional */
  }
  navigator.wakeLock
    ?.request('screen')
    .then((lock) => {
      wakeLock = lock;
    })
    .catch(() => {});
});

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && inSession) {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch {
      /* ignore */
    }
  }
});

setInterval(() => {
  if (socket?.connected) socket.emit('device:heartbeat');
}, 15000);

// QR-only join: the QR link carries the room code, nobody types a code.
if (!code) {
  scanHint.classList.remove('hidden');
  startButton.textContent = 'Scan QR dulu';
  startButton.addEventListener('click', () => showJoinScreen('Scan QR code dari layar panggung untuk bergabung.'));
  showJoinScreen('Scan QR code dari layar panggung untuk bergabung.');
}

// A phone that comes back with the same device id keeps its seat.
window.addEventListener('online', () => {
  if (code && !inSession) connect();
});
