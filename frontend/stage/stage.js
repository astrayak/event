import { startVenue } from '../shared/venue.js';

// The projector view: only the city stage, no controls. It listens like an
// operator, so the stage, the light show, the faces and the slides stay in step.

const params = new URLSearchParams(location.search);
const wanted = params.get('session');
const stageKey = params.get('key') || '';
const obsMode = params.get('obs') === '1';
const transparent = params.get('bg') === 'transparent';
if (obsMode) document.body.classList.add('obs');
if (transparent) document.body.classList.add('transparent');

const state = { session: null, faces: new Map() };
const canvas = document.getElementById('venue');
const bar = document.getElementById('bar');
const roomEl = document.getElementById('room');
const countEl = document.getElementById('count');
const hint = document.getElementById('hint');
const overlay = document.getElementById('overlay');
const ovSlide = document.getElementById('ov-slide');
const ovImage = document.getElementById('ov-image');
const ovText = document.getElementById('ov-text');
const ovTitle = document.getElementById('ov-title');
const ovSub = document.getElementById('ov-sub');
const ovCount = document.getElementById('ov-count');

startVenue(canvas, () => state, { transparent });

// ------------------------------------------------------------ countdown
const bigCount = document.getElementById('big-count');
const bcNumber = document.getElementById('bc-number');
let countTimer = null;

function setCountdown(endsAt) {
  if (!endsAt) {
    bigCount.classList.add('hidden');
    clearInterval(countTimer);
    countTimer = null;
    return;
  }
  const tick = () => {
    const left = endsAt - Date.now();
    if (left <= 0) {
      bigCount.classList.add('hidden');
      clearInterval(countTimer);
      countTimer = null;
      return;
    }
    bcNumber.textContent = String(Math.max(1, Math.ceil(left / 1000)));
    bigCount.classList.remove('hidden');
  };
  clearInterval(countTimer);
  tick();
  countTimer = setInterval(tick, 100);
}

const socket = io({ auth: { sessionId: wanted || '', stageToken: stageKey } });
let joined = null;

socket.on('connect', async () => {
  if (!joined) joined = await pickSession();
  if (joined) socket.emit('operator:join', { sessionId: joined });
});

socket.on('session:state', (session) => {
  if (joined && session.id !== joined) return;
  joined = session.id;
  state.session = session;
  roomEl.textContent = session.name || 'Room';
  countEl.textContent = `${(session.devices || []).filter((d) => d.connected).length} tamu`;
  setCountdown(session.launch?.active ? session.launch.endsAt : null);
  renderBroadcast(session.broadcast);
});

socket.on('faces:list', (list) => {
  state.faces = new Map();
  for (const face of list || []) addFace(face);
});

socket.on('face:update', (face) => {
  if (!face?.deviceId) return;
  if (face.image) addFace(face);
  else state.faces.delete(face.deviceId);
});

function addFace(face) {
  if (!face?.image || !face.deviceId) return;
  const image = new Image();
  image.src = face.image;
  image.onload = () => state.faces.set(face.deviceId, image);
}

/** Text, image or slides from the operator. */
function renderBroadcast(cast) {
  const hideAll = () => {
    overlay.classList.add('hidden');
    ovSlide.classList.add('hidden');
    ovImage.classList.add('hidden');
    ovText.classList.add('hidden');
    ovCount.classList.add('hidden');
  };

  if (!cast || cast.kind === 'off') {
    hideAll();
    return;
  }

  if (cast.kind === 'text') {
    overlay.classList.remove('hidden');
    ovSlide.classList.add('hidden');
    ovImage.classList.add('hidden');
    ovCount.classList.add('hidden');
    ovText.classList.remove('hidden');
    ovText.className = `ov-text pos-${cast.position || 'bottom'}`;
    ovTitle.textContent = cast.title || '';
    ovSub.textContent = cast.subtitle || '';
    return;
  }

  if (cast.kind === 'slides' && cast.urls?.length) {
    overlay.classList.remove('hidden');
    ovText.classList.add('hidden');
    ovImage.classList.add('hidden');
    ovSlide.classList.remove('hidden');
    const index = Math.min(cast.urls.length - 1, Math.max(0, cast.index || 0));
    const url = cast.urls[index];
    if (ovSlide.getAttribute('src') !== url) ovSlide.src = url;
    if (cast.total > 1) {
      ovCount.classList.remove('hidden');
      ovCount.textContent = `${index + 1} / ${cast.total}`;
    } else {
      ovCount.classList.add('hidden');
    }
    return;
  }

  if (cast.kind === 'image' && cast.url) {
    overlay.classList.remove('hidden');
    ovText.classList.add('hidden');
    ovSlide.classList.add('hidden');
    ovImage.classList.remove('hidden');
    if (ovImage.getAttribute('src') !== cast.url) ovImage.src = cast.url;
    return;
  }

  hideAll();
}

async function pickSession() {
  if (wanted) return wanted;
  try {
    const response = await fetch('/api/sessions');
    if (!response.ok) return null;
    const list = await response.json();
    return list?.[0]?.id || null;
  } catch {
    return null;
  }
}

let hideTimer = null;
function wake() {
  bar.classList.add('show');
  document.body.classList.remove('idle');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    bar.classList.remove('show');
    document.body.classList.add('idle');
  }, 2600);
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    /* the browser can refuse; the user can press F11 */
  }
}

document.getElementById('fs').addEventListener('click', toggleFullscreen);
document.addEventListener('mousemove', wake);
document.addEventListener('touchstart', wake, { passive: true });
document.addEventListener('dblclick', toggleFullscreen);
document.addEventListener('keydown', (event) => {
  if (event.key === 'f' || event.key === 'F') {
    event.preventDefault();
    toggleFullscreen();
  }
  if (event.key === 'h' || event.key === 'H') hint.classList.toggle('hidden');
});

wake();
