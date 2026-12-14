import nodemailer from 'nodemailer';
import { withTransaction, execute } from './db.js';

const smtp = nodemailer.createTransport({
  host: process.env.SMTP_HOST || '127.0.0.1',
  port: Number(process.env.SMTP_PORT || 1026),
  secure: process.env.SMTP_SECURE === 'true',
  ...(process.env.SMTP_USER
    ? {
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD || '',
        },
      }
    : {}),
});

export async function createNotification({ recipientId, requestId = null, commentId = null, title, body, link }) {
  return withTransaction(async (tx) => {
    const result = await tx.execute(
      `INSERT INTO notificacoes (destinatario_id, pedido_id, comentario_id, tipo, texto)
       VALUES (?, ?, ?, ?, ?)`,
      [
        recipientId,
        requestId,
        commentId,
        title,
        JSON.stringify({ title, body, link }),
      ],
    );
    await tx.execute(
      'INSERT INTO envios_email (notificacao_id) VALUES (?)',
      [result.insertId],
    );
    return result.insertId;
  });
}

export async function deliverPendingEmails() {
  const pending = await withTransaction(async (tx) => {
    const rows = await tx.query(
      `SELECT e.id AS email_id, e.tentativas, n.texto, n.tipo,
         u.email, u.nome
       FROM envios_email e
       JOIN notificacoes n ON n.id = e.notificacao_id
       JOIN utilizadores u ON u.id = n.destinatario_id
       WHERE e.estado = 'PENDENTE'
         AND e.proxima_tentativa_em <= UTC_TIMESTAMP(6)
       ORDER BY e.id
       LIMIT 20
       FOR UPDATE SKIP LOCKED`,
    );
    for (const row of rows) {
      const delayMinutes = Math.min(60, 2 ** Number(row.tentativas));
      await tx.execute(
        `UPDATE envios_email
         SET tentativas = tentativas + 1,
             proxima_tentativa_em = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ? MINUTE)
         WHERE id = ?`,
        [delayMinutes, row.email_id],
      );
    }
    return rows;
  });

  for (const row of pending) {
    let message;
    try {
      message = JSON.parse(row.texto);
    } catch (error) {
      await execute(
        `UPDATE envios_email SET ultimo_erro = ? WHERE id = ?`,
        [`Invalid notification payload: ${error.message}`, row.email_id],
      );
      continue;
    }
    try {
      const url = new URL(message.link || '/', process.env.APP_URL || 'http://localhost:5173').toString();
      await smtp.sendMail({
        from: process.env.MAIL_FROM || 'Nimbo Software <notificacoes@nimbo.local>',
        to: row.email,
        subject: message.title || row.tipo,
        text: `${message.body || ''}\n\nAbrir na Nimbo Software: ${url}`,
        html: `<p>${escapeHtml(message.body || '')}</p><p><a href="${escapeHtml(url)}">Abrir na Nimbo Software</a></p>`,
      });
      await execute(
        `UPDATE envios_email
         SET estado = 'ENVIADO', enviado_em = UTC_TIMESTAMP(6), ultimo_erro = NULL
         WHERE id = ?`,
        [row.email_id],
      );
    } catch (error) {
      console.error(`Email ${row.email_id} to ${row.email} failed:`, error.message || error);
      await execute(
        `UPDATE envios_email SET ultimo_erro = ? WHERE id = ?`,
        [String(error.message || error).slice(0, 4000), row.email_id],
      );
    }
  }
}

export function startEmailWorker() {
  let running = false;
  const poll = async () => {
    if (running) return;
    running = true;
    try {
      await deliverPendingEmails();
    } catch (error) {
      console.error('Email outbox processing failed:', error.message || error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(poll, 10_000);
  timer.unref();
  void poll();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
