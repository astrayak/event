import { colorForInstruction } from '../shared/effects.js';
import { faceRects, seatLayout, startVenue } from '../shared/venue.js';

const $ = (id) => document.getElementById(id);

const ui = {
  sessionSelect: $('session-select'),
  newSessionForm: $('new-session-form'),
  sessionName: $('session-name'),
  stopButton: $('stop-button'),
  sessionCode: $('session-code'),
  liveStatus: $('live-status'),
  liveText: $('live-text'),
  stageEmpty: $('stage-empty'),
  stageCreate: $('stage-create'),
  deleteSession: $('delete-session'),
  copyUrl: $('copy-url'),
  qrImg: $('qr-img'),
  identStart: $('ident-start'),
  identStop: $('ident-stop'),
  identHint: $('ident-hint'),
  deviceCount: $('device-count'),
  deviceList: $('device-list'),
  clearPositions: $('clear-positions'),
  cameraImg: $('camera-img'),
  cameraOffline: $('camera-offline'),
  calibOverlay: $('calib-overlay'),
  calibStart: $('calib-start'),
  calibClear: $('calib-clear'),
  calibHint: $('calib-hint'),
  mapCanvas: $('map-canvas'),
  visualType: $('visual-type'),
  effectColor: $('effect-color'),
  effectColor2: $('effect-color-2'),
  effectBackground: $('effect-background'),
  brightness: $('effect-brightness'),
  brightnessValue: $('brightness-value'),
  period: $('effect-period'),
  hz: $('effect-hz'),
  duration: $('effect-duration'),
  applyEffect: $('apply-effect'),
  resetEffect: $('reset-effect'),
  logoFile: $('logo-file'),
  gridCols: $('grid-cols'),
  gridRows: $('grid-rows'),
  useImage: $('use-image'),
  gridInfo: $('grid-info'),
  logoPreview: $('logo-preview'),
  previewCanvas: $('preview-canvas'),
  pick: $('pick'),
  capacityInput: $('capacity-input'),
  saveCapacity: $('save-capacity'),
  seatCount: $('seat-count'),
  seatCapacity: $('seat-capacity'),
  lightsOn: $('lights-on'),
  lightsOff: $('lights-off'),
  lightsStatus: $('lights-status'),
  faces: $('faces'),
  adminName: $('admin-name'),
  logout: $('logout'),
  stageGuests: $('stage-guests'),
  stageSeats: $('stage-seats'),
  stageFaces: $('stage-faces'),
  stageStatus: $('stage-status'),
  quickLightsOn: $('quick-lights-on'),
  quickLaunch: $('quick-launch'),
  quickStop: $('quick-stop'),
  guestList: $('guest-list'),
  seatGrid: $('seat-grid'),
  seatLayoutHint: $('seat-layout-hint'),
  seatMoveDevice: $('seat-move-device'),
  seatMoveNumber: $('seat-move-number'),
  seatMoveButton: $('seat-move-button'),
  launchCount: $('launch-count'),
  launchFaces: $('launch-faces'),
  launchBoth: $('launch-both'),
  showLights: $('show-lights'),
  openStage: $('open-stage'),
  fullscreenStage: $('fullscreen-stage'),
  seatRowsInput: $('seat-rows-input'),
  saveSeatRows: $('save-seat-rows'),
  seatRowsAuto: $('seat-rows-auto'),
  faceX: $('face-x'),
  faceY: $('face-y'),
  faceSize: $('face-size'),
  faceGap: $('face-gap'),
  faceMode: $('face-mode'),
  faceApply: $('face-apply'),
  faceReset: $('face-reset'),
  faceXValue: $('face-x-value'),
  seatEditor: $('seat-editor'),
  seatAddRow: $('seat-add-row'),
  faceCanvas: $('face-canvas'),
  facePhotoSize: $('face-photo-size'),
  facePhotoSizeValue: $('face-photo-size-value'),
  facePhotoReset: $('face-photo-reset'),
  faceSlotsClear: $('face-slots-clear'),
  obsUrl: $('obs-url'),
  obsTransparent: $('obs-transparent'),
  copyObs: $('copy-obs'),
  openObs: $('open-obs'),
  webcam: $('webcam'),
  webcamStart: $('webcam-start'),
  webcamStop: $('webcam-stop'),
  webcamHint: $('webcam-hint'),
  dashOverlay: $('dash-overlay'),
  dashSlide: $('dash-slide'),
  dashText: $('dash-text'),
  dashTitle: $('dash-title'),
  dashSub: $('dash-sub'),
  dashCount: $('dash-count'),
  seatMapCanvas: $('seat-map-canvas'),
  seatMapReset: $('seat-map-reset'),
  faceYValue: $('face-y-value'),
  faceSizeValue: $('face-size-value'),
  faceGapValue: $('face-gap-value'),
  castTitle: $('cast-title'),
  castSubtitle: $('cast-subtitle'),
  castPosition: $('cast-position'),
  castTextShow: $('cast-text-show'),
  castHide: $('cast-hide'),
  slideFile: $('slide-file'),
  slideUpload: $('slide-upload'),
  slideInfo: $('slide-info'),
  slidePrev: $('slide-prev'),
  slideNext: $('slide-next'),
  slideShow: $('slide-show'),
  slideClear: $('slide-clear'),
  castStatus: $('cast-status'),
  toast: $('toast')
};

const QUICK_FX = { solid: 'solid', wave: 'transition', rainbow: 'flicker' };

const state = {
  config: null,
  sessionId: null,
  session: null,
  socket: null,
  joinedSessionId: null,
  uploadGrid: null,
  selectedDevice: null,
  calibrating: false,
  calibPoints: [],
  autoStopTimer: null,
  faces: new Map()
};

let toastTimer = null;
function toast(message, isError = false) {
  ui.toast.textContent = message;
  ui.toast.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.className = 'toast'), 4000);
}

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    headers: { 'content-type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!response.ok) throw new Error(data.error || `Permintaan gagal (${response.status})`);
  return data;
}

async function cvPost(path, body, { silent = false } = {}) {
  if (!state.config) return null;
  try {
    const response = await fetch(`${state.config.cvStreamUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`Modul kamera error (${response.status})`);
    return await response.json();
  } catch (error) {
    if (!silent) toast(`Modul kamera tidak terjangkau: ${error.message}`, true);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
async function loadSessions(selectId) {
  try {
    const sessions = await api('/sessions');
    ui.sessionSelect.innerHTML = '<option value="">Pilih room…</option>';
    for (const session of sessions) {
      const option = document.createElement('option');
      option.value = session.id;
      option.textContent = `${session.name} (${session.seats ?? session.devices}/${session.capacity ?? '?'})`;
      ui.sessionSelect.appendChild(option);
    }
    if (selectId) {
      ui.sessionSelect.value = selectId;
      await openSession(selectId);
    } else if (state.sessionId) {
      ui.sessionSelect.value = state.sessionId;
    } else if (sessions.length) {
      // Open the room that was open last time, else the newest room.
      const remembered = localStorage.getItem(LAST_ROOM_KEY) || localStorage.getItem(LEGACY_LAST_ROOM_KEY);
      const target = sessions.find((s) => s.id === remembered) || sessions[0];
      ui.sessionSelect.value = target.id;
      await openSession(target.id);
    }
  } catch (error) {
    toast(error.message, true);
  }
}

async function createSession(name) {
  try {
    const session = await api('/sessions', { method: 'POST', body: { name } });
    await loadSessions(session.id);
    toast(`Room "${session.name}" dibuat. Tunjukkan QR ke tamu.`);
  } catch (error) {
    toast(error.message, true);
  }
}

async function openSession(sessionId) {
  const previousId = state.sessionId;
  if (state.socket && previousId && previousId !== sessionId) {
    state.socket.emit('operator:leave', { sessionId: previousId });
    state.joinedSessionId = null;
  }
  state.sessionId = sessionId || null;
  state.selectedDevice = null;
  state.calibPoints = [];
  state.calibrating = false;
  if (!sessionId) {
    state.session = null;
    state.faces = new Map();
    ui.qrImg.removeAttribute('src');
    ui.sessionCode.textContent = 'Belum ada room';
    updateStageEmpty();
    renderDevices();
    renderFaces();
    renderLights();
    renderStage();
    renderGuests();
    renderSeatGrid();
    drawMap();
    drawPreview();
    renderStageOverlay();
    return;
  }
  try {
    const session = await api(`/sessions/${sessionId}`);
    if (state.sessionId !== sessionId) return;
    state.session = {
      ...session,
      logo: session.logo ? { ...session.logo, cells: session.logoCells || session.logo.cells } : null,
      devices: session.devices || []
    };
    if (state.socket) state.socket.emit('operator:join', { sessionId });
    state.joinedSessionId = sessionId;
    localStorage.setItem(LAST_ROOM_KEY, sessionId);
    ui.qrImg.src = `/api/sessions/${sessionId}/qr`;
    cvPost('/session', { sessionId, code: session.code }, { silent: true });
    loadFaces(sessionId);
    updateStageEmpty();
    renderSession();
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
const LAST_ROOM_KEY = 'lumora.lastRoom';
const LEGACY_LAST_ROOM_KEY = 'intera.lastRoom';

const VISUAL_LABELS = {
  solid: 'warna solid',
  seats: 'warna kursi',
  transition: 'transisi warna',
  flicker: 'kedip',
  candle: 'lilin',
  logo: 'gambar',
  image: 'gambar',
  idle: 'mati',
  stop: 'berhenti'
};

function visualLabel(type) {
  return VISUAL_LABELS[type] || type || 'mati';
}

function updateStageEmpty() {
  if (ui.stageEmpty) ui.stageEmpty.classList.toggle('hidden', Boolean(state.sessionId));
  if (ui.deleteSession) ui.deleteSession.disabled = !state.sessionId;
}

function updateLiveStatus() {
  if (!ui.liveStatus) return;
  const session = state.session;
  let text = 'Siap';
  let mode = 'idle';
  if (!session) {
    text = 'Belum ada room';
  } else if (session.launch?.active) {
    const left = Math.max(1, Math.ceil((session.launch.endsAt - Date.now()) / 1000));
    text = `Hitung mundur ${left} detik`;
    mode = 'warn';
  } else if (session.visual && !['idle', 'stop'].includes(session.visual.type)) {
    text = `Lampu menyala · ${visualLabel(session.visual.type)}`;
    mode = 'on';
  } else if (session.show?.mode === 'faces') {
    text = 'Wajah tampil di panggung';
    mode = 'warn';
  } else if ((session.faces || 0) > 0) {
    text = `${session.faces} wajah siap`;
  }
  ui.liveText.textContent = text;
  ui.liveStatus.className = `live-status ${mode}`;
}

function renderSession() {
  const session = state.session;
  if (!session) return;
  ui.sessionCode.textContent = session.name || 'Room';

  const rows = session.seatRows || [];
  if (document.activeElement !== ui.seatRowsInput) {
    ui.seatRowsInput.value = rows.map((row) => `${row.name} ${row.count}`).join('\n');
  }
  renderFaceStyle();
  renderCastStatus();
  renderSeatEditor();
  renderObsUrl();
  renderStageOverlay();
  drawSeatMap();

  ui.seatCount.textContent = session.seats?.occupied ?? 0;
  ui.seatCapacity.textContent = session.capacity ?? 0;
  if (document.activeElement !== ui.capacityInput) ui.capacityInput.value = session.capacity ?? 20;
  renderLights();
  renderFaces();
  renderStage();
  renderGuests();
  renderSeatGrid();
  fillSeatMoveOptions();

  const identActive = Boolean(session.identification?.active);
  ui.identStart.disabled = identActive;
  ui.identStop.disabled = !identActive;
  ui.identHint.textContent = identActive
    ? 'Identifikasi berjalan. Setiap HP menampilkan warna unik untuk kamera.'
    : 'Setiap HP menampilkan warna unik. Kamera mencocokkannya dengan posisi HP.';

  ui.brightness.value = Math.round((session.visual?.params?.brightness ?? 0.6) * 100);
  ui.brightnessValue.textContent = `${ui.brightness.value}%`;
  if (session.visual?.type) {
    const type = session.visual.type === 'image' ? 'logo' : session.visual.type;
    if ([...ui.visualType.options].some((o) => o.value === type)) ui.visualType.value = type;
  }
  if (session.logo) {
    ui.gridInfo.textContent = `Grid tersimpan: ${session.logo.cols} × ${session.logo.rows} sel.`;
    ui.gridCols.value = session.logo.cols;
    ui.gridRows.value = session.logo.rows;
  }

  renderDevices();
  drawMap();
  drawPreview();
  markControls();
  updateLiveStatus();
  updateStageEmpty();
}

/** Highlight the sample buttons that match the session's current visual. */
function markControls() {
  const visual = state.session?.visual || { type: 'idle', params: {} };
  const params = visual.params || {};
  const color = params.color || params.colors?.[0];
  document.querySelectorAll('[data-mode]').forEach((button) => {
    const mode = button.dataset.mode;
    const on =
      (mode === 'dark' && ['idle', 'stop'].includes(visual.type)) ||
      (mode === 'seats' && visual.type === 'seats') ||
      (mode === 'color' && ['solid', 'transition', 'flicker', 'logo', 'image'].includes(visual.type)) ||
      (mode === 'candle' && visual.type === 'candle');
    button.classList.toggle('on', on);
  });
  document.querySelectorAll('[data-fx]').forEach((button) => {
    button.classList.toggle('on', QUICK_FX[button.dataset.fx] === visual.type);
  });
  document.querySelectorAll('[data-color]').forEach((button) => {
    button.classList.toggle('on', color === button.dataset.color);
  });
  if (ui.pick && color && /^#[0-9a-f]{6}$/i.test(color)) ui.pick.value = color;
}

// ---------------------------------------------------------------------------
// Seats, faces and lights
// ---------------------------------------------------------------------------
function addFace(face) {
  if (!face?.deviceId || !face.image) return;
  const picture = new Image();
  picture.src = face.image;
  state.faces.set(face.deviceId, { ...face, picture });
  renderFaces();
}

function renderFaces() {
  const list = [...state.faces.values()];
  if (!list.length) {
    ui.faces.innerHTML = '<p class="hint">Belum ada wajah. Minta peserta tekan LAUNCH.</p>';
    return;
  }
  ui.faces.innerHTML = '';
  for (const face of list) {
    const img = document.createElement('img');
    img.src = face.image;
    img.alt = `Peserta kursi ${(face.seat ?? 0) + 1}`;
    img.title = `Kursi ${(face.seat ?? 0) + 1}`;
    ui.faces.appendChild(img);
  }
  drawFaceEditor();
}

async function loadFaces(sessionId) {
  state.faces = new Map();
  try {
    const data = await api(`/sessions/${sessionId}/faces`);
    if (state.sessionId !== sessionId) return;
    for (const face of data.faces || []) addFace(face);
  } catch {
    /* keep an empty list */
  }
  renderFaces();
}

function renderLights() {
  const session = state.session;
  if (!ui.lightsStatus) return;
  if (!session) {
    ui.lightsStatus.textContent = 'Lampu mati. Saat dinyalakan, HP menghitung 5 detik dulu.';
    ui.lightsStatus.classList.remove('arming');
    updateLiveStatus();
    return;
  }
  if (session.launch?.active) {
    const left = Math.max(1, Math.ceil((session.launch.endsAt - Date.now()) / 1000));
    ui.lightsStatus.textContent = `Lampu menyala dalam ${left}… minta peserta angkat HP.`;
    ui.lightsStatus.classList.add('arming');
    updateLiveStatus();
    return;
  }
  ui.lightsStatus.classList.remove('arming');
  const on = !['idle', 'stop'].includes(session.visual?.type || 'idle');
  ui.lightsStatus.textContent = on
    ? `Lampu menyala (${visualLabel(session.visual.type)}). Panggung menampilkan lampu.`
    : `Lampu mati. ${session.faces || 0} peserta sudah Launch, wajah tampil di panggung.`;
  updateLiveStatus();
}

async function saveCapacity() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  try {
    const result = await api(`/sessions/${state.sessionId}/capacity`, {
      method: 'POST',
      body: { capacity: Number(ui.capacityInput.value) }
    });
    toast(`Jumlah kursi: ${result.capacity}.`);
  } catch (error) {
    toast(error.message, true);
  }
}

async function saveSeatRows(clear = false) {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const text = clear ? '' : ui.seatRowsInput.value;
  try {
    const result = await api(`/sessions/${state.sessionId}/seat-rows`, {
      method: 'POST',
      body: { rows: clear ? [] : text }
    });
    toast(clear ? 'Struktur kursi kembali otomatis.' : `Struktur kursi disimpan: ${result.capacity} kursi.`);
  } catch (error) {
    toast(error.message, true);
  }
}

/** Show the saved face position in the sliders. */
function renderFaceStyle() {
  const style = state.session?.faceStyle || { x: 50, y: 50, size: 100, gap: 0, mode: 'grid' };
  const set = (input, value) => {
    if (document.activeElement !== input) input.value = String(value);
  };
  set(ui.faceX, style.x);
  set(ui.faceY, style.y);
  set(ui.faceSize, style.size);
  set(ui.faceGap, style.gap);
  ui.faceMode.value = style.mode || 'grid';
  ui.faceXValue.textContent = `${style.x}%`;
  ui.faceYValue.textContent = `${style.y}%`;
  ui.faceSizeValue.textContent = `${style.size}%`;
  ui.faceGapValue.textContent = `${style.gap}%`;
}

async function saveFaceStyle(reset = false) {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const body = reset
    ? { x: 50, y: 50, size: 100, gap: 0, mode: 'grid' }
    : {
        x: Number(ui.faceX.value),
        y: Number(ui.faceY.value),
        size: Number(ui.faceSize.value),
        gap: Number(ui.faceGap.value),
        mode: ui.faceMode.value
      };
  try {
    await api(`/sessions/${state.sessionId}/face-style`, { method: 'POST', body });
    toast(reset ? 'Posisi wajah dikembalikan.' : 'Posisi wajah diperbarui.');
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------- text / slides on stage
function renderStageOverlay() {
  const cast = state.session?.broadcast;
  const hideAll = () => {
    ui.dashOverlay.classList.add('hidden');
    ui.dashSlide.classList.add('hidden');
    ui.dashText.classList.add('hidden');
    ui.dashCount.classList.add('hidden');
  };

  if (!cast || cast.kind === 'off') {
    hideAll();
    return;
  }

  if (cast.kind === 'slides' && cast.urls?.length) {
    ui.dashOverlay.classList.remove('hidden');
    ui.dashText.classList.add('hidden');
    ui.dashSlide.classList.remove('hidden');
    const index = Math.min(cast.urls.length - 1, Math.max(0, cast.index || 0));
    const url = cast.urls[index];
    if (ui.dashSlide.getAttribute('src') !== url) ui.dashSlide.src = url;
    if (cast.total > 1) {
      ui.dashCount.classList.remove('hidden');
      ui.dashCount.textContent = `${index + 1} / ${cast.total}`;
    } else {
      ui.dashCount.classList.add('hidden');
    }
    return;
  }

  if (cast.kind === 'text') {
    ui.dashOverlay.classList.remove('hidden');
    ui.dashSlide.classList.add('hidden');
    ui.dashCount.classList.add('hidden');
    ui.dashText.classList.remove('hidden');
    ui.dashText.className = `dash-text pos-${cast.position || 'bottom'}`;
    ui.dashTitle.textContent = cast.title || '';
    ui.dashSub.textContent = cast.subtitle || '';
    return;
  }

  if (cast.kind === 'image' && cast.url) {
    ui.dashOverlay.classList.remove('hidden');
    ui.dashText.classList.add('hidden');
    ui.dashCount.classList.add('hidden');
    ui.dashSlide.classList.remove('hidden');
    if (ui.dashSlide.getAttribute('src') !== cast.url) ui.dashSlide.src = cast.url;
    return;
  }

  hideAll();
}

// -------------------------------------------------------- seat map preview
const seatDrag = { index: null, preview: null, offsetX: 0, offsetY: 0 };

function seatMapSlots() {
  const slots = { ...(state.session?.seatMap || {}) };
  if (seatDrag.preview) slots[seatDrag.preview.index] = { x: seatDrag.preview.x, y: seatDrag.preview.y };
  return slots;
}

function drawSeatMap() {
  const canvas = ui.seatMapCanvas;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(240, Math.round(rect.width));
  const height = Math.round((width * 9) / 16);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#08060f';
  ctx.fillRect(0, 0, width, height);

  const session = state.session;
  const capacity = session?.capacity || 0;
  if (!capacity) {
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.font = '500 12px Space Grotesk, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Pilih room dulu.', width / 2, height / 2);
    canvas._seats = [];
    return;
  }

  const seats = seatLayout(capacity, session.seats?.layout, width, height, seatMapSlots());
  const bySeat = new Map();
  for (const device of session.devices || []) {
    if (Number.isInteger(device.seat)) bySeat.set(device.seat, device);
  }

  // LED frame, so the operator sees where the stage is.
  const lw = Math.min(width * 0.62, height * 0.98 * (16 / 9));
  const lh = (lw * 9) / 16;
  ctx.strokeStyle = 'rgba(255,255,255,.12)';
  ctx.strokeRect((width - lw) / 2, height * 0.055, lw, lh);

  for (const seat of seats) {
    const device = bySeat.get(seat.index);
    const r = 4 + seat.scale * 2.4;
    ctx.beginPath();
    ctx.arc(seat.x, seat.y, r, 0, Math.PI * 2);
    ctx.fillStyle = device ? device.seatColor || '#ff3d6e' : '#2a2438';
    ctx.fill();
    if (state.seatSelected === seat.index) {
      ctx.strokeStyle = '#ffb648';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (capacity <= 60) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '500 8px Space Grotesk, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(seat.index + 1), seat.x, seat.y - r - 3);
    }
  }
  canvas._seats = seats;
}

function seatMapAt(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  let best = null;
  let bestDist = 18 * 18;
  for (const seat of canvas._seats || []) {
    const dist = (seat.x - x) ** 2 + (seat.y - y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = { seat, x, y };
    }
  }
  return best;
}

async function saveSeatMap(index, x, y) {
  if (!state.sessionId) return;
  try {
    const result = await api(`/sessions/${state.sessionId}/seat-map`, {
      method: 'POST',
      body: { seat: index, x, y }
    });
    if (state.session) state.session.seatMap = result.seatMap;
  } catch (error) {
    toast(error.message, true);
  }
}

function bindSeatMap() {
  const canvas = ui.seatMapCanvas;
  if (!canvas) return;

  canvas.addEventListener('pointerdown', (event) => {
    const hit = seatMapAt(canvas, event);
    if (!hit) return;
    state.seatSelected = hit.seat.index;
    seatDrag.index = hit.seat.index;
    seatDrag.offsetX = hit.x - hit.seat.x;
    seatDrag.offsetY = hit.y - hit.seat.y;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* a mouse without capture still drags fine */
    }
    drawSeatMap();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (seatDrag.index === null) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width - seatDrag.offsetX;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height - seatDrag.offsetY;
    seatDrag.preview = {
      index: seatDrag.index,
      x: Math.round(Math.min(1, Math.max(0, x / canvas.width)) * 1000) / 10,
      y: Math.round(Math.min(1, Math.max(0, y / canvas.height)) * 1000) / 10
    };
    drawSeatMap();
  });

  canvas.addEventListener('pointerup', () => {
    if (seatDrag.preview) saveSeatMap(seatDrag.preview.index, seatDrag.preview.x, seatDrag.preview.y);
    seatDrag.index = null;
    seatDrag.preview = null;
    drawSeatMap();
  });

  canvas.addEventListener('pointercancel', () => {
    seatDrag.index = null;
    seatDrag.preview = null;
    drawSeatMap();
  });

  ui.seatMapReset.addEventListener('click', async () => {
    if (!state.sessionId) return toast('Pilih room dulu.', true);
    try {
      await api(`/sessions/${state.sessionId}/seat-map`, { method: 'POST', body: { clear: true } });
      if (state.session) state.session.seatMap = {};
      drawSeatMap();
      toast('Posisi kursi dikembalikan otomatis.');
    } catch (error) {
      toast(error.message, true);
    }
  });
}

function renderCastStatus() {
  const session = state.session;
  if (!session) return;
  const cast = session.broadcast;
  const positionLabel = { top: 'atas', middle: 'tengah', bottom: 'bawah' };
  if (cast?.kind === 'text') {
    ui.castStatus.textContent = `Tayangan: teks "${cast.title || cast.subtitle}" di ${
      positionLabel[cast.position] || 'bawah'
    }.`;
  } else if (cast?.kind === 'slides') {
    ui.castStatus.textContent = `Tayangan: slide ${cast.index + 1} dari ${cast.total}.`;
  } else {
    ui.castStatus.textContent = 'Tayangan: tidak ada.';
  }
  const slides = session.slides;
  if (slides?.total) {
    ui.slideInfo.textContent = `Slide siap: ${slides.total}. ${slides.name || ''}`.trim();
  } else if (!ui.slideFile.files?.length) {
    ui.slideInfo.textContent = 'Belum ada slide. File .pptx dibuka PowerPoint lalu diubah jadi gambar.';
  }
}

async function showTextOnProjector() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  try {
    await api(`/sessions/${state.sessionId}/broadcast`, {
      method: 'POST',
      body: {
        kind: 'text',
        title: ui.castTitle.value,
        subtitle: ui.castSubtitle.value,
        position: ui.castPosition.value
      }
    });
    toast('Teks tampil di proyektor.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function hideBroadcast() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  try {
    await api(`/sessions/${state.sessionId}/broadcast`, { method: 'POST', body: { kind: 'off' } });
    toast('Tayangan disembunyikan.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function uploadSlides() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const file = ui.slideFile.files?.[0];
  if (!file) return toast('Pilih file PPT atau gambar dulu.', true);
  ui.slideUpload.disabled = true;
  ui.slideInfo.textContent = `Mengubah ${file.name} jadi gambar… Ini bisa makan beberapa detik untuk PPT besar.`;
  try {
    const response = await fetch(`/api/sessions/${state.sessionId}/slides?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Unggah gagal (${response.status})`);
    toast(`${data.total} slide siap dan tampil di proyektor.`);
    state.session = state.session || {};
    state.session.slides = { assetId: data.assetId, urls: data.urls, total: data.total, name: file.name };
    renderCastStatus();
  } catch (error) {
    toast(error.message, true);
    ui.slideInfo.textContent = error.message;
  } finally {
    ui.slideUpload.disabled = false;
  }
}

async function showSlide(index) {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const total = state.session?.slides?.total || 0;
  if (!total) return toast('Unggah slide dulu.', true);
  const current = state.session?.broadcast?.kind === 'slides' ? state.session.broadcast.index : 0;
  const target = Math.min(total - 1, Math.max(0, Number.isFinite(index) ? index : current));
  try {
    await api(`/sessions/${state.sessionId}/broadcast`, {
      method: 'POST',
      body: { kind: 'slides', index: target }
    });
  } catch (error) {
    toast(error.message, true);
  }
}

async function stepSlide(delta) {
  const current = state.session?.broadcast?.kind === 'slides' ? state.session.broadcast.index : -1;
  await showSlide(current + delta);
}

async function clearSlides() {
  if (!state.sessionId) return;
  try {
    await api(`/sessions/${state.sessionId}/slides`, { method: 'DELETE' });
    state.session.slides = null;
    state.session.broadcast = null;
    ui.slideFile.value = '';
    renderCastStatus();
    toast('Slide dihapus.');
  } catch (error) {
    toast(error.message, true);
  }
}

// ------------------------------------------------------- seat structure edit
function seatRowsDraft() {
  const rows = state.session?.seatRows;
  if (Array.isArray(rows) && rows.length) return rows.map((row) => ({ ...row }));
  const capacity = state.session?.capacity || 20;
  const cols = state.session?.seats?.layout?.cols || 5;
  const out = [];
  let left = capacity;
  let i = 0;
  while (left > 0 && i < 60) {
    const count = Math.min(cols, left);
    out.push({ name: String.fromCharCode(65 + i), count });
    left -= count;
    i += 1;
  }
  return out.length ? out : [{ name: 'A', count: capacity }];
}

function renderSeatEditor() {
  const rows = seatRowsDraft();
  ui.seatEditor.innerHTML = '';
  rows.forEach((row, index) => {
    const item = document.createElement('div');
    item.className = 'seat-row-item';

    const name = document.createElement('input');
    name.type = 'text';
    name.value = row.name;
    name.maxLength = 12;
    name.setAttribute('aria-label', `Nama baris ${index + 1}`);
    name.addEventListener('change', () => {
      const next = seatRowsDraft();
      next[index].name = name.value.trim() || `Baris ${index + 1}`;
      applySeatRows(next);
    });

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'step';
    minus.textContent = '−';
    minus.title = 'Kurangi satu kursi';
    minus.addEventListener('click', () => {
      const next = seatRowsDraft();
      if (next[index].count <= 1) return;
      next[index].count -= 1;
      applySeatRows(next);
    });

    const count = document.createElement('span');
    count.className = 'seat-row-count';
    count.textContent = `${row.count} kursi`;

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'step';
    plus.textContent = '+';
    plus.title = 'Tambah satu kursi';
    plus.addEventListener('click', () => {
      const next = seatRowsDraft();
      if (next[index].count >= 200) return;
      next[index].count += 1;
      applySeatRows(next);
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'step remove';
    remove.textContent = '×';
    remove.title = 'Hapus baris ini';
    remove.addEventListener('click', () => {
      const next = seatRowsDraft().filter((_, i) => i !== index);
      if (!next.length) return toast('Minimal satu baris kursi.', true);
      applySeatRows(next);
    });

    item.append(name, minus, count, plus, remove);
    ui.seatEditor.appendChild(item);
  });
}

async function applySeatRows(rows) {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  ui.seatRowsInput.value = rows.map((row) => `${row.name} ${row.count}`).join('\n');
  try {
    const result = await api(`/sessions/${state.sessionId}/seat-rows`, {
      method: 'POST',
      body: { rows }
    });
    state.session.seatRows = result.seatRows;
    state.session.capacity = result.capacity;
    state.session.seats = result.seats;
    renderSeatEditor();
    renderSeatGrid();
    renderStage();
  } catch (error) {
    toast(error.message, true);
  }
}

function addSeatRow() {
  const rows = seatRowsDraft();
  const last = rows[rows.length - 1];
  rows.push({ name: `Baris ${rows.length + 1}`, count: last?.count || 10 });
  applySeatRows(rows);
}

// ------------------------------------------------------------------- OBS URL
function stageUrl({ obs = false, transparent = false } = {}) {
  if (!state.sessionId) return '';
  const token = state.session?.stageToken || '';
  const parts = [`session=${encodeURIComponent(state.sessionId)}`];
  if (token) parts.push(`key=${encodeURIComponent(token)}`);
  if (obs) parts.push('obs=1');
  if (transparent) parts.push('bg=transparent');
  return `${location.origin}/stage/?${parts.join('&')}`;
}

function renderObsUrl() {
  if (!ui.obsUrl) return;
  if (!state.sessionId) {
    ui.obsUrl.value = 'Pilih room dulu.';
    return;
  }
  ui.obsUrl.value = stageUrl({ obs: true, transparent: ui.obsTransparent.checked });
}

async function copyObsUrl() {
  renderObsUrl();
  const url = ui.obsUrl.value;
  try {
    await navigator.clipboard.writeText(url);
    toast('URL OBS disalin. Tempel di OBS Browser Source.');
  } catch {
    ui.obsUrl.select();
    toast('Tekan Ctrl+C untuk menyalin URL.');
  }
}

function openObs() {
  renderObsUrl();
  window.open(ui.obsUrl.value, 'lumora-obs', 'width=1920,height=1080');
}

// -------------------------------------------------------------------- webcam
const webcam = { stream: null, timer: null, buffer: null, palette: [] };

function paletteRgb() {
  const palette = state.config?.palette || [];
  return palette.map((entry) => {
    const hex = String(entry.hex || '').replace('#', '');
    return {
      code: entry.code,
      r: parseInt(hex.slice(0, 2), 16) || 0,
      g: parseInt(hex.slice(2, 4), 16) || 0,
      b: parseInt(hex.slice(4, 6), 16) || 0
    };
  });
}

async function startWebcam() {
  if (webcam.stream) return;
  if (!navigator.mediaDevices?.getUserMedia) return toast('Browser ini tidak memberi akses kamera.', true);
  try {
    webcam.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    ui.webcam.srcObject = webcam.stream;
    await ui.webcam.play().catch(() => {});
    webcam.buffer = document.createElement('canvas');
    webcam.buffer.width = 160;
    webcam.buffer.height = 90;
    webcam.palette = paletteRgb();
    ui.webcamHint.textContent = 'Kamera web jalan. Tekan Mulai identifikasi supaya HP menampilkan warna.';
    webcam.timer = setInterval(sendWebcamFrame, 800);
    toast('Kamera web aktif.');
  } catch (error) {
    toast(`Kamera web gagal: ${error.message}`, true);
  }
}

function stopWebcam() {
  clearInterval(webcam.timer);
  webcam.timer = null;
  for (const track of webcam.stream?.getTracks() || []) track.stop();
  webcam.stream = null;
  ui.webcam.srcObject = null;
  ui.webcamHint.textContent = 'Kamera web berhenti.';
}

/** Look at one camera frame, find the palette colours, report their places. */
function sendWebcamFrame() {
  if (!state.sessionId || !ui.webcam.videoWidth || !webcam.palette.length) return;
  const ctx = webcam.buffer.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(ui.webcam, 0, 0, webcam.buffer.width, webcam.buffer.height);
  const { data, width, height } = ctx.getImageData(0, 0, webcam.buffer.width, webcam.buffer.height);
  const buckets = new Map();

  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r + g + b < 150) continue;
      let best = null;
      let bestDist = 90 * 90 * 3;
      for (const colour of webcam.palette) {
        const dist = (r - colour.r) ** 2 + (g - colour.g) ** 2 + (b - colour.b) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          best = colour;
        }
      }
      if (!best) continue;
      const bucket = buckets.get(best.code) || { x: 0, y: 0, n: 0 };
      bucket.x += x / width;
      bucket.y += y / height;
      bucket.n += 1;
      buckets.set(best.code, bucket);
    }
  }

  const detections = [];
  for (const [code, bucket] of buckets) {
    if (bucket.n < 8) continue;
    detections.push({
      code,
      x: bucket.x / bucket.n,
      y: bucket.y / bucket.n,
      confidence: Math.min(1, bucket.n / 120)
    });
  }

  fetch('/api/cv/detections', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: state.sessionId, camera: 'webcam', detections })
  }).catch(() => {});
}

// ------------------------------------------------------- face photo placement
const faceDrag = { id: null, offsetX: 0, offsetY: 0, preview: null };

function faceEditorIds() {
  const devices = new Map((state.session?.devices || []).map((d) => [d.id, d]));
  return [...state.faces.keys()].sort((a, b) => {
    const da = devices.get(a);
    const db = devices.get(b);
    return (da?.seat ?? 999) - (db?.seat ?? 999);
  });
}

function drawFaceEditor() {
  const canvas = ui.faceCanvas;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(200, Math.round(rect.width));
  const height = Math.round((width * 9) / 16);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0a0812';
  ctx.fillRect(0, 0, width, height);

  const ids = faceEditorIds();
  if (!ids.length) {
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.font = '500 12px Space Grotesk, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada foto tamu.', width / 2, height / 2);
    canvas._rects = new Map();
    canvas._ids = ids;
    return;
  }

  const slots = { ...(state.session?.faceSlots || {}) };
  if (faceDrag.preview) slots[faceDrag.preview.id] = { ...(slots[faceDrag.preview.id] || { size: 20 }), ...faceDrag.preview };
  const rects = faceRects(ids, state.session?.faceStyle, slots);
  for (const id of ids) {
    const spot = rects.get(id);
    const picture = state.faces.get(id)?.picture;
    if (!spot || !picture?.complete) continue;
    const x = spot.x * width;
    const y = spot.y * height;
    const w = spot.w * width;
    const h = spot.h * height;
    const cover = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(
      picture,
      x + (w - picture.naturalWidth * cover) / 2,
      y + (h - picture.naturalHeight * cover) / 2,
      picture.naturalWidth * cover,
      picture.naturalHeight * cover
    );
    ctx.restore();
    if (state.faceSelected === id) {
      ctx.strokeStyle = '#ffb648';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
  }
  canvas._rects = rects;
  canvas._ids = ids;
}

function faceCenter(id) {
  const custom = state.session?.faceSlots?.[id];
  if (custom) return { x: Number(custom.x) || 50, y: Number(custom.y) || 50 };
  const spot = ui.faceCanvas?._rects?.get(id);
  if (spot) return { x: (spot.x + spot.w / 2) * 100, y: (spot.y + spot.h / 2) * 100 };
  return { x: 50, y: 50 };
}

function faceAt(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  const ids = canvas._ids || [];
  for (const id of [...ids].reverse()) {
    const spot = canvas._rects?.get(id);
    if (!spot) continue;
    if (x >= spot.x && x <= spot.x + spot.w && y >= spot.y && y <= spot.y + spot.h) {
      return { id, spot, x, y };
    }
  }
  return null;
}

async function saveFaceSlot(deviceId, spot) {
  if (!state.sessionId || !deviceId) return;
  try {
    await api(`/sessions/${state.sessionId}/face-slots`, {
      method: 'POST',
      body: { deviceId, x: spot.x, y: spot.y, size: spot.size }
    });
  } catch (error) {
    toast(error.message, true);
  }
}

function bindFaceEditor() {
  const canvas = ui.faceCanvas;
  if (!canvas) return;
  canvas.addEventListener('pointerdown', (event) => {
    const hit = faceAt(canvas, event);
    if (!hit) return;
    state.faceSelected = hit.id;
    faceDrag.id = hit.id;
    faceDrag.offsetX = event.clientX - (canvas.getBoundingClientRect().left + hit.spot.x * canvas.getBoundingClientRect().width);
    faceDrag.offsetY = event.clientY - (canvas.getBoundingClientRect().top + hit.spot.y * canvas.getBoundingClientRect().height);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* a mouse without capture still drags fine */
    }
    const size = Math.round((state.session?.faceSlots?.[hit.id]?.size || hit.spot.w * 100) * 10) / 10;
    ui.facePhotoSize.value = String(Math.max(5, Math.min(60, size)));
    ui.facePhotoSizeValue.textContent = `${ui.facePhotoSize.value}%`;
    drawFaceEditor();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!faceDrag.id) return;
    const rect = canvas.getBoundingClientRect();
    const spot = canvas._rects?.get(faceDrag.id);
    if (!spot) return;
    const left = Math.min(1 - spot.w, Math.max(0, (event.clientX - rect.left - faceDrag.offsetX) / rect.width));
    const top = Math.min(1 - spot.h, Math.max(0, (event.clientY - rect.top - faceDrag.offsetY) / rect.height));
    // The server stores the centre of the photo, not its top-left corner.
    faceDrag.preview = {
      id: faceDrag.id,
      x: Math.round((left + spot.w / 2) * 1000) / 10,
      y: Math.round((top + spot.h / 2) * 1000) / 10,
      size: Math.round(spot.w * 100)
    };
    drawFaceEditor();
  });

  canvas.addEventListener('pointerup', () => {
    if (faceDrag.preview) saveFaceSlot(faceDrag.preview.id, faceDrag.preview);
    faceDrag.id = null;
    faceDrag.preview = null;
    drawFaceEditor();
  });

  canvas.addEventListener('pointercancel', () => {
    faceDrag.id = null;
    faceDrag.preview = null;
    drawFaceEditor();
  });
}

async function resetSelectedFace() {
  if (!state.sessionId || !state.faceSelected) return toast('Klik foto dulu.', true);
  try {
    await api(`/sessions/${state.sessionId}/face-slots`, {
      method: 'POST',
      body: { deviceId: state.faceSelected, reset: true }
    });
    toast('Posisi foto dikembalikan.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function clearFaceSlots() {
  if (!state.sessionId) return;
  try {
    await api(`/sessions/${state.sessionId}/face-slots`, { method: 'POST', body: { clear: true } });
    toast('Semua posisi foto direset.');
  } catch (error) {
    toast(error.message, true);
  }
}

function visualOn() {
  return !['idle', 'stop', undefined, null].includes(state.session?.visual?.type);
}

function switchTab(name) {
  document.querySelectorAll('.tabs button').forEach((button) => {
    button.classList.toggle('on', button.dataset.tab === name);
  });
  document.querySelectorAll('[data-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== name;
  });
  if (name === 'settings') {
    drawMap();
    drawPreview();
    drawCalibration();
  }
  if (name === 'launch') drawFaceEditor();
  if (name === 'cast') renderObsUrl();
  if (name === 'seats') {
    renderSeatEditor();
    drawSeatMap();
  }
}

function renderStage() {
  const session = state.session;
  const connected = (session?.devices || []).filter((d) => d.connected).length;
  ui.stageGuests.textContent = connected;
  ui.stageSeats.textContent = `${session?.seats?.occupied ?? 0}/${session?.capacity ?? 0}`;
  ui.stageFaces.textContent = state.faces.size;
  if (ui.launchCount) {
    ui.launchCount.textContent = state.faces.size
      ? `${state.faces.size} wajah siap. Tekan LUNCURKAN WAJAH.`
      : 'Belum ada wajah. Minta tamu tekan LAUNCH di HP.';
  }
  if (!session) {
    ui.stageStatus.textContent = 'Belum ada room.';
    return;
  }
  if (session.launch?.active) {
    const left = Math.max(1, Math.ceil((session.launch.endsAt - Date.now()) / 1000));
    ui.stageStatus.textContent = `Hitung mundur ${left} detik. Lampu menyala setelah itu.`;
    return;
  }
  if (session.show?.mode === 'faces') {
    ui.stageStatus.textContent = 'Panggung menampilkan wajah tamu.';
    return;
  }
  ui.stageStatus.textContent = visualOn()
    ? `Lampu menyala (${session.visual.type}). Panggung menampilkan lampu.`
    : 'Lampu mati. Panggung menampilkan wajah tamu yang sudah Launch.';
}

function renderGuests() {
  const devices = (state.session?.devices || [])
    .slice()
    .sort((a, b) => (a.seat ?? 999) - (b.seat ?? 999));
  if (!devices.length) {
    ui.guestList.innerHTML = '<li class="empty">Belum ada tamu.</li>';
    return;
  }
  ui.guestList.innerHTML = '';
  for (const device of devices) {
    const li = document.createElement('li');
    const badge = document.createElement('span');
    badge.className = 'seat-badge';
    badge.textContent = device.seatNumber ? `Kursi ${device.seatNumber}` : 'Tanpa kursi';
    badge.style.background = device.seatColor || '#2a2634';
    const name = document.createElement('span');
    name.className = 'who-name';
    name.textContent = `#${device.shortId.toUpperCase()}`;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = device.connected ? (device.launched ? 'siap' : 'belum launch') : 'offline';
    const kick = document.createElement('button');
    kick.type = 'button';
    kick.className = 'mini';
    kick.textContent = 'Keluarkan';
    kick.addEventListener('click', () => kickDevice(device.id));
    li.append(badge, name, meta, kick);
    ui.guestList.appendChild(li);
  }
}

function renderSeatGrid() {
  const session = state.session;
  if (!session) {
    ui.seatGrid.innerHTML = '';
    return;
  }
  const layout = session.seats?.layout || { cols: 1, rows: 1 };
  ui.seatGrid.style.gridTemplateColumns = `repeat(${layout.cols}, minmax(0, 1fr))`;
  ui.seatLayoutHint.textContent = layout.custom
    ? `Struktur sendiri: ${layout.rows} baris, ${layout.cols} kolom. ${layout.names.join(' · ')}`
    : `Baris × kolom: ${layout.rows} × ${layout.cols}`;
  const chosen = Number(ui.seatMoveNumber.value);
  ui.seatGrid.innerHTML = '';
  for (const seat of session.seats?.seats || []) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(seat.number);
    button.title = seat.deviceId
      ? `Kursi ${seat.number}: #${seat.shortId}${seat.launched ? ' · siap' : ''}`
      : `Kursi ${seat.number}: kosong`;
    if (seat.deviceId) {
      button.classList.add('filled');
      button.style.background = seat.color;
    }
    if (chosen === seat.number) button.classList.add('chosen');
    button.addEventListener('click', () => {
      ui.seatMoveNumber.value = String(seat.number);
      renderSeatGrid();
    });
    ui.seatGrid.appendChild(button);
  }
}

function fillSeatMoveOptions() {
  const devices = (state.session?.devices || []).filter((d) => d.connected && d.seatNumber);
  const current = ui.seatMoveDevice.value;
  ui.seatMoveDevice.innerHTML = '<option value="">Pilih tamu…</option>';
  for (const device of devices) {
    const option = document.createElement('option');
    option.value = device.id;
    option.textContent = `#${device.shortId.toUpperCase()} · Kursi ${device.seatNumber}`;
    ui.seatMoveDevice.appendChild(option);
  }
  if ([...ui.seatMoveDevice.options].some((option) => option.value === current)) {
    ui.seatMoveDevice.value = current;
  }
}

async function moveSeat() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const deviceId = ui.seatMoveDevice.value;
  if (!deviceId) return toast('Pilih tamu dulu.', true);
  try {
    const result = await api(`/sessions/${state.sessionId}/devices/${deviceId}/seat`, {
      method: 'POST',
      body: { seat: Number(ui.seatMoveNumber.value) }
    });
    toast(result.swappedWith ? 'Kedua tamu bertukar kursi.' : 'Tamu dipindahkan ke kursi baru.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function kickDevice(deviceId) {
  if (!state.sessionId) return;
  try {
    await api(`/sessions/${state.sessionId}/devices/${deviceId}`, { method: 'DELETE' });
    toast('Tamu dikeluarkan.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function setShow(mode) {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  try {
    await api(`/sessions/${state.sessionId}/show`, { method: 'POST', body: { mode } });
    toast(mode === 'faces' ? 'Wajah tamu tampil di panggung.' : 'Panggung kembali ke lampu.');
  } catch (error) {
    toast(error.message, true);
  }
}

function openProjector() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const win = window.open(stageUrl(), 'lumora-stage', 'width=1280,height=720');
  if (!win) return toast('Popup diblokir. Izinkan popup untuk situs ini.', true);
  toast('Layar proyektor dibuka. Tarik ke layar proyektor lalu tekan F.');
}

async function toggleStageFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    const venue = document.querySelector('.venue');
    if (!venue?.requestFullscreen) return toast('Browser ini tidak mendukung layar penuh.', true);
    await venue.requestFullscreen();
  } catch {
    toast('Layar penuh ditolak. Tekan F11 sebagai gantinya.', true);
  }
}

async function launchBoth() {
  await setShow('faces');
  ui.visualType.value = 'seats';
  await startEffect();
}

function renderDevices() {
  const devices = state.session?.devices || [];
  const connected = devices.filter((d) => d.connected).length;
  ui.deviceCount.textContent = `${connected}/${devices.length}`;

  if (!devices.length) {
    ui.deviceList.innerHTML = '<li class="empty">Belum ada HP. Tunjukkan QR code ke tamu.</li>';
    return;
  }

  ui.deviceList.innerHTML = '';
  if (state.session) state.session.selectedDevice = state.selectedDevice;
  for (const device of devices) {
    const li = document.createElement('li');
    if (device.id === state.selectedDevice) li.classList.add('selected');

    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = device.colorHex || device.logoColor || '#20262e';

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = `#${device.shortId.toUpperCase()}`;

    const statePill = document.createElement('span');
    statePill.className = `pill ${device.connected ? 'ok' : 'bad'}`;
    statePill.textContent = device.connected ? 'online' : 'offline';

    const meta = document.createElement('span');
    meta.className = 'meta';
    if (device.position) {
      const pctX = Math.round(device.position.x * 100);
      const pctY = Math.round(device.position.y * 100);
      meta.textContent = `${pctX},${pctY} · ${Math.round(device.confidence * 100)}% ${device.source || ''}`;
    } else {
      meta.textContent = 'tanpa posisi';
    }

    li.append(swatch, name, statePill, meta);
    li.title = 'Klik untuk memilih HP ini, lalu klik peta untuk menaruhnya.';
    li.addEventListener('click', () => {
      state.selectedDevice = state.selectedDevice === device.id ? null : device.id;
      renderDevices();
    });
    // keep the stage highlight in sync with the list
    if (state.session) state.session.selectedDevice = state.selectedDevice;
    ui.deviceList.appendChild(li);
  }
}

function canvasSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width));
  canvas.height = Math.max(1, Math.round(rect.height));
  return { width: canvas.width, height: canvas.height };
}

function drawMap() {
  const canvas = ui.mapCanvas;
  if (!canvas) return;
  const { width, height } = canvasSize(canvas);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#16202c';
  ctx.lineWidth = 1;
  for (let i = 1; i < 10; i += 1) {
    ctx.beginPath();
    ctx.moveTo((width / 10) * i, 0);
    ctx.lineTo((width / 10) * i, height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, (height / 10) * i);
    ctx.lineTo(width, (height / 10) * i);
    ctx.stroke();
  }

  const corners = state.session?.calibration?.corners;
  if (corners?.length === 4) {
    ctx.strokeStyle = '#3b82f6';
    ctx.beginPath();
    corners.forEach((p, i) => {
      const x = p.x * width;
      const y = p.y * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }

  const devices = (state.session?.devices || []).filter((d) => d.position);
  for (const device of devices) {
    const x = device.position.x * width;
    const y = device.position.y * height;
    const color = device.logoColor || device.colorHex || '#8899aa';
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = device.id === state.selectedDevice ? '#ffffff' : '#0b0f14';
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(`#${device.shortId.toUpperCase()}`, x + 12, y + 3);
  }

  if (!devices.length) {
    ctx.fillStyle = '#5b6b7f';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Belum ada HP yang dipetakan.', 14, height - 14);
  }
}

function drawPreview() {
  const canvas = ui.previewCanvas;
  const session = state.session;
  if (!canvas || !session) return;
  const { width, height } = canvasSize(canvas);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, 0, width, height);
  const now = Date.now();

  if (session.logo) {
    const cellW = width / session.logo.cols;
    const cellH = height / session.logo.rows;
    for (let row = 0; row < session.logo.rows; row += 1) {
      for (let col = 0; col < session.logo.cols; col += 1) {
        ctx.fillStyle = session.logo.cells?.[row * session.logo.cols + col] || '#111';
        ctx.globalAlpha = 0.18;
        ctx.fillRect(col * cellW, row * cellH, cellW - 1, cellH - 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  const devices = session.devices || [];
  let fallbackIndex = 0;
  for (const device of devices) {
    let x = 0.5;
    let y = 0.9;
    let radius = 12;
    if (device.position) {
      x = device.position.x;
      y = device.position.y;
      radius = 14;
    } else {
      x = 0.06 + (fallbackIndex % 10) * 0.1;
      y = 0.94;
      fallbackIndex += 1;
    }
    const visual = session.visual || { type: 'idle', params: {} };
    const instruction = { type: visual.type, startedAt: visual.startedAt || 0, ...(visual.params || {}) };
    const color = session.identification?.active
      ? device.colorHex || '#ffffff'
      : visual.type === 'logo' || visual.type === 'image'
        ? device.logoColor || visual.params?.background || '#000000'
        : colorForInstruction(instruction, now, device.shortId.charCodeAt(0));
    const px = x * width;
    const py = y * height;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#00000088';
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------
function brightness() {
  return Number(ui.brightness.value) / 100;
}

function scheduleAutoStop(extraDelayMs = 0) {
  clearTimeout(state.autoStopTimer);
  const seconds = Number(ui.duration.value) || 0;
  if (seconds <= 0) return;
  state.autoStopTimer = setTimeout(async () => {
    if (!state.sessionId) return;
    try {
      await api(`/sessions/${state.sessionId}/visual`, { method: 'POST', body: { type: 'idle' } });
      toast('Efek berhenti karena durasinya selesai.');
    } catch (error) {
      toast(error.message, true);
    }
  }, seconds * 1000 + Math.max(0, extraDelayMs));
}

async function startEffect() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  const type = ui.visualType.value;
  const params = {
    brightness: brightness(),
    color: ui.effectColor.value,
    colors: [ui.effectColor.value, ui.effectColor2.value],
    periodMs: Number(ui.period.value) * 1000,
    hz: Number(ui.hz.value),
    background: ui.effectBackground.value,
    durationMs: Number(ui.duration.value) * 1000
  };

  if (type === 'flicker') {
    const ok = window.confirm(
      `Nyalakan efek "kedip"?\n\nKedip dibatasi maksimal 3 Hz dan ${Math.round(brightness() * 100)}% kecerahan. ` +
        'Jangan pakai kedip cepat di ruangan gelap. Tombol EMERGENCY STOP selalu siap.'
    );
    if (!ok) return;
  }
  if (type === 'logo' && !state.session?.logo) {
    return toast('Unggah gambar dulu di tab Lampu.', true);
  }

  try {
    const result = await api(`/sessions/${state.sessionId}/lights`, {
      method: 'POST',
      body: { type, params }
    });
    for (const warning of result.warnings || []) toast(warning);
    if (result.countdownMs > 0) {
      toast(`Hitung mundur ${Math.round(result.countdownMs / 1000)} detik. Minta peserta angkat HP.`);
    } else {
      toast('Lampu menyala.');
    }
    scheduleAutoStop(result.countdownMs || 0);
  } catch (error) {
    toast(error.message, true);
  }
}

async function resetEffect() {
  if (!state.sessionId) return;
  clearTimeout(state.autoStopTimer);
  try {
    await api(`/sessions/${state.sessionId}/visual`, { method: 'POST', body: { type: 'idle' } });
  } catch (error) {
    toast(error.message, true);
  }
}

async function emergencyStop() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  clearTimeout(state.autoStopTimer);
  try {
    await api(`/sessions/${state.sessionId}/stop`, { method: 'POST' });
    toast('EMERGENCY STOP: semua layar dimatikan.');
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------------------
// Identification and mapping
// ---------------------------------------------------------------------------
async function startIdentification() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  try {
    const result = await api(`/sessions/${state.sessionId}/identification/start`, { method: 'POST' });
    toast(`Identifikasi aktif untuk ${result.devices} HP.`);
  } catch (error) {
    toast(error.message, true);
  }
}

async function stopIdentification() {
  if (!state.sessionId) return;
  try {
    await api(`/sessions/${state.sessionId}/identification/stop`, { method: 'POST' });
    toast('Identifikasi berhenti.');
  } catch (error) {
    toast(error.message, true);
  }
}

async function clearPositions() {
  if (!state.sessionId) return;
  try {
    await api(`/sessions/${state.sessionId}/positions/clear`, { method: 'POST' });
    toast('Posisi HP di peta dihapus.');
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------------------
// Camera calibration
// ---------------------------------------------------------------------------
function drawCalibration() {
  const canvas = ui.calibOverlay;
  const { width, height } = canvasSize(canvas);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const corners = state.session?.calibration?.corners || [];
  const all = state.calibrating ? state.calibPoints : corners;
  if (all.length) {
    ctx.strokeStyle = state.calibrating ? '#f59e0b' : '#3b82f6';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    if (all.length > 1) {
      ctx.beginPath();
      all.forEach((p, i) => {
        const x = p.x * width;
        const y = p.y * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    for (const p of all) {
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (state.calibrating) {
    ui.calibHint.textContent =
      state.calibPoints.length < 4
        ? `Klik sudut ${state.calibPoints.length + 1} dari 4.`
        : 'Kalibrasi dikirim.';
  } else {
    ui.calibHint.textContent =
      'Klik empat sudut area penonton di video: kiri atas, kanan atas, kanan bawah, kiri bawah.';
  }
}

function handleCalibrationClick(event) {
  if (!state.calibrating) return;
  const rect = ui.calibOverlay.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  state.calibPoints.push({ x, y });
  drawCalibration();
  if (state.calibPoints.length === 4) finishCalibration();
}

async function finishCalibration() {
  const corners = state.calibPoints.slice(0, 4);
  state.calibrating = false;
  try {
    if (state.sessionId) {
      await api(`/sessions/${state.sessionId}/calibration`, { method: 'POST', body: { corners } });
      await cvPost('/calibrate', { sessionId: state.sessionId, corners });
      toast('Kalibrasi tersimpan. Posisi kamera sekarang memakai area penonton.');
    }
  } catch (error) {
    toast(error.message, true);
  }
  state.calibPoints = [];
  drawCalibration();
}

function startCalibration() {
  if (!state.sessionId) return toast('Pilih room dulu.', true);
  state.calibrating = true;
  state.calibPoints = [];
  drawCalibration();
}

async function resetCalibration() {
  state.calibrating = false;
  state.calibPoints = [];
  drawCalibration();
  if (state.sessionId) {
    try {
      await api(`/sessions/${state.sessionId}/calibration`, { method: 'POST', body: { clear: true } });
    } catch {
      /* ignore */
    }
  }
  await cvPost('/calibrate', { sessionId: state.sessionId, clear: true });
  toast('Kalibrasi dihapus.');
}

// ---------------------------------------------------------------------------
// Logo upload and grid
// ---------------------------------------------------------------------------
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('File gambar tidak bisa dibaca.'));
      image.src = reader.result;
    };
    reader.onerror = () => reject(new Error('File tidak bisa dibaca.'));
    reader.readAsDataURL(file);
  });
}

/** Average colour of each grid cell, using a temporary canvas. */
function sampleGrid(image, cols, rows) {
  const cellSize = 16;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellSize;
  canvas.height = rows * cellSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const data = ctx.getImageData(col * cellSize, row * cellSize, cellSize, cellSize).data;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3] / 255;
        r += data[i] * alpha;
        g += data[i + 1] * alpha;
        b += data[i + 2] * alpha;
        count += 1;
      }
      const hex = (v) => Math.round(v / count).toString(16).padStart(2, '0');
      cells.push(`#${hex(r)}${hex(g)}${hex(b)}`);
    }
  }
  return { cols, rows, cells };
}

function drawGridPreview(grid) {
  const canvas = ui.logoPreview;
  canvas.classList.remove('hidden');
  const ctx = canvas.getContext('2d');
  canvas.width = grid.cols * 32;
  canvas.height = grid.rows * 32;
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  grid.cells.forEach((color, index) => {
    const col = index % grid.cols;
    const row = Math.floor(index / grid.cols);
    ctx.fillStyle = color;
    ctx.fillRect(col * 32, row * 32, 31, 31);
  });
}

async function buildGridFromFile() {
  const file = ui.logoFile.files?.[0];
  if (!file) return toast('Pilih gambar dulu.', true);
  const cols = Math.max(1, Math.min(32, Number(ui.gridCols.value) || 8));
  const rows = Math.max(1, Math.min(32, Number(ui.gridRows.value) || 5));
  try {
    const image = await loadImageFile(file);
    const grid = sampleGrid(image, cols, rows);
    state.uploadGrid = grid;
    drawGridPreview(grid);
    if (!state.sessionId) {
      ui.gridInfo.textContent = 'Grid siap. Pilih room lalu pakai gambar lagi.';
      return;
    }
    await api(`/sessions/${state.sessionId}/logo`, { method: 'POST', body: grid });
    if (state.session) {
      state.session.logo = {
        cols,
        rows,
        cells: grid.cells,
        background: grid.background || '#000000',
        hasImage: true
      };
    }
    ui.gridInfo.textContent = `Gambar ${cols} × ${rows} siap. Kursi menyala mengikuti gambar.`;
    ui.visualType.value = 'logo';
    await startEffect();
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------------------------------------------------------------------------
// Socket and boot
// ---------------------------------------------------------------------------
function initSocket() {
  state.socket = io();
  state.socket.on('session:state', (session) => {
    if (session.id !== state.sessionId) return;
    state.session = { ...session, devices: session.devices || [] };
    renderSession();
  });
  state.socket.on('face:update', (face) => {
    if (!face?.deviceId) return;
    if (face.image) {
      addFace(face);
    } else {
      state.faces.delete(face.deviceId);
      renderFaces();
    }
  });
  state.socket.on('faces:list', (faces) => {
    state.faces = new Map();
    for (const face of faces || []) addFace(face);
    renderFaces();
  });
  state.socket.on('connect', () => {
    if (state.sessionId) state.socket.emit('operator:join', { sessionId: state.sessionId });
  });
}

function bindEvents() {
  ui.newSessionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = ui.sessionName.value.trim();
    if (!name) return;
    ui.sessionName.value = '';
    createSession(name);
  });

  ui.sessionSelect.addEventListener('change', () => openSession(ui.sessionSelect.value));

  ui.copyUrl.addEventListener('click', async () => {
    const url = state.session?.joinUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast('Link tamu disalin. Kirim ke peserta atau tempel di chat.');
    } catch {
      toast(url);
    }
  });

  ui.identStart.addEventListener('click', startIdentification);
  ui.identStop.addEventListener('click', stopIdentification);
  ui.clearPositions.addEventListener('click', clearPositions);
  ui.applyEffect.addEventListener('click', startEffect);
  ui.resetEffect.addEventListener('click', resetEffect);
  ui.stopButton.addEventListener('click', emergencyStop);
  ui.calibStart.addEventListener('click', startCalibration);
  ui.calibClear.addEventListener('click', resetCalibration);
  ui.calibOverlay.addEventListener('click', handleCalibrationClick);
  ui.useImage.addEventListener('click', buildGridFromFile);
  ui.logoFile.addEventListener('change', () => {
    const file = ui.logoFile.files?.[0];
    if (file) ui.gridInfo.textContent = `${file.name} dipilih. Tekan "Pakai gambar".`;
  });
  ui.saveCapacity.addEventListener('click', saveCapacity);
  ui.lightsOn.addEventListener('click', () => startEffect());
  ui.lightsOff.addEventListener('click', resetEffect);
  ui.quickLightsOn.addEventListener('click', () => startEffect());
  ui.quickStop.addEventListener('click', resetEffect);
  ui.quickLaunch.addEventListener('click', () => setShow('faces'));
  ui.launchFaces.addEventListener('click', () => setShow('faces'));
  ui.showLights.addEventListener('click', () => setShow('idle'));
  ui.openStage.addEventListener('click', openProjector);
  ui.fullscreenStage.addEventListener('click', toggleStageFullscreen);
  ui.launchBoth.addEventListener('click', launchBoth);
  ui.saveSeatRows.addEventListener('click', () => saveSeatRows(false));
  ui.seatRowsAuto.addEventListener('click', () => saveSeatRows(true));
  ui.seatAddRow.addEventListener('click', addSeatRow);
  bindSeatMap();
  ui.obsTransparent.addEventListener('change', renderObsUrl);
  ui.copyObs.addEventListener('click', copyObsUrl);
  ui.openObs.addEventListener('click', openObs);
  ui.webcamStart.addEventListener('click', startWebcam);
  ui.webcamStop.addEventListener('click', stopWebcam);
  ui.facePhotoReset.addEventListener('click', resetSelectedFace);
  ui.faceSlotsClear.addEventListener('click', clearFaceSlots);
  bindFaceEditor();
  ui.facePhotoSize.addEventListener('input', () => {
    ui.facePhotoSizeValue.textContent = `${ui.facePhotoSize.value}%`;
    if (!state.faceSelected) return;
    const center = faceCenter(state.faceSelected);
    faceDrag.preview = {
      id: state.faceSelected,
      x: center.x,
      y: center.y,
      size: Number(ui.facePhotoSize.value)
    };
    drawFaceEditor();
  });
  ui.facePhotoSize.addEventListener('change', () => {
    if (!state.faceSelected || !state.sessionId) return;
    const center = faceCenter(state.faceSelected);
    saveFaceSlot(state.faceSelected, {
      x: center.x,
      y: center.y,
      size: Number(ui.facePhotoSize.value)
    });
    faceDrag.preview = null;
  });
  ui.faceApply.addEventListener('click', () => saveFaceStyle(false));
  ui.faceReset.addEventListener('click', () => saveFaceStyle(true));
  const faceLabel = () => {
    ui.faceXValue.textContent = `${ui.faceX.value}%`;
    ui.faceYValue.textContent = `${ui.faceY.value}%`;
    ui.faceSizeValue.textContent = `${ui.faceSize.value}%`;
    ui.faceGapValue.textContent = `${ui.faceGap.value}%`;
  };
  for (const slider of [ui.faceX, ui.faceY, ui.faceSize, ui.faceGap]) {
    slider.addEventListener('input', faceLabel);
  }
  ui.castTextShow.addEventListener('click', showTextOnProjector);
  ui.castHide.addEventListener('click', hideBroadcast);
  ui.slideUpload.addEventListener('click', uploadSlides);
  ui.slideShow.addEventListener('click', () => stepSlide(1));
  ui.slidePrev.addEventListener('click', () => stepSlide(-1));
  ui.slideNext.addEventListener('click', () => stepSlide(1));
  ui.slideClear.addEventListener('click', clearSlides);
  ui.seatMoveButton.addEventListener('click', moveSeat);
  ui.seatMoveNumber.addEventListener('input', renderSeatGrid);
  document.querySelectorAll('.tabs button').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });
  ui.logout.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    location.href = '/login/';
  });
  ui.brightness.addEventListener('input', () => {
    ui.brightnessValue.textContent = `${ui.brightness.value}%`;
  });

  // Sample buttons: Dark, Colors, Candle, Solid / Wave / Flash, colour swatches.
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode], button[data-fx], button[data-color]');
    if (!button) return;
    if (button.dataset.mode === 'dark') return resetEffect();
    if (button.dataset.mode === 'candle') {
      ui.visualType.value = 'candle';
      return startEffect();
    }
    if (button.dataset.mode === 'seats') {
      ui.visualType.value = 'seats';
      return startEffect();
    }
    if (button.dataset.mode === 'color') {
      if (!['solid', 'transition', 'flicker'].includes(ui.visualType.value)) ui.visualType.value = 'solid';
      return startEffect();
    }
    if (button.dataset.fx) {
      ui.visualType.value = QUICK_FX[button.dataset.fx];
      return startEffect();
    }
    if (button.dataset.color) {
      ui.effectColor.value = button.dataset.color;
      ui.visualType.value = 'solid';
      return startEffect();
    }
  });

  ui.pick?.addEventListener('change', () => {
    ui.effectColor.value = ui.pick.value;
    ui.visualType.value = 'solid';
    startEffect();
  });



  ui.mapCanvas.addEventListener('click', async (event) => {
    if (!state.selectedDevice || !state.sessionId) {
      toast('Pilih HP di daftar Mapping HP dulu.');
      return;
    }
    const rect = ui.mapCanvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    try {
      await api(`/sessions/${state.sessionId}/devices/${state.selectedDevice}/position`, {
        method: 'POST',
        body: { x, y }
      });
      toast('Posisi HP disimpan.');
    } catch (error) {
      toast(error.message, true);
    }
  });

  window.addEventListener('resize', () => {
    drawMap();
    drawPreview();
    drawCalibration();
    drawFaceEditor();
    drawSeatMap();
  });

  // Fast keys: L = lights on, M = lights off, F = face wall, P = projector.
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    const key = event.key.toLowerCase();
    if (key === 'l') startEffect();
    else if (key === 'm') resetEffect();
    else if (key === 'f') setShow('faces');
    else if (key === 'p') openProjector();
  });

  // Refresh the previews (effects animate over time).
  setInterval(() => {
    drawPreview();
    drawMap();
    renderLights();
    renderStage();
  }, 500);
}

function setupCamera() {
  if (!state.config) return;
  const url = `${state.config.cvStreamUrl}/stream`;
  ui.cameraImg.src = url;
  ui.cameraOffline.classList.remove('hidden');
  ui.cameraImg.addEventListener('load', () => ui.cameraOffline.classList.add('hidden'));
  ui.cameraImg.addEventListener('error', () => ui.cameraOffline.classList.remove('hidden'));
}

async function boot() {
  try {
    state.config = await api('/config');
  } catch (error) {
    toast(error.message, true);
  }
  initSocket();
  bindEvents();
  setupCamera();
  startVenue($('venue'), () => ({ session: state.session, faces: state.faces }));
  fetch('/api/auth/me')
    .then((response) => response.json())
    .then((me) => {
      if (me?.username && ui.adminName) ui.adminName.textContent = me.username;
    })
    .catch(() => {});
  await loadSessions();
  drawCalibration();
}

boot();
