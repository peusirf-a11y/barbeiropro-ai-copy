// /api/cron/index.js — Endpoint Cron unificado (WhatsApp Reminders & Promo Raise) protegido por CRON_SECRET
// Reduz o número total de Serverless Functions para ficar dentro do limite do plano Hobby da Vercel (máx 12).

import { handleWhatsAppRemindersCron } from '../../src/server/whatsappAutomation.js';
import { getSupabaseAdmin } from '../../src/server/evolutionWhatsAppHandler.js';
import { handleSyncAsaasSubscription } from '../../src/server/subscribeHandler.js';

const MASTER_LAUNCH_PROMO_CODE = 'lancamento';
const MASTER_LAUNCH_PROMO_PRICE = 79.90;
const MASTER_LAUNCH_PROMO_MONTHS = 3;

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isMasterPlanIdentifier(value = '') {
  const norm = String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return norm === 'master' || norm === 'pro' || norm.includes('master');
}

function addMonthsIso(baseDate, months = MASTER_LAUNCH_PROMO_MONTHS) {
  if (!baseDate) return null;
  const d = new Date(baseDate);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

function hasValidGlobalAsaasKey(env) {
  const rawEnvKey = String(env.ASAAS_API_KEY || '').trim();
  return Boolean(
    rawEnvKey &&
      rawEnvKey.length > 40 &&
      !rawEnvKey.toLowerCase().includes('fake') &&
      !rawEnvKey.toLowerCase().includes('sua_chave') &&
      !rawEnvKey.toLowerCase().includes('your_key') &&
      !rawEnvKey.toLowerCase().includes('placeholder')
  );
}

function getBillingMeta(comp) {
  return comp?.business_hours?._billing || comp?.opening_hours?._billing || {};
}

function isEligiblePromoCandidate(comp, nowMs) {
  if (!comp || !comp.id) return false;

  const billingMeta = getBillingMeta(comp);

  const isCanceled =
    String(comp.subscription_status || '').toLowerCase() === 'canceled' ||
    String(comp.billing_status || '').toUpperCase() === 'CANCELED' ||
    String(billingMeta.subscription_status || '').toLowerCase() === 'canceled' ||
    String(billingMeta.billing_status || '').toUpperCase() === 'CANCELED';
  if (isCanceled) return false;

  const isMaster =
    isMasterPlanIdentifier(comp.plan_name || '') ||
    isMasterPlanIdentifier(comp.plan_id || '') ||
    isMasterPlanIdentifier(billingMeta.plan_name || '');
  if (!isMaster) return false;

  const promoCode = String(comp.promo_code || billingMeta.promo_code || '')
    .trim()
    .toLowerCase();
  if (promoCode !== MASTER_LAUNCH_PROMO_CODE) return false;

  const subscriptionId = comp.asaas_subscription_id || billingMeta.asaas_subscription_id || null;
  if (!subscriptionId) return false;

  const promoUpgradedAt = comp.promo_upgraded_at || billingMeta.promo_upgraded_at || null;
  if (promoUpgradedAt) return false;

  const rawCurrentValue =
    billingMeta.current_subscription_value ?? comp.plan_price ?? billingMeta.promo_price;
  if (rawCurrentValue === undefined || rawCurrentValue === null) return false;
  const currentValue = Number(rawCurrentValue);
  if (!Number.isFinite(currentValue) || Math.abs(currentValue - MASTER_LAUNCH_PROMO_PRICE) >= 0.01) {
    return false;
  }

  const promoMonths =
    Number(billingMeta.promo_months) > 0
      ? Math.round(Number(billingMeta.promo_months))
      : MASTER_LAUNCH_PROMO_MONTHS;

  const promoEndsAt =
    comp.promo_ends_at ||
    billingMeta.promo_ends_at ||
    addMonthsIso(billingMeta.subscription_created_at || comp.created_at, promoMonths);

  if (!promoEndsAt) return false;
  const promoEndsMs = new Date(promoEndsAt).getTime();
  if (Number.isNaN(promoEndsMs) || nowMs < promoEndsMs) return false;

  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'METHOD_NOT_ALLOWED',
      message: 'Utilize GET ou POST para executar os crons.',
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

  const env = (typeof process !== 'undefined' && process.env) || {};
  const expectedSecret = String(env.CRON_SECRET || '').trim();

  if (!expectedSecret) {
    return res.status(503).json({
      success: false,
      error: 'CRON_SECRET_NOT_CONFIGURED',
      message: 'Variável CRON_SECRET não configurada no servidor.',
    });
  }

  const headers = req.headers || {};
  const authHeader = String(headers.authorization || headers.Authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const headerSecret = String(headers['x-cron-secret'] || headers['X-Cron-Secret'] || '').trim();
  const providedSecret = bearerToken || headerSecret;

  if (!providedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Credencial de cron inválida ou ausente.',
    });
  }

  // Determina qual cron executar com base no path ou query `action`
  const urlPath = String(req.url || '').split('?')[0];
  const queryAction = String(req.query?.action || body?.action || '').toLowerCase();
  const isPromoRaise = urlPath.includes('promo-raise') || queryAction === 'promo-raise';

  res.setHeader('Cache-Control', 'no-store');

  if (isPromoRaise) {
    try {
      const sb = getSupabaseAdmin();
      const now = new Date();
      const nowMs = now.getTime();
      const globalAsaasKeyValid = hasValidGlobalAsaasKey(env);

      const filterCompanyId = req.query?.company_id || body?.company_id || null;
      let query = sb.from('companies').select('*').limit(1000);
      if (filterCompanyId) {
        query = query.eq('id', filterCompanyId);
      }

      const { data: companies, error: dbErr } = await query;
      if (dbErr) {
        return res.status(500).json({
          success: false,
          error: 'DB_ERROR',
          message: dbErr.message,
        });
      }

      const candidates = (companies || []).filter((comp) => isEligiblePromoCandidate(comp, nowMs));
      const upgraded = [];
      const skipped = [];
      const errors = [];

      for (const comp of candidates) {
        const billingMeta = getBillingMeta(comp);
        const subId = comp.asaas_subscription_id || billingMeta.asaas_subscription_id || null;
        const ownAsaasKey = String(comp.asaas_api_key || '').trim();

        if (!ownAsaasKey && !globalAsaasKeyValid) {
          skipped.push({
            company_id: comp.id,
            company_name: comp.name || null,
            asaas_subscription_id: subId,
            reason: 'MISSING_OWN_OR_GLOBAL_ASAAS_KEY',
          });
          continue;
        }

        try {
          const syncRes = await handleSyncAsaasSubscription({ company_id: comp.id });
          const syncBody = syncRes?.body || {};

          if ((syncRes?.status && syncRes.status >= 400) || syncBody.success === false) {
            errors.push({
              company_id: comp.id,
              company_name: comp.name || null,
              asaas_subscription_id: subId,
              error: syncBody.error || syncBody.message || 'SYNC_FAILED',
            });
            continue;
          }

          if (syncBody.promo_upgraded === true) {
            upgraded.push({
              company_id: comp.id,
              company_name: comp.name || null,
              asaas_subscription_id: subId,
              previous_value: MASTER_LAUNCH_PROMO_PRICE,
              new_value: syncBody.subscription_value ?? 119,
            });
          } else {
            skipped.push({
              company_id: comp.id,
              company_name: comp.name || null,
              asaas_subscription_id: subId,
              synced: Boolean(syncBody.synced),
              subscription_value: syncBody.subscription_value ?? null,
              reason: syncBody.synced ? 'NOT_UPGRADED_OR_ALREADY_REGULAR' : 'SYNC_NOT_EXECUTED',
            });
          }
        } catch (err) {
          errors.push({
            company_id: comp.id,
            company_name: comp.name || null,
            asaas_subscription_id: subId,
            error: err?.message || 'UNEXPECTED_SYNC_ERROR',
          });
        }
      }

      return res.status(200).json({
        success: true,
        executed_at: now.toISOString(),
        total: candidates.length,
        upgraded,
        skipped,
        errors,
      });
    } catch (err) {
      console.error('[Cron /api/cron/promo-raise] Erro inesperado:', err);
      return res.status(500).json({
        success: false,
        error: 'CRON_INTERNAL_ERROR',
        message: err?.message || 'Erro interno ao processar atualização promocional.',
      });
    }
  }

  // Padrão: whatsapp-reminders
  try {
    const result = await handleWhatsAppRemindersCron({
      method: req.method,
      headers: req.headers || {},
      query: req.query || {},
      body,
    });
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
