import { config } from './config.js';
import { startServer } from './server.js';
import { adminLoginFile } from './services/adminService.js';

function fail(error) {
  if (error?.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} sudah dipakai program lain.`);
    console.error('Tutup program itu, atau jalankan dengan port lain, contoh:');
    console.error('  PowerShell:  $env:PORT=3001; npm start');
    console.error('  CMD:         set PORT=3001 && npm start');
  } else {
    console.error('LUMORA gagal dijalankan:', error?.message || error);
  }
  process.exit(1);
}

let started;
try {
  started = await startServer();
} catch (error) {
  fail(error);
}

const { port, admin } = started;

const local = `http://localhost:${port}`;
const lan = config.baseUrl;

console.log('');
console.log('  LUMORA siap dipakai');
console.log(`  Dashboard : ${local}/dashboard/`);
console.log(`  Tamu      : ${local}/audience/`);
console.log(`  QR (LAN)  : ${lan}/audience/`);
console.log(`  Kamera CV : ${config.cvStreamUrl} (opsional)`);
if (admin) {
  console.log('');
  console.log('  Akun admin dibuat:');
  console.log(`    username: ${admin.username}`);
  console.log(`    password: ${admin.password}`);
  console.log(`  Password ini juga tersimpan di ${adminLoginFile}`);
} else {
  console.log('');
  console.log(`  Login admin: lihat ${adminLoginFile}`);
}
console.log('');
console.log('  Tekan Ctrl+C untuk berhenti.');
console.log('');
