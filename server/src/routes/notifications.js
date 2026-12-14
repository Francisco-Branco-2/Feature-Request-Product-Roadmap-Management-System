import { execute, query } from '../db.js';
import { requireAuth } from '../auth.js';
import { relativeTime } from '../helpers.js';
import { mapNotification } from '../mappers.js';
import { asyncHandler } from './http.js';

export function registerNotificationsRoutes(router) {
  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const rows = await query(
        `SELECT * FROM notificacoes WHERE destinatario_id = ? ORDER BY data_hora DESC LIMIT 50`,
        [req.user.id],
      );
      res.json(
        rows.map((n) => {
          const mapped = mapNotification(n);
          return { ...mapped, relative: relativeTime(mapped.created_at) };
        }),
      );
    }),
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      await execute(
        `UPDATE notificacoes SET lida_em = UTC_TIMESTAMP(6)
       WHERE destinatario_id = ? AND lida_em IS NULL`,
        [req.user.id],
      );
      res.json({ ok: true });
    }),
  );
}
