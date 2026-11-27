// src/server/whatsappAutomation.js
// Motor Server-Side de Automação de WhatsApp do O CORTE.
// Responsável por:
//   1. Formatação no fuso de Brasília (America/Sao_Paulo) e interpolação de templates
//   2. Persistência resiliente e idempotente na tabela `whatsapp_messages` (status: sent | failed | simulated)
//   3. Disparo transacional não-bloqueante (confirmação ao agendar / pagar)
//   4. Worker / Cron de lembretes (24h, 2h e pós-atendimento) protegido por CRON_SECRET

import {
  getSupabaseAdmin,
  handleSendWhatsAppMessage,
  normalizeWhatsAppNumber,
} from './evolutionWhatsAppHandler.js';

const BRASILIA_TZ = 'America/Sao_Paulo';

export const DEFAULT_WHATSAPP_SETTINGS = {
  enabled: true,
  send_confirmation: true,
  send_reminder_24h: true,
  send_reminder_2h: true,
  send_post_appointment: true,
  send_reactivation: true,
  reactivation_days: 30,
  send_window_start: '09:00',
  send_window_end: '20:00',
  review_link: '',
  msg_confirmation:
    'Olá, {nome}! Seu horário na {barbearia} foi confirmado para {data} às {hora}. Te esperamos! 💈',
  msg_reminder_24h:
    'Fala, {nome}! Passando pra lembrar do seu horário amanhã às {hora} na {barbearia}. 💈',
  msg_reminder_2h:
    'Opa {nome}! Seu horário na {barbearia} é daqui 2h, às {hora}. Tô te esperando! 💈',
  msg_post_appointment:
    'Valeu por colar na {barbearia}, {nome}! 🔥 Se puder, deixa sua avaliação: {link_avaliacao}',
  msg_reactivation:
    'Fala, {nome}! Sumiu hein 👀 Já tá na hora de dar aquele trato![[ Tenho um horário {horario_sugerido}, encaixa pra você?]]',
};

const DELIVERED_STATUSES = new Set(['sent', 'simulated', 'enviado', 'simulado']);

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function resolvePublicOrigin() {
  const env = (typeof process !== 'undefined' && process.env) || {};
  const explicit = String(env.PUBLIC_APP_URL || env.VITE_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit;
  const vercelUrl = String(env.VERCEL_URL || '').trim().replace(/\/$/, '');
  if (vercelUrl) {
    return /^https?:\/\//i.test(vercelUrl) ? vercelUrl : `https://${vercelUrl}`;
  }
  return 'https://ocorte.app';
}

export function isValidWhatsAppPhone(raw) {
  const clean = normalizeWhatsAppNumber(raw);
  if (!clean || clean.length < 12 || clean.length > 15) return false;
  // Rejeita números com dígitos repetidos (ex: 5511999999999 ou 550000000000)
  const localPart = clean.slice(-8);
  if (/^(\d)\1+$/.test(localPart)) return false;
  return true;
}

export function extractFirstName(fullName) {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Cliente';
  const first = clean.split(' ')[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/**
 * Formata uma data/ISO estritamente no fuso horário de Brasília (America/Sao_Paulo).
 */
export function formatBrasiliaAppointmentDate(rawScheduledAt, fallbackDate = '', fallbackTime = '') {
  const dt = rawScheduledAt ? new Date(rawScheduledAt) : null;
  if (dt && !Number.isNaN(dt.getTime())) {
    const dateParts = new Intl.DateTimeFormat('pt-BR', {
      timeZone: BRASILIA_TZ,
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).formatToParts(dt);

    const day = dateParts.find((p) => p.type === 'day')?.value || '';
    const month = dateParts.find((p) => p.type === 'month')?.value || '';

    const timeParts = new Intl.DateTimeFormat('pt-BR', {
      timeZone: BRASILIA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);

    const hh = timeParts.find((p) => p.type === 'hour')?.value || '00';
    const mm = timeParts.find((p) => p.type === 'minute')?.value || '00';

    const isoDateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: BRASILIA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);

    return {
      dateLabel: day && month ? `${day} de ${month}` : isoDateParts,
      timeLabel: `${hh}:${mm}`,
      isoDate: isoDateParts,
    };
  }

  // Fallback se scheduled_at não veio ou é inválido
  const cleanDate = String(fallbackDate || '').slice(0, 10);
  const cleanTime = String(fallbackTime || '').slice(0, 5);
  return {
    dateLabel: cleanDate || 'em breve',
    timeLabel: cleanTime || '',
    isoDate: cleanDate || '',
  };
}

export function getBrasiliaNowHHMM(now = new Date()) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: BRASILIA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hh = parts.find((p) => p.type === 'hour')?.value || '12';
  const mm = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${hh}:${mm}`;
}

export function isWithinSendWindow(settings = {}, now = new Date()) {
  const start = String(settings?.send_window_start || DEFAULT_WHATSAPP_SETTINGS.send_window_start).slice(0, 5);
  const end = String(settings?.send_window_end || DEFAULT_WHATSAPP_SETTINGS.send_window_end).slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return true;
  const current = getBrasiliaNowHHMM(now);
  if (start <= end) {
    return current >= start && current <= end;
  }
  // Janela atravessando meia-noite
  return current >= start || current <= end;
}

/**
 * Interpola placeholders {chave} e {{chave}}, além de blocos opcionais [[ ... ]].
 */
export function renderWhatsAppTemplate(template, vars = {}) {
  let out = String(template || '');
  if (!out) return '';

  // Blocos opcionais [[ ... ]]: mantém conteúdo apenas se todos os placeholders dentro tiverem valor
  out = out.replace(/\[\[([\s\S]*?)\]\]/g, (_match, inner) => {
    const keys = [...inner.matchAll(/\{\{?(\w+)\}?\}/g)].map((m) => m[1]);
    if (keys.length === 0) return inner;
    const allPresent = keys.every((k) => Boolean(String(vars?.[k] ?? '').trim()));
    return allPresent ? inner : '';
  });

  for (const [key, value] of Object.entries(vars || {})) {
    const strVal = String(value ?? '');
    out = out.replaceAll(`{{${key}}}`, strVal).replaceAll(`{${key}}`, strVal);
  }

  return out.replace(/\s{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function buildAppointmentTemplateVars({ company, appointment, origin }) {
  const resolvedOrigin = origin || resolvePublicOrigin();
  const fullName = appointment?.customer_name || appointment?.client_name || 'Cliente';
  const firstName = extractFirstName(fullName);
  const { dateLabel, timeLabel } = formatBrasiliaAppointmentDate(
    appointment?.scheduled_at || appointment?.start_time,
    appointment?.date,
    appointment?.time
  );

  const slug = String(company?.slug || '').trim();
  const bookingLink = slug
    ? `${resolvedOrigin}/agendar/${slug}`
    : company?.id
      ? `${resolvedOrigin}/agendar/${company.id}`
      : resolvedOrigin;

  const explicitReview = String(company?.whatsapp_settings?.review_link || '').trim();
  const reviewToken = appointment?.review_token || appointment?.id || slug || '';
  const reviewLink = explicitReview || (reviewToken ? `${resolvedOrigin}/avaliar/${reviewToken}` : bookingLink);

  return {
    nome: firstName,
    nome_completo: fullName,
    barbearia: company?.name || 'Barbearia',
    servico: appointment?.service_name || 'Serviço',
    profissional: appointment?.professional_name || 'Profissional',
    data: dateLabel,
    hora: timeLabel,
    link_agendamento: bookingLink,
    link_avaliacao: reviewLink,
    first_name: firstName,
    company_name: company?.name || 'Barbearia',
    service_name: appointment?.service_name || 'Serviço',
    professional_name: appointment?.professional_name || 'Profissional',
    date: dateLabel,
    time: timeLabel,
    review_link: reviewLink,
  };
}

/**
 * Insere registro na tabela `whatsapp_messages` tolerando variações de schema.
 */
export async function persistWhatsAppMessage(sb, record) {
  if (!sb) return null;
  const nowIso = new Date().toISOString();
  const payload = {
    company_id: record.company_id || null,
    unit_id: record.unit_id || null,
    customer_id: record.customer_id || null,
    customer_name: record.customer_name || null,
    appointment_id: record.appointment_id || null,
    phone: record.phone || '',
    type: record.type || 'confirmacao',
    message_text: String(record.message_text || '').slice(0, 4000),
    status: record.status || 'failed',
    error_message: record.error_message ? String(record.error_message).slice(0, 500) : null,
    idempotency_key: record.idempotency_key || null,
    provider: record.provider || 'evolution',
    sent_at: record.sent_at || nowIso,
    created_at: nowIso,
  };

  // Remove chaves undefined/null desnecessárias apenas se coluna faltar
  const copy = { ...payload };
  for (let attempt = 0; attempt < 15; attempt++) {
    const { data, error } = await sb
      .from('whatsapp_messages')
      .insert([copy])
      .select()
      .maybeSingle();

    if (!error) return data || copy;

    const matchCol =
      error.message?.match(/Could not find the '([^']+)' column/i) ||
      error.message?.match(/column "([^"]+)" of relation/i);
    const missingCol = matchCol?.[1];
    if (missingCol && missingCol in copy) {
      delete copy[missingCol];
      continue;
    }

    // Violação de unicidade por idempotency_key -> já registrado
    if (/duplicate key|unique constraint/i.test(error.message || '')) {
      return { ...copy, duplicate: true };
    }

    console.warn('[WhatsApp Automation] Falha ao persistir whatsapp_messages:', error.message);
    return null;
  }
  return null;
}

/**
 * Checa se já existe envio bem-sucedido/simulado para a mesma chave de idempotência
 * (ou mesmo appointment_id + type como fallback).
 */
export async function hasDeliveredIdempotency(sb, { companyId, idempotencyKey, appointmentId, type }) {
  if (!sb) return false;

  if (idempotencyKey) {
    try {
      let q = sb
        .from('whatsapp_messages')
        .select('id, status')
        .eq('idempotency_key', idempotencyKey)
        .limit(5);
      if (companyId) q = q.eq('company_id', companyId);
      const { data, error } = await q;
      if (!error && Array.isArray(data) && data.some((r) => DELIVERED_STATUSES.has(String(r.status || '').toLowerCase()))) {
        return true;
      }
    } catch (_) {}
  }

  if (appointmentId && type) {
    try {
      let q = sb
        .from('whatsapp_messages')
        .select('id, status')
        .eq('appointment_id', appointmentId)
        .eq('type', type)
        .limit(5);
      if (companyId) q = q.eq('company_id', companyId);
      const { data, error } = await q;
      if (!error && Array.isArray(data) && data.some((r) => DELIVERED_STATUSES.has(String(r.status || '').toLowerCase()))) {
        return true;
      }
    } catch (_) {}
  }

  return false;
}

/**
 * Envia uma mensagem via Evolution API e registra o resultado em `whatsapp_messages`.
 * Nunca lança exceção: falhas de rede ou instância desconectada são registradas como 'failed'.
 */
export async function sendAndLogWhatsApp({
  sb: providedSb,
  company,
  companyId,
  phone,
  message,
  type,
  customerId = null,
  customerName = null,
  appointmentId = null,
  unitId = null,
  idempotencyKey = null,
  customInstance = null,
  dryRun = false,
}) {
  const sb = providedSb || getSupabaseAdmin();
  const resolvedCompanyId = company?.id || companyId || null;

  try {
    if (!isValidWhatsAppPhone(phone)) {
      return { ok: false, skipped: true, reason: 'INVALID_PHONE', status: 'skipped' };
    }

    const cleanPhone = normalizeWhatsAppNumber(phone);
    const trimmedMessage = String(message || '').trim();
    if (!trimmedMessage) {
      return { ok: false, skipped: true, reason: 'EMPTY_MESSAGE', status: 'skipped' };
    }

    const alreadyDelivered = await hasDeliveredIdempotency(sb, {
      companyId: resolvedCompanyId,
      idempotencyKey,
      appointmentId,
      type,
    });
    if (alreadyDelivered) {
      return { ok: true, skipped: true, reason: 'ALREADY_SENT', status: 'skipped' };
    }

    if (dryRun) {
      return {
        ok: true,
        dry_run: true,
        status: 'simulated',
        phone: cleanPhone,
        message: trimmedMessage,
      };
    }

    const sendRes = await handleSendWhatsAppMessage({
      phone: cleanPhone,
      message: trimmedMessage,
      customInstance,
      companyId: resolvedCompanyId,
    });

    const isSimulated = Boolean(sendRes?.body?.simulated);
    const isSuccess = Boolean(sendRes?.body?.success);
    const status = isSimulated ? 'simulated' : isSuccess ? 'sent' : 'failed';
    const errorMessage = !isSuccess && !isSimulated
      ? String(sendRes?.body?.error || 'Falha no envio via Evolution API')
      : null;

    const saved = await persistWhatsAppMessage(sb, {
      company_id: resolvedCompanyId,
      unit_id: unitId || null,
      customer_id: customerId || null,
      customer_name: customerName || null,
      appointment_id: appointmentId || null,
      phone: cleanPhone,
      type,
      message_text: trimmedMessage,
      status,
      error_message: errorMessage,
      idempotency_key: idempotencyKey,
      provider: isSimulated ? 'simulated' : 'evolution',
    });

    return {
      ok: status === 'sent' || status === 'simulated',
      status,
      simulated: isSimulated,
      error: errorMessage,
      record: saved,
    };
  } catch (err) {
    const errMsg = err?.message || 'Erro inesperado ao enviar WhatsApp';
    console.warn('[WhatsApp Automation] Erro não-bloqueante no disparo:', errMsg);
    try {
      await persistWhatsAppMessage(sb, {
        company_id: resolvedCompanyId,
        unit_id: unitId || null,
        customer_id: customerId || null,
        customer_name: customerName || null,
        appointment_id: appointmentId || null,
        phone: normalizeWhatsAppNumber(phone) || String(phone || ''),
        type,
        message_text: String(message || '').slice(0, 4000),
        status: 'failed',
        error_message: errMsg,
        idempotency_key: idempotencyKey,
        provider: 'evolution',
      });
    } catch (_) {}
    return { ok: false, status: 'failed', error: errMsg };
  }
}

/**
 * Disparo transacional de confirmação de agendamento (criação ou confirmação de pagamento).
 * Seguro e não-bloqueante: respeita Company.whatsapp_settings e evita duplicidade por appointment_id.
 */
export async function dispatchAppointmentConfirmationServer({
  appointment,
  company: providedCompany = null,
  companyId = null,
  origin = null,
}) {
  try {
    if (!appointment) return { ok: false, skipped: true, reason: 'NO_APPOINTMENT' };
    const statusLower = String(appointment.status || '').trim().toLowerCase();
    if (['cancelado', 'cancelled', 'faltou', 'pending_payment'].includes(statusLower)) {
      return { ok: false, skipped: true, reason: `STATUS_${statusLower.toUpperCase()}` };
    }

    const sb = getSupabaseAdmin();
    const resolvedCompanyId = providedCompany?.id || companyId || appointment.company_id;
    if (!resolvedCompanyId) {
      return { ok: false, skipped: true, reason: 'NO_COMPANY_ID' };
    }

    let company = providedCompany;
    if (!company || !company.whatsapp_settings || !company.slug) {
      const { data: compRow } = await sb
        .from('companies')
        .select('id, name, slug, status, whatsapp_settings')
        .eq('id', resolvedCompanyId)
        .maybeSingle();
      if (compRow) {
        company = { ...(company || {}), ...compRow };
      }
    }

    if (!company) {
      return { ok: false, skipped: true, reason: 'COMPANY_NOT_FOUND' };
    }

    const settings = { ...DEFAULT_WHATSAPP_SETTINGS, ...(company.whatsapp_settings || {}) };
    if (settings.enabled === false || settings.send_confirmation === false) {
      return { ok: false, skipped: true, reason: 'CONFIRMATION_DISABLED' };
    }

    let phone = appointment.customer_phone || appointment.client_phone || '';
    let customerName = appointment.customer_name || appointment.client_name || 'Cliente';

    // Se o agendamento não tiver telefone direto, tenta buscar na tabela customers
    if (!isValidWhatsAppPhone(phone) && appointment.customer_id) {
      try {
        const { data: custRow } = await sb
          .from('customers')
          .select('id, name, phone')
          .eq('id', appointment.customer_id)
          .maybeSingle();
        if (custRow?.phone) phone = custRow.phone;
        if (custRow?.name && (!customerName || customerName === 'Cliente')) {
          customerName = custRow.name;
        }
      } catch (_) {}
    }

    if (!isValidWhatsAppPhone(phone)) {
      return { ok: false, skipped: true, reason: 'NO_VALID_PHONE' };
    }

    const vars = buildAppointmentTemplateVars({
      company,
      appointment: { ...appointment, customer_name: customerName },
      origin,
    });
    const message = renderWhatsAppTemplate(settings.msg_confirmation || DEFAULT_WHATSAPP_SETTINGS.msg_confirmation, vars);

    const apptId = appointment.id || null;
    const idempotencyKey = apptId ? `confirm:${apptId}` : null;

    return await sendAndLogWhatsApp({
      sb,
      company,
      phone,
      message,
      type: 'confirmacao',
      customerId: appointment.customer_id || null,
      customerName,
      appointmentId: apptId,
      unitId: appointment.unit_id || null,
      idempotencyKey,
    });
  } catch (err) {
    console.warn('[WhatsApp Automation] Erro não-bloqueante em dispatchAppointmentConfirmationServer:', err?.message);
    return { ok: false, status: 'failed', error: err?.message || 'Erro interno' };
  }
}

/**
 * Worker / Cron de Lembretes Programados:
 *  - send_reminder_24h (janela 22h–26h antes do atendimento)
 *  - send_reminder_2h  (janela 1h–2h30m antes do atendimento)
 *  - send_post_appointment (2h–24h após atendimento concluído)
 * Protegido estritamente por CRON_SECRET.
 */
export async function handleWhatsAppRemindersCron(req = {}) {
  const startedAt = Date.now();
  const env = (typeof process !== 'undefined' && process.env) || {};
  const expectedSecret = String(env.CRON_SECRET || '').trim();

  if (!expectedSecret) {
    return {
      status: 503,
      body: {
        success: false,
        error: 'CRON_SECRET_NOT_CONFIGURED',
        message: 'Variável CRON_SECRET não configurada no servidor.',
      },
    };
  }

  const headers = req.headers || {};
  const authHeader = String(headers.authorization || headers.Authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = String(headers['x-cron-secret'] || headers['X-Cron-Secret'] || '').trim();
  const providedSecret = bearerToken || headerSecret;

  if (!providedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Credencial de cron inválida ou ausente.',
      },
    };
  }

  const query = req.query || {};
  const body = req.body || {};
  const dryRun = String(query.dry_run || body.dry_run || '').toLowerCase() === 'true' || query.dry_run === '1';
  const ignoreWindow =
    String(query.ignore_window || body.ignore_window || '').toLowerCase() === 'true' || query.ignore_window === '1';
  const filterCompanyId = query.company_id || body.company_id || null;

  const sb = getSupabaseAdmin();
  const now = new Date();
  const nowMs = now.getTime();

  // Janelas temporais em UTC (comparadas com scheduled_at / completed_at em timestamp real)
  const win24Start = new Date(nowMs + 22 * 60 * 60 * 1000).toISOString();
  const win24End = new Date(nowMs + 26 * 60 * 60 * 1000).toISOString();
  const win2Start = new Date(nowMs + 60 * 60 * 1000).toISOString();
  const win2End = new Date(nowMs + 150 * 60 * 1000).toISOString();
  const postStart = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const postEnd = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();

  const summary = {
    success: true,
    dry_run: dryRun,
    executed_at: now.toISOString(),
    brasilia_time: getBrasiliaNowHHMM(now),
    companies_checked: 0,
    companies_skipped_window: 0,
    totals: {
      reminder_24h: { sent: 0, simulated: 0, failed: 0, skipped: 0 },
      reminder_2h: { sent: 0, simulated: 0, failed: 0, skipped: 0 },
      post_appointment: { sent: 0, simulated: 0, failed: 0, skipped: 0 },
    },
  };

  try {
    let compQuery = sb
      .from('companies')
      .select('id, name, slug, status, whatsapp_settings')
      .limit(500);
    if (filterCompanyId) {
      compQuery = compQuery.eq('id', filterCompanyId);
    }

    const { data: companies, error: compErr } = await compQuery;
    if (compErr) {
      return {
        status: 500,
        body: { success: false, error: 'DB_ERROR', message: compErr.message },
      };
    }

    const activeCompanies = (companies || []).filter((c) => {
      const st = String(c.status || 'active').toLowerCase();
      return !['blocked', 'canceled', 'cancelled', 'inactive'].includes(st);
    });

    for (const company of activeCompanies) {
      const settings = { ...DEFAULT_WHATSAPP_SETTINGS, ...(company.whatsapp_settings || {}) };
      if (settings.enabled === false) continue;

      summary.companies_checked += 1;

      if (!ignoreWindow && !isWithinSendWindow(settings, now)) {
        summary.companies_skipped_window += 1;
        continue;
      }

      // Busca agendamentos relevantes da empresa (futuros até 26h + concluídos nas últimas 24h)
      const { data: appts, error: apptErr } = await sb
        .from('appointments')
        .select(
          'id, company_id, unit_id, customer_id, customer_name, customer_phone, service_name, professional_name, scheduled_at, completed_at, date, time, status, review_token'
        )
        .eq('company_id', company.id)
        .gte('scheduled_at', postStart)
        .lte('scheduled_at', win24End)
        .limit(1000);

      if (apptErr || !Array.isArray(appts) || appts.length === 0) continue;

      // Resolve telefones faltantes a partir de customers em lote
      const missingPhoneCustIds = [
        ...new Set(
          appts
            .filter((a) => !isValidWhatsAppPhone(a.customer_phone) && a.customer_id)
            .map((a) => a.customer_id)
        ),
      ];
      const custPhoneMap = new Map();
      if (missingPhoneCustIds.length > 0) {
        try {
          const { data: custRows } = await sb
            .from('customers')
            .select('id, name, phone')
            .in('id', missingPhoneCustIds.slice(0, 200));
          for (const c of custRows || []) {
            custPhoneMap.set(String(c.id), c);
          }
        } catch (_) {}
      }

      const recordMetric = (bucket, res) => {
        if (res?.skipped) bucket.skipped += 1;
        else if (res?.status === 'sent') bucket.sent += 1;
        else if (res?.status === 'simulated') bucket.simulated += 1;
        else bucket.failed += 1;
      };

      for (const appt of appts) {
        const st = String(appt.status || '').toLowerCase();
        const custFallback = appt.customer_id ? custPhoneMap.get(String(appt.customer_id)) : null;
        const phone = isValidWhatsAppPhone(appt.customer_phone)
          ? appt.customer_phone
          : custFallback?.phone || '';
        const customerName = appt.customer_name || custFallback?.name || 'Cliente';

        if (!isValidWhatsAppPhone(phone)) continue;

        const schedIso = appt.scheduled_at ? new Date(appt.scheduled_at).toISOString() : null;

        // 1) Lembrete 24h antes
        if (
          settings.send_reminder_24h !== false &&
          ['agendado', 'confirmado'].includes(st) &&
          schedIso &&
          schedIso >= win24Start &&
          schedIso <= win24End
        ) {
          const vars = buildAppointmentTemplateVars({
            company,
            appointment: { ...appt, customer_name: customerName },
          });
          const msg = renderWhatsAppTemplate(
            settings.msg_reminder_24h || DEFAULT_WHATSAPP_SETTINGS.msg_reminder_24h,
            vars
          );
          const res = await sendAndLogWhatsApp({
            sb,
            company,
            phone,
            message: msg,
            type: 'lembrete_24h',
            customerId: appt.customer_id || null,
            customerName,
            appointmentId: appt.id,
            unitId: appt.unit_id || null,
            idempotencyKey: `reminder_24h:${appt.id}`,
            dryRun,
          });
          recordMetric(summary.totals.reminder_24h, res);
        }

        // 2) Lembrete 2h antes
        if (
          settings.send_reminder_2h !== false &&
          ['agendado', 'confirmado'].includes(st) &&
          schedIso &&
          schedIso >= win2Start &&
          schedIso <= win2End
        ) {
          const vars = buildAppointmentTemplateVars({
            company,
            appointment: { ...appt, customer_name: customerName },
          });
          const msg = renderWhatsAppTemplate(
            settings.msg_reminder_2h || DEFAULT_WHATSAPP_SETTINGS.msg_reminder_2h,
            vars
          );
          const res = await sendAndLogWhatsApp({
            sb,
            company,
            phone,
            message: msg,
            type: 'lembrete_2h',
            customerId: appt.customer_id || null,
            customerName,
            appointmentId: appt.id,
            unitId: appt.unit_id || null,
            idempotencyKey: `reminder_2h:${appt.id}`,
            dryRun,
          });
          recordMetric(summary.totals.reminder_2h, res);
        }

        // 3) Pós-atendimento (2h a 24h após conclusão)
        const completedRef = appt.completed_at || appt.scheduled_at;
        const completedIso = completedRef ? new Date(completedRef).toISOString() : null;
        if (
          settings.send_post_appointment !== false &&
          st === 'concluido' &&
          completedIso &&
          completedIso >= postStart &&
          completedIso <= postEnd
        ) {
          const vars = buildAppointmentTemplateVars({
            company,
            appointment: { ...appt, customer_name: customerName },
          });
          let msg = renderWhatsAppTemplate(
            settings.msg_post_appointment || DEFAULT_WHATSAPP_SETTINGS.msg_post_appointment,
            vars
          );
          if (vars.link_avaliacao && !msg.includes(vars.link_avaliacao)) {
            msg = `${msg}\n\nAvaliar atendimento: ${vars.link_avaliacao}`;
          }
          const res = await sendAndLogWhatsApp({
            sb,
            company,
            phone,
            message: msg,
            type: 'pos_atendimento',
            customerId: appt.customer_id || null,
            customerName,
            appointmentId: appt.id,
            unitId: appt.unit_id || null,
            idempotencyKey: `post_appointment:${appt.id}`,
            dryRun,
          });
          recordMetric(summary.totals.post_appointment, res);
        }
      }
    }

    summary.duration_ms = Date.now() - startedAt;
    return { status: 200, body: summary };
  } catch (err) {
    console.error('[WhatsApp Reminders Cron] Erro fatal:', err);
    return {
      status: 500,
      body: {
        success: false,
        error: 'CRON_EXECUTION_FAILED',
        message: err?.message || 'Erro interno no cron de lembretes.',
      },
    };
  }
}
