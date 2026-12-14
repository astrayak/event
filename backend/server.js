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
import { adminFromRequest } from './services/authService.js';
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

  // Projector view: the same city stage, without the controls.
  app.use('/stage', (req, res, next) => {
    if (!adminFromRequest(req)) return res.redirect('/login/?next=/stage/');
    next();
  });
  app.use('/stage', express.static(path.join(frontendDir, 'stage')));

  // Slide images for the projector (admin only).
  app.use('/slides', (req, res, next) => {
    if (!adminFromRequest(req)) return res.status(401).json({ error: 'Admin login is required.' });
    next();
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

  // Only signed-in admins may join the operator room.
  io.use((socket, next) => {
    socket.data.admin = Boolean(adminFromRequest(socket.request));
    next();
  });

  return { app, server, io };
}

export function startServer({ port = config.port, host = '0.0.0.0' } = {}) {
  const { app, server, io } = createServer();
  installExitSave();
  const admin = ensureDefaultAdmin();
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      resolve({ app, server, io, port: server.address().port, admin });
    });
  });
}
