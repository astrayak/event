import 'dotenv/config';
import os from 'node:os';

/** First non-internal IPv4 address of this machine, or 127.0.0.1. */
function lanAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

const envPort = Number(process.env.PORT);
// Ignore missing, 0 or out-of-range values (some shells export PORT=0).
const port = Number.isInteger(envPort) && envPort > 0 && envPort < 65536 ? envPort : 3000;

export const config = {
  port,
  baseUrl: (process.env.PUBLIC_BASE_URL || `http://${lanAddress()}:${port}`).replace(/\/$/, ''),
  cvStreamUrl: (process.env.CV_STREAM_URL || 'http://127.0.0.1:8001').replace(/\/$/, ''),
  cvBackendUrl: (process.env.CV_BACKEND_URL || `http://127.0.0.1:${port}`).replace(/\/$/, ''),
  deviceTimeoutMs: 15000,
  // Admin login. Set ADMIN_AUTH=off only for local tests.
  adminAuth: String(process.env.ADMIN_AUTH || 'on').toLowerCase() !== 'off',
  launchCountdownMs: 5000
};
