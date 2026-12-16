import express from 'express';
import {
  ensureDefaultAdmin,
  verifyAdmin,
  createAdmin,
  listAdmins,
  randomPassword
} from '../services/adminService.js';
import {
  adminFromRequest,
  clearAdminCookie,
  requireAdmin,
  setAdminCookie
} from '../services/authService.js';

export function authRouter() {
  const router = express.Router();

  router.post('/login', (req, res) => {
    const username = String(req.body?.username || '');
    const password = String(req.body?.password || '');
    if (!username || !password) return res.status(400).json({ error: 'Isi username dan password dulu.' });
    if (!verifyAdmin(username, password)) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }
    setAdminCookie(res, username.toLowerCase());
    res.json({ ok: true, username: username.toLowerCase() });
  });

  router.post('/logout', (req, res) => {
    clearAdminCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    const admin = adminFromRequest(req);
    res.json({ loggedIn: Boolean(admin), username: admin?.username || null });
  });

  // First run: create the default admin and return the password once.
  router.post('/setup', (req, res) => {
    const created = ensureDefaultAdmin();
    if (!created) return res.status(409).json({ error: 'Akun admin sudah ada.' });
    res.json(created);
  });

  router.get('/admins', requireAdmin, (req, res) => {
    res.json({ admins: listAdmins() });
  });

  router.post('/admins', requireAdmin, (req, res) => {
    const password = req.body?.password || randomPassword();
    const result = createAdmin(req.body?.username, password);
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.status(201).json({ ok: true, username: result.username, password });
  });

  return router;
}
