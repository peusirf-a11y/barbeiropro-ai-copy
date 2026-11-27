// /api/cron/whatsapp-reminders.js — Endpoint Cron protegido por CRON_SECRET
// Processa lembretes programados (24h, 2h e pós-atendimento) no fuso America/Sao_Paulo
// com idempotência estrita por appointment_id + tipo de lembrete.

import { handleWhatsAppRemindersCron } from '../../src/server/whatsappAutomation.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'METHOD_NOT_ALLOWED',
      message: 'Utilize GET ou POST para executar o cron de lembretes.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      body = {};
    }
  } else if (!body || typeof body !== 'object') {
    body = {};
  }

  try {
    const result = await handleWhatsAppRemindersCron({
      method: req.method,
      headers: req.headers || {},
      query: req.query || {},
      body,
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(result.status || 200).json(result.body || result);
  } catch (err) {
    console.error('[Cron /api/cron/whatsapp-reminders] Erro inesperado:', err);
    return res.status(500).json({
      success: false,
      error: 'CRON_INTERNAL_ERROR',
      message: err?.message || 'Erro interno ao processar lembretes.',
    });
  }
}
