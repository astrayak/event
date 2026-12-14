import { config } from './config.js';
import { startServer } from './server.js';

const { port, admin } = await startServer();

const local = `http://localhost:${port}`;
const lan = config.baseUrl;

console.log('INTERA server is running');
console.log(`  Dashboard : ${local}/dashboard/`);
console.log(`  Audience  : ${local}/audience/`);
console.log(`  LAN (QR)  : ${lan}/audience/`);
console.log(`  Camera    : ${config.cvStreamUrl} (Python CV module, optional)`);
if (admin) {
  console.log('');
  console.log('  Admin account created:');
  console.log(`    username: ${admin.username}`);
  console.log(`    password: ${admin.password}`);
  console.log('  This password is also saved in database/admin-login.txt');
} else {
  console.log('  Admin login: see database/admin-login.txt');
}
