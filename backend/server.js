import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import { config } from './config.js';
import { setIo } from './realtime.js';
import { apiRouter } from './routes/api.js';
import { authRouter } from './routes/auth.js';
import { initSocket } from './socket/index.js';
import { adminFromRequest, cookieValue, validStageToken } from './services/authService.js';
import { ensureDefaultAdmin } from './services/adminService.js';
import { installExitSave, restoreStore } from './services/sessionStore.js';
import { slidesDir } from './services/storeService.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, '../frontend');

/**
 * Build the Express app + Socket.IO server.
 * @param {{port?: number, host?: string}} options
 */
export function createServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: { origin: '*' },
    maxHttpBufferSize: 4e6
  });
  setIo(io);

  app.use(express.json({ limit: '4mb' }));
  app.use('/api/auth', authRouter());
  app.use('/api', apiRouter());

  app.get('/health', (req, res) => {
    res.json({ ok: true, uptime: process.uptime(), baseUrl: config.baseUrl });
  });

  app.use('/shared', express.static(path.join(frontendDir, 'shared')));
  app.use('/audience', express.static(path.join(frontendDir, 'audience')));
  app.use('/login', express.static(path.join(frontendDir, 'login')));

  // The dashboard is only for signed-in admins.
  const dashboardDir = path.join(frontendDir, 'dashboard');
  app.get(/^\/dashboard$/, (req, res) => res.redirect('/dashboard/'));
  app.use('/dashboard', (req, res, next) => {
    if (!adminFromRequest(req)) return res.redirect('/login/?next=/dashboard/');
    next();
  });
  app.use('/dashboard', express.static(dashboardDir));

  // Projector view: the same city stage, without the controls. The page needs
  // the admin cookie or the per-room stage key, so an OBS Browser source works
  // without a login. CSS and JS files are public; they contain no data.
  app.use('/stage', (req, res, next) => {
    if (/\.(css|js|map|png|jpe?g|webp|svg|ico|woff2?)$/i.test(req.path)) return next();
    if (adminFromRequest(req)) return next();
    const sessionId = String(req.query?.session || '');
    const stageKey = String(req.query?.key || '');
    if (validStageToken(sessionId, stageKey)) {
      // Let the projector load slide images too, without an admin login.
      res.cookie('lumora_stage', `${sessionId}.${stageKey}`, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 12 * 60 * 60 * 1000
      });
      return next();
    }
    return res.redirect('/login/?next=/stage/');
  });
  app.use('/stage', express.static(path.join(frontendDir, 'stage')));

  // Slide images for the projector: the admin cookie, or the stage cookie
  // that the projector page received with its room key.
  app.use('/slides', (req, res, next) => {
    if (adminFromRequest(req)) return next();
    const sessionId = String(req.path.split('/')[1] || '');
    const stageCookie = cookieValue(req.headers?.cookie, 'lumora_stage') || '';
    const [cookieSession, cookieToken] = stageCookie.split('.');
    if (sessionId && cookieSession === sessionId && validStageToken(sessionId, cookieToken)) {
      return next();
    }
    return res.status(401).json({ error: 'Masuk sebagai admin dulu.' });
  });
  app.use('/slides', express.static(slidesDir));

  app.get('/', (req, res) => res.redirect(adminFromRequest(req) ? '/dashboard/' : '/login/'));
  app.get('/join/:code', (req, res) => res.redirect(`/audience/?code=${req.params.code}`));

  // Put back the rooms that were saved before the last stop.
  const restored = restoreStore();
  if (restored.sessions) {
    console.log(`[store] ${restored.sessions} room, ${restored.devices} tamu dimuat dari database/sessions.json`);
  }

  initSocket(io);

  // Only signed-in admins may join the operator room. A projector page may
  // also join with the stage key from its URL (needed for OBS).
  io.use((socket, next) => {
    socket.data.admin = Boolean(adminFromRequest(socket.request));
    const auth = socket.handshake.auth || {};
    const stageSession = String(auth.sessionId || '');
    socket.data.stageSession =
      stageSession && validStageToken(stageSession, auth.stageToken) ? stageSession : null;
    next();
  });

  return { app, server, io };
}

export function startServer({ port = config.port, host = '0.0.0.0' } = {}) {
  const { app, server, io } = createServer();
  installExitSave();
  const admin = ensureDefaultAdmin();
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve({ app, server, io, port: server.address().port, admin });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}
