import { queryOne } from '../db.js';
import { login, logout, userFromRequest } from '../auth.js';
import { asyncHandler } from './http.js';

export function registerSessionRoutes(router) {
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      await queryOne('SELECT 1 AS ok');
      res.json({ ok: true, service: 'erprms-api', db: 'mysql' });
    }),
  );

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password } = req.body || {};
      const result = await login(String(email || '').trim().toLowerCase(), String(password || ''));
      if (!result) return res.status(401).json({ error: 'Invalid credentials' });
      res.json(result);
    }),
  );

  router.post('/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const t = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (t) logout(t);
    res.json({ ok: true });
  });

  router.get(
    '/auth/me',
    asyncHandler(async (req, res) => {
      const user = await userFromRequest(req);
      if (!user) return res.status(401).json({ error: 'Unauthorized' });
      res.json({ user });
    }),
  );
}
