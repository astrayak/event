import 'dotenv/config';
import os from 'node:os';

const VIRTUAL_ADAPTER = /(vethernet|virtual|vmware|vbox|virtualbox|hyper-v|docker|wsl|loopback|tunnel|tailscale|zerotier|vpn)/i;

/**
 * Best LAN IPv4 address of this machine. Home Wi-Fi ranges are preferred so a
 * VPN or a virtual machine adapter does not end up in the QR code.
 */
function lanAddress() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, addresses] of Object.entries(nets)) {
    for (const net of addresses || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const [a, b] = net.address.split('.').map(Number);
      let score = 1;
      if (a === 192 && b === 168) score = 5;
      else if (a === 10) score = 4;
      else if (a === 172 && b >= 16 && b <= 31) score = 4;
      else if (a === 169 && b === 254) score = 0;
      if (VIRTUAL_ADAPTER.test(name)) score -= 3;
      candidates.push({ address: net.address, score });
    }
  }
  candidates.sort((left, right) => right.score - left.score);
  return candidates[0]?.address || '127.0.0.1';
}

const envPort = Number(process.env.PORT);
// Ignore missing, 0 or out-of-range values (some shells export PORT=0).
const port = Number.isInteger(envPort) && envPort > 0 && envPort < 65536 ? envPort : 3000;

function baseUrl() {
  const raw = String(process.env.PUBLIC_BASE_URL || '').trim();
  if (!raw) return `http://${lanAddress()}:${port}`;
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  return withProtocol.replace(/\/+$/, '');
}

export const config = {
  port,
  baseUrl: baseUrl(),
  cvStreamUrl: (process.env.CV_STREAM_URL || 'http://127.0.0.1:8001').replace(/\/$/, ''),
  cvBackendUrl: (process.env.CV_BACKEND_URL || `http://127.0.0.1:${port}`).replace(/\/$/, ''),
  deviceTimeoutMs: 15000,
  // Admin login. Set ADMIN_AUTH=off only for local tests.
  adminAuth: String(process.env.ADMIN_AUTH || 'on').toLowerCase() !== 'off',
  launchCountdownMs: 5000
};
