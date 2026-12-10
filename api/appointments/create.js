// /api/appointments/create.js — Serverless endpoint unificado para Vercel / Node
// Atende /api/appointments/create, /api/appointments/create-card e /api/appointments/create-pix (via rewrites)
import {
  handleCreateAppointment,
  handleCreateCardPayment,
  handleCreatePix,
} from '../../src/server/appointmentsPixHandler.js';

function resolveAppointmentRouteAction(req) {
  const queryAction = String(req?.query?.action || '').trim().toLowerCase();
  if (queryAction === 'create-card' || queryAction === 'create-pix' || queryAction === 'create') {
    return queryAction;
  }

  const rawCandidates = [
    req?.url,
    req?.headers?.['x-vercel-original-url'],
    req?.headers?.['x-forwarded-uri'],
    req?.headers?.['x-matched-path'],
  ].filter(Boolean);

  for (const candidate of rawCandidates) {
    const raw = String(candidate);
    try {
      const parsed = new URL(raw, 'http://localhost');
      const actionParam = String(parsed.searchParams.get('action') || '').trim().toLowerCase();
      if (actionParam === 'create-card' || actionParam === 'create-pix' || actionParam === 'create') {
        return actionParam;
      }
      if (parsed.pathname.endsWith('/create-card')) return 'create-card';
      if (parsed.pathname.endsWith('/create-pix')) return 'create-pix';
    } catch (_) {
      if (raw.includes('create-card')) return 'create-card';
      if (raw.includes('create-pix')) return 'create-pix';
    }
  }

  return 'create';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Método não permitido. Utilize POST.' });
  }

  let body = req.body;
  if (!body && typeof req.on === 'function') {
    try {
      let bodyStr = '';
      for await (const chunk of req) {
        bodyStr += chunk;
      }
      if (bodyStr) {
        body = JSON.parse(bodyStr);
      }
    } catch (_) {}
  } else if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      body = {};
    }
  }

  const action = resolveAppointmentRouteAction(req);
  const result =
    action === 'create-card'
      ? await handleCreateCardPayment(body || {})
      : action === 'create-pix'
      ? await handleCreatePix(body || {})
      : await handleCreateAppointment(body || {});

  return res.status(result.status).json(result.body);
}
