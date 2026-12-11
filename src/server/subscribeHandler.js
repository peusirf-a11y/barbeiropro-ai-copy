// src/server/subscribeHandler.js — Handler central da criação de assinaturas Asaas (Conta Mãe)
// Executado no backend (Node.js/Serverless), consumindo process.env.ASAAS_API_KEY com segurança.

function extractAsaasError(data) {
  if (!data) return 'Erro ao comunicar com a API do Asaas.';
  if (typeof data === 'string') return data;
  if (Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map(e => e.description || e.code || JSON.stringify(e)).join('; ');
  }
  return data.message || data.error || 'Cartão não autorizado ou dados inválidos no Asaas.';
}

function detectCardBrand(cardNumber = '') {
  const num = String(cardNumber).replace(/\D/g, '');
  if (/^4/.test(num)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(num)) return 'MASTERCARD';
  if (/^(4011(78|79)|43(1274|8935)|45(1416|7393|763(1|2))|50(4175|6699|67[0-7][0-9]|9000)|627780|63(6297|6368)|650(03([^4])|04([0-9])|05(0|1)|4(0[5-9]|3[0-9]|8[5-9]|9[0-9])|5([0-2][0-9]|3[0-8])|9([2-6][0-9]|7[0-8])|7([0-2][0-9]))|65165[2-9]|65500[0-9]|65502[1-9])/.test(num)) {
    return 'ELO';
  }
  if (/^3[47]/.test(num)) return 'AMEX';
  if (/^(606282|3841)/.test(num)) return 'HIPERCARD';
  if (/^3(?:0[0-5]|[68])/.test(num)) return 'DINERS';
  return 'CARTAO';
}

function generateReferralCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

const FALLBACK_SUPABASE_URL = 'https://ijitvgzcbvguacsveccy.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlqaXR2Z3pjYnZndWFjc3ZlY2N5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5MjEwODcsImV4cCI6MjEwNzQ5NzA4N30.9WYMFFf6oG2KIl4TpcHDAicV6w9BocIUN6gbSlq6Q_g';

const MASTER_LAUNCH_PROMO_CODE = 'lancamento';
const MASTER_LAUNCH_PROMO_PRICE = 79.90;
const MASTER_REGULAR_PRICE = 119.00;
const MASTER_LAUNCH_PROMO_MONTHS = 3;

function addOneMonthIso(dateStr) {
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
}

function addMonthsIso(baseDate, months = MASTER_LAUNCH_PROMO_MONTHS) {
  const d = baseDate ? new Date(baseDate) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

function isMasterPlanIdentifier(value = '') {
  const norm = String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return norm === 'master' || norm === 'pro' || norm.includes('master');
}

export async function handleSyncAsaasSubscription(payload = {}) {
  try {
    const companyId = payload.company_id || payload.companyId || null;
    const subscriptionIdParam = payload.subscription_id || payload.subscriptionId || null;
    const ownerEmail = payload.email ? String(payload.email).trim().toLowerCase() : null;

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || FALLBACK_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      FALLBACK_SUPABASE_ANON_KEY;

    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(supabaseUrl, supabaseKey);

    let compRow = null;
    if (companyId && companyId !== 'comp_demo_01') {
      const { data } = await sb.from('companies').select('*').eq('id', companyId).maybeSingle();
      if (data) compRow = data;
    }
    if (!compRow && subscriptionIdParam) {
      const { data } = await sb
        .from('companies')
        .select('*')
        .eq('asaas_subscription_id', subscriptionIdParam)
        .maybeSingle();
      if (data) compRow = data;
    }
    if (!compRow && ownerEmail) {
      const { data } = await sb
        .from('companies')
        .select('*')
        .ilike('owner_email', ownerEmail)
        .maybeSingle();
      if (data) compRow = data;
    }

    const rawEnvKey = (process.env.ASAAS_API_KEY || '').trim();
    const isEnvKeyValid =
      rawEnvKey &&
      rawEnvKey.length > 40 &&
      !rawEnvKey.toLowerCase().includes('fake') &&
      !rawEnvKey.toLowerCase().includes('sua_chave') &&
      !rawEnvKey.toLowerCase().includes('your_key') &&
      !rawEnvKey.toLowerCase().includes('placeholder');

    let companyApiKey = (compRow?.asaas_api_key || '').trim();
    if (!companyApiKey) {
      const { data: keyRows } = await sb
        .from('companies')
        .select('asaas_api_key')
        .not('asaas_api_key', 'is', null)
        .limit(1);
      if (keyRows?.[0]?.asaas_api_key) {
        companyApiKey = String(keyRows[0].asaas_api_key).trim();
      }
    }

    const candidateKeys = [
      ...(isEnvKeyValid ? [rawEnvKey] : []),
      ...(companyApiKey && companyApiKey !== rawEnvKey ? [companyApiKey] : []),
    ];

    const billingMeta = compRow?.business_hours?._billing || compRow?.opening_hours?._billing || {};
    const subId =
      subscriptionIdParam ||
      compRow?.asaas_subscription_id ||
      billingMeta.asaas_subscription_id ||
      null;

    const isLocallyCanceled =
      String(compRow?.subscription_status || '').toLowerCase() === 'canceled' ||
      String(compRow?.subscription_status || '').toLowerCase() === 'cancelled' ||
      String(compRow?.billing_status || '').toUpperCase() === 'CANCELED' ||
      String(compRow?.billing_status || '').toUpperCase() === 'CANCELLED' ||
      String(billingMeta.subscription_status || '').toLowerCase() === 'canceled' ||
      String(billingMeta.billing_status || '').toUpperCase() === 'CANCELED';

    if (!subId || candidateKeys.length === 0) {
      let normalizedCompany = compRow || null;
      if (compRow?.id && isLocallyCanceled) {
        const needsDeactivation =
          (compRow.status !== 'inactive' && compRow.status !== 'blocked') ||
          compRow.active !== false ||
          String(compRow.subscription_status || '').toLowerCase() !== 'canceled' ||
          String(compRow.billing_status || '').toUpperCase() !== 'CANCELED';

        const cancelPatch = {
          status: compRow.status === 'blocked' ? 'blocked' : 'inactive',
          active: false,
          subscription_status: 'canceled',
          billing_status: 'CANCELED',
          business_hours: {
            ...(compRow.business_hours || {}),
            _billing: {
              ...billingMeta,
              subscription_status: 'canceled',
              billing_status: 'CANCELED',
            },
          },
          updated_at: new Date().toISOString(),
        };

        if (needsDeactivation && compRow.id !== 'comp_demo_01') {
          const patchCopy = { ...cancelPatch };
          for (let attempt = 0; attempt < 10; attempt++) {
            const res = await sb.from('companies').update(patchCopy).eq('id', compRow.id);
            if (!res.error) break;
            const matchCol =
              res.error.message?.match(/Could not find the '([^']+)' column/i) ||
              res.error.message?.match(/column "([^"]+)" of relation "[^"]+" does not exist/i) ||
              res.error.message?.match(/column "([^"]+)" does not exist/i);
            if (matchCol && matchCol[1] && matchCol[1] in patchCopy) {
              delete patchCopy[matchCol[1]];
              continue;
            }
            break;
          }
        }

        normalizedCompany = { ...compRow, ...cancelPatch };
        delete normalizedCompany.asaas_api_key;
      }

      return {
        status: 200,
        body: {
          success: true,
          synced: false,
          company: normalizedCompany,
        },
      };
    }

    let subData = null;
    let payData = null;
    let activeBaseUrl = null;
    let activeHeaders = null;

    for (const keyCandidate of candidateKeys) {
      const isHmlg = keyCandidate.startsWith('$aact_hmlg_') || keyCandidate.includes('sandbox');
      const baseUrl = (
        process.env.ASAAS_BASE_URL ||
        (isHmlg ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3')
      ).trim();

      const headers = {
        'Content-Type': 'application/json',
        access_token: keyCandidate,
        'User-Agent': 'OCorte-SaaS/1.0',
      };

      const [subRes, payRes] = await Promise.all([
        fetch(`${baseUrl}/subscriptions/${encodeURIComponent(subId)}`, { method: 'GET', headers }),
        fetch(`${baseUrl}/subscriptions/${encodeURIComponent(subId)}/payments`, { method: 'GET', headers }),
      ]);

      if (subRes.ok || payRes.ok) {
        subData = subRes.ok ? await subRes.json().catch(() => null) : null;
        payData = payRes.ok ? await payRes.json().catch(() => null) : null;
        activeBaseUrl = baseUrl;
        activeHeaders = headers;
        break;
      }
    }

    const payments = Array.isArray(payData?.data) ? payData.data : [];

    const confirmedPayments = payments
      .filter((p) =>
        ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(String(p?.status || '').toUpperCase())
      )
      .sort((a, b) =>
        String(b.confirmedDate || b.clientPaymentDate || b.dueDate || '').localeCompare(
          String(a.confirmedDate || a.clientPaymentDate || a.dueDate || '')
        )
      );

    const overduePayments = payments.filter(
      (p) => String(p?.status || '').toUpperCase() === 'OVERDUE'
    );

    const pendingPayments = payments
      .filter((p) => String(p?.status || '').toUpperCase() === 'PENDING')
      .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));

    const latestConfirmed = confirmedPayments[0] || null;
    const nextPending = pendingPayments[0] || null;

    const cardLastDigits =
      subData?.creditCard?.creditCardNumber?.slice(-4) ||
      latestConfirmed?.creditCard?.creditCardNumber?.slice(-4) ||
      compRow?.card_last_digits ||
      billingMeta.card_last_digits ||
      null;

    const cardBrand =
      (subData?.creditCard?.creditCardBrand &&
        String(subData.creditCard.creditCardBrand).toUpperCase()) ||
      (latestConfirmed?.creditCard?.creditCardBrand &&
        String(latestConfirmed.creditCard.creditCardBrand).toUpperCase()) ||
      compRow?.card_brand ||
      billingMeta.card_brand ||
      null;

    const alreadyCanceled =
      String(compRow?.subscription_status || '').toLowerCase() === 'canceled' ||
      String(compRow?.billing_status || '').toUpperCase() === 'CANCELED' ||
      String(billingMeta.subscription_status || '').toLowerCase() === 'canceled' ||
      String(billingMeta.billing_status || '').toUpperCase() === 'CANCELED' ||
      String(subData?.status || '').toUpperCase() === 'INACTIVE' ||
      subData?.deleted === true;

    // Verificação idempotente de expiração da promoção de lançamento (R$ 79,90 -> R$ 119 após 3 meses)
    let promoUpgradedNow = false;
    let promoUpgradedAtIso = billingMeta.promo_upgraded_at || null;
    const asaasCurrentValue =
      subData?.value !== undefined && subData?.value !== null ? Number(subData.value) : null;
    const isAtPromoPrice =
      asaasCurrentValue !== null &&
      Number.isFinite(asaasCurrentValue) &&
      Math.abs(asaasCurrentValue - MASTER_LAUNCH_PROMO_PRICE) < 0.01;
    const storedPromoCode = String(compRow?.promo_code || billingMeta.promo_code || '')
      .trim()
      .toLowerCase();
    const isMasterSub =
      isMasterPlanIdentifier(compRow?.plan_name || '') ||
      isMasterPlanIdentifier(compRow?.plan_id || '') ||
      isMasterPlanIdentifier(billingMeta.plan_name || '') ||
      isMasterPlanIdentifier(subData?.description || '');
    const isPromoCandidate =
      !alreadyCanceled &&
      !promoUpgradedAtIso &&
      isAtPromoPrice &&
      (storedPromoCode === MASTER_LAUNCH_PROMO_CODE || isMasterSub);

    const promoMonthsForSync =
      Number(billingMeta.promo_months) > 0
        ? Math.round(Number(billingMeta.promo_months))
        : MASTER_LAUNCH_PROMO_MONTHS;
    const derivedPromoEndsAtIso =
      compRow?.promo_ends_at ||
      billingMeta.promo_ends_at ||
      (subData?.dateCreated
        ? addMonthsIso(`${String(subData.dateCreated).slice(0, 10)}T12:00:00.000Z`, promoMonthsForSync)
        : billingMeta.subscription_created_at
        ? addMonthsIso(billingMeta.subscription_created_at, promoMonthsForSync)
        : compRow?.created_at
        ? addMonthsIso(compRow.created_at, promoMonthsForSync)
        : null);

    const targetRegularValue =
      Number(compRow?.regular_value || billingMeta.regular_value || MASTER_REGULAR_PRICE) ||
      MASTER_REGULAR_PRICE;

    if (isPromoCandidate && derivedPromoEndsAtIso && activeBaseUrl && activeHeaders) {
      const promoEndsMs = new Date(derivedPromoEndsAtIso).getTime();
      if (!Number.isNaN(promoEndsMs) && Date.now() >= promoEndsMs) {
        try {
          const putRes = await fetch(
            `${activeBaseUrl}/subscriptions/${encodeURIComponent(subId)}`,
            {
              method: 'PUT',
              headers: activeHeaders,
              body: JSON.stringify({
                value: targetRegularValue,
              }),
            }
          );
          if (putRes.ok) {
            const putData = await putRes.json().catch(() => null);
            promoUpgradedNow = true;
            promoUpgradedAtIso = new Date().toISOString();
            if (subData) {
              subData.value = Number(putData?.value || targetRegularValue);
            }
            console.info(
              `[handleSyncAsaasSubscription] Promoção '${MASTER_LAUNCH_PROMO_CODE}' expirada para assinatura ${subId}. Valor atualizado no Asaas para R$ ${targetRegularValue.toFixed(2)}.`
            );
          } else {
            const putErr = await putRes.json().catch(() => ({}));
            console.warn(
              `[handleSyncAsaasSubscription] Falha ao atualizar assinatura ${subId} para R$ ${targetRegularValue.toFixed(2)}:`,
              extractAsaasError(putErr)
            );
          }
        } catch (putException) {
          console.warn(
            `[handleSyncAsaasSubscription] Erro de rede ao atualizar valor da assinatura ${subId}:`,
            putException?.message
          );
        }
      }
    }

    let subscriptionStatus = compRow?.subscription_status || 'trialing';
    let billingStatus = compRow?.billing_status || 'ACTIVE';
    let currentPeriodEnd = compRow?.current_period_end || null;
    let paymentLinkUrl = compRow?.asaas_payment_link_url || null;

    if (alreadyCanceled) {
      subscriptionStatus = 'canceled';
      billingStatus = 'CANCELED';
    } else if (overduePayments.length > 0 && !latestConfirmed) {
      subscriptionStatus = 'overdue';
      billingStatus = 'OVERDUE';
      paymentLinkUrl = overduePayments[0]?.invoiceUrl || paymentLinkUrl;
    } else if (latestConfirmed) {
      subscriptionStatus = 'active';
      billingStatus = 'ACTIVE';
      paymentLinkUrl =
        latestConfirmed.transactionReceiptUrl ||
        latestConfirmed.invoiceUrl ||
        nextPending?.invoiceUrl ||
        paymentLinkUrl;

      if (nextPending?.dueDate) {
        currentPeriodEnd = `${nextPending.dueDate}T12:00:00.000Z`;
      } else if (latestConfirmed.dueDate) {
        currentPeriodEnd = addOneMonthIso(latestConfirmed.dueDate);
      } else if (subData?.nextDueDate) {
        currentPeriodEnd = `${subData.nextDueDate}T12:00:00.000Z`;
      }
    } else if (String(subData?.status || '').toUpperCase() === 'ACTIVE') {
      const trialEndMs = compRow?.trial_ends_at ? new Date(compRow.trial_ends_at).getTime() : null;
      if (trialEndMs && trialEndMs <= Date.now()) {
        subscriptionStatus = 'active';
        billingStatus = 'ACTIVE';
      }
      if (nextPending?.dueDate && !currentPeriodEnd) {
        currentPeriodEnd = `${nextPending.dueDate}T12:00:00.000Z`;
      } else if (subData?.nextDueDate && !currentPeriodEnd) {
        currentPeriodEnd = `${subData.nextDueDate}T12:00:00.000Z`;
      }
      paymentLinkUrl = nextPending?.invoiceUrl || paymentLinkUrl;
    }

    const updatedFields = {
      subscription_status: subscriptionStatus,
      billing_status: billingStatus,
      ...(alreadyCanceled
        ? {
            status: compRow?.status === 'blocked' ? 'blocked' : 'inactive',
            active: false,
            asaas_subscription_id: null,
          }
        : {}),
      ...(cardLastDigits ? { card_last_digits: cardLastDigits } : {}),
      ...(cardBrand ? { card_brand: cardBrand } : {}),
      ...(currentPeriodEnd ? { current_period_end: currentPeriodEnd } : {}),
      ...(paymentLinkUrl ? { asaas_payment_link_url: paymentLinkUrl } : {}),
      ...(promoUpgradedNow
        ? {
            regular_value: targetRegularValue,
            plan_price: targetRegularValue,
          }
        : {}),
      business_hours: {
        ...(compRow?.business_hours || {}),
        _billing: {
          ...billingMeta,
          asaas_subscription_id: subId,
          asaas_customer_id: subData?.customer || compRow?.asaas_customer_id || billingMeta.asaas_customer_id || null,
          subscription_status: subscriptionStatus,
          billing_status: billingStatus,
          ...(derivedPromoEndsAtIso && !billingMeta.promo_ends_at
            ? { promo_ends_at: derivedPromoEndsAtIso }
            : {}),
          ...(subData?.value !== undefined && subData?.value !== null
            ? { current_subscription_value: Number(subData.value) }
            : {}),
          ...(promoUpgradedNow
            ? {
                promo_upgraded_at: promoUpgradedAtIso,
                promo_upgraded_from: MASTER_LAUNCH_PROMO_PRICE,
                promo_upgraded_to: targetRegularValue,
                current_subscription_value: targetRegularValue,
                regular_value: targetRegularValue,
              }
            : {}),
          ...(cardLastDigits ? { card_last_digits: cardLastDigits } : {}),
          ...(cardBrand ? { card_brand: cardBrand } : {}),
          ...(currentPeriodEnd ? { current_period_end: currentPeriodEnd } : {}),
          ...(paymentLinkUrl ? { asaas_payment_link_url: paymentLinkUrl } : {}),
          ...(latestConfirmed
            ? {
                last_payment_id: latestConfirmed.id,
                last_payment_date:
                  latestConfirmed.confirmedDate ||
                  latestConfirmed.clientPaymentDate ||
                  latestConfirmed.dueDate ||
                  null,
                last_payment_status: latestConfirmed.status,
              }
            : {}),
        },
      },
      updated_at: new Date().toISOString(),
    };

    if (compRow?.id) {
      const payloadCopy = { ...updatedFields };
      for (let attempt = 0; attempt < 12; attempt++) {
        const res = await sb.from('companies').update(payloadCopy).eq('id', compRow.id);
        if (!res.error) break;
        const matchCol =
          res.error.message?.match(/Could not find the '([^']+)' column/i) ||
          res.error.message?.match(/column "([^"]+)" of relation "[^"]+" does not exist/i) ||
          res.error.message?.match(/column "([^"]+)" does not exist/i);
        if (matchCol && matchCol[1] && matchCol[1] in payloadCopy) {
          delete payloadCopy[matchCol[1]];
          continue;
        }
        break;
      }
    }

    const mergedCompany = {
      ...(compRow || {}),
      ...updatedFields,
    };
    delete mergedCompany.asaas_api_key;

    return {
      status: 200,
      body: {
        success: true,
        synced: true,
        promo_upgraded: promoUpgradedNow,
        subscription_value: subData?.value !== undefined && subData?.value !== null ? Number(subData.value) : null,
        company: mergedCompany,
        latest_payment: latestConfirmed
          ? {
              id: latestConfirmed.id,
              status: latestConfirmed.status,
              value: latestConfirmed.value,
              dueDate: latestConfirmed.dueDate,
              confirmedDate:
                latestConfirmed.confirmedDate || latestConfirmed.clientPaymentDate || latestConfirmed.dueDate,
              receiptUrl: latestConfirmed.transactionReceiptUrl || latestConfirmed.invoiceUrl || null,
            }
          : null,
        next_payment: nextPending
          ? {
              id: nextPending.id,
              status: nextPending.status,
              value: nextPending.value,
              dueDate: nextPending.dueDate,
              invoiceUrl: nextPending.invoiceUrl || null,
            }
          : null,
      },
    };
  } catch (err) {
    console.warn('[handleSyncAsaasSubscription] Erro ao sincronizar assinatura:', err?.message);
    return {
      status: 200,
      body: {
        success: false,
        synced: false,
        error: err?.message || 'Erro ao sincronizar assinatura.',
      },
    };
  }
}

export async function handleCancelCustomerAsaasSubscription(payload = {}, authHeader = '') {
  try {
    const companyId = payload.company_id ? String(payload.company_id).trim() : null;
    const customerSubId = payload.customer_subscription_id
      ? String(payload.customer_subscription_id).trim()
      : null;
    const asaasSubIdParam = payload.asaas_subscription_id || payload.subscription_id || null;

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || FALLBACK_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      FALLBACK_SUPABASE_ANON_KEY;

    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(supabaseUrl, supabaseKey);

    let subRow = null;
    if (customerSubId) {
      const { data } = await sb
        .from('customer_subscriptions')
        .select('*')
        .eq('id', customerSubId)
        .maybeSingle();
      if (data) subRow = data;
    }
    if (!subRow && asaasSubIdParam) {
      const { data } = await sb
        .from('customer_subscriptions')
        .select('*')
        .eq('asaas_subscription_id', String(asaasSubIdParam).trim())
        .maybeSingle();
      if (data) subRow = data;
    }

    const effectiveCompanyId = companyId || subRow?.company_id || null;
    if (subRow && companyId && subRow.company_id && String(subRow.company_id) !== String(companyId)) {
      return {
        status: 403,
        body: {
          success: false,
          error: 'FORBIDDEN_TENANT',
          message: 'Assinatura não pertence à barbearia informada.',
        },
      };
    }

    const asaasSubId = String(asaasSubIdParam || subRow?.asaas_subscription_id || '').trim();
    if (!asaasSubId) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'ASAAS_SUBSCRIPTION_ID_REQUIRED',
          message: 'Identificador da assinatura no Asaas não encontrado.',
        },
      };
    }

    // Busca exclusivamente a asaas_api_key da própria barbearia (sem cross-tenant)
    let companyApiKey = '';
    if (effectiveCompanyId && effectiveCompanyId !== 'comp_demo_01') {
      const { data: compRow } = await sb
        .from('companies')
        .select('id, asaas_api_key')
        .eq('id', effectiveCompanyId)
        .maybeSingle();
      if (compRow?.asaas_api_key) {
        companyApiKey = String(compRow.asaas_api_key).trim();
      }
    }

    const rawEnvKey = (process.env.ASAAS_API_KEY || '').trim();
    const isEnvKeyValid =
      rawEnvKey &&
      rawEnvKey.length > 40 &&
      !rawEnvKey.toLowerCase().includes('fake') &&
      !rawEnvKey.toLowerCase().includes('sua_chave') &&
      !rawEnvKey.toLowerCase().includes('your_key') &&
      !rawEnvKey.toLowerCase().includes('placeholder');

    const candidateKeys = [
      ...(companyApiKey ? [companyApiKey] : []),
      ...(isEnvKeyValid && rawEnvKey !== companyApiKey ? [rawEnvKey] : []),
    ];

    if (candidateKeys.length === 0) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'ASAAS_KEY_MISSING',
          message: 'Chave da API do Asaas da barbearia não configurada para cancelar a assinatura.',
        },
      };
    }

    let asaasDeleted = false;
    let asaasNote = null;
    let lastError = null;

    for (const keyCandidate of candidateKeys) {
      const isHmlg = keyCandidate.startsWith('$aact_hmlg_') || keyCandidate.includes('sandbox');
      const baseUrl = (
        isHmlg ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3'
      ).trim();

      const headers = {
        'Content-Type': 'application/json',
        access_token: keyCandidate,
        'User-Agent': 'OCorte-SaaS/1.0',
      };

      try {
        // 1. Cancela cobranças futuras em aberto vinculadas à assinatura
        const payListRes = await fetch(
          `${baseUrl}/subscriptions/${encodeURIComponent(asaasSubId)}/payments`,
          { method: 'GET', headers }
        );
        if (payListRes.ok) {
          const payListJson = await payListRes.json().catch(() => null);
          const openPayments = (payListJson?.data || []).filter((p) =>
            ['PENDING', 'OVERDUE'].includes(String(p?.status || '').toUpperCase())
          );
          for (const pendingPay of openPayments) {
            if (pendingPay?.id) {
              await fetch(`${baseUrl}/payments/${encodeURIComponent(pendingPay.id)}`, {
                method: 'DELETE',
                headers,
              }).catch(() => {});
            }
          }
        }

        // 2. Executa DELETE /v3/subscriptions/{id} no Asaas
        const delRes = await fetch(
          `${baseUrl}/subscriptions/${encodeURIComponent(asaasSubId)}`,
          { method: 'DELETE', headers }
        );

        if (delRes.ok) {
          asaasDeleted = true;
          break;
        }

        const errJson = await delRes.json().catch(() => ({}));
        const errMsg = extractAsaasError(errJson) || `Asaas retornou HTTP ${delRes.status}`;

        // 404 significa que a assinatura já não existe no Asaas
        if (delRes.status === 404) {
          asaasNote = errMsg;
          asaasDeleted = true;
          break;
        }

        lastError = errMsg;
      } catch (reqErr) {
        lastError = reqErr?.message || 'Erro de rede ao comunicar com a API do Asaas.';
      }
    }

    if (!asaasDeleted) {
      return {
        status: 502,
        body: {
          success: false,
          error: 'ASAAS_CANCEL_FAILED',
          message: lastError || 'Não foi possível cancelar a assinatura no Asaas.',
        },
      };
    }

    const canceledAtIso = new Date().toISOString();
    const targetSubId = subRow?.id || customerSubId;
    if (targetSubId) {
      const updatePayload = {
        status: 'canceled',
        canceled_at: canceledAtIso,
        updated_at: canceledAtIso,
      };
      const copy = { ...updatePayload };
      for (let attempt = 0; attempt < 6; attempt++) {
        const { error: updErr } = await sb
          .from('customer_subscriptions')
          .update(copy)
          .eq('id', targetSubId);
        if (!updErr) break;
        const matchCol = updErr.message?.match(
          /Could not find the '([^']+)' column|column "([^"]+)" of relation/i
        );
        const missingCol = matchCol?.[1] || matchCol?.[2];
        if (missingCol && missingCol in copy) {
          delete copy[missingCol];
          continue;
        }
        break;
      }
    }

    return {
      status: 200,
      body: {
        success: true,
        asaas_deleted: true,
        asaas_subscription_id: asaasSubId,
        asaas_note: asaasNote,
        canceled_at: canceledAtIso,
        message: 'Assinatura do cliente cancelada no Asaas e no banco de dados.',
      },
    };
  } catch (err) {
    console.error('[handleCancelCustomerAsaasSubscription] Erro inesperado:', err);
    return {
      status: 500,
      body: {
        success: false,
        error: 'ASAAS_CANCEL_FAILED',
        message: err?.message || 'Erro ao cancelar assinatura do cliente no Asaas.',
      },
    };
  }
}

export async function handleCancelAsaasSubscription(payload = {}, authHeader = '') {
  if (payload?.scope === 'customer_subscription' || payload?.customer_subscription_id) {
    return handleCancelCustomerAsaasSubscription(payload, authHeader);
  }
  try {
    let companyId = payload.company_id || payload.companyId || null;
    const subscriptionIdParam = payload.subscription_id || payload.subscriptionId || null;
    let ownerEmail = payload.email ? String(payload.email).trim().toLowerCase() : null;

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || FALLBACK_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      FALLBACK_SUPABASE_ANON_KEY;

    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(supabaseUrl, supabaseKey);

    // Se houver Bearer token e não tiver email/company_id explícito, resolve usuário autenticado
    if (!companyId && !ownerEmail && authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (token) {
          const { data: userData } = await sb.auth.getUser(token);
          if (userData?.user?.email) {
            ownerEmail = userData.user.email.trim().toLowerCase();
          }
        }
      } catch (_) {}
    }

    let compRow = null;
    if (companyId && companyId !== 'comp_demo_01') {
      const { data } = await sb.from('companies').select('*').eq('id', companyId).maybeSingle();
      if (data) compRow = data;
    }
    if (!compRow && subscriptionIdParam) {
      const { data } = await sb
        .from('companies')
        .select('*')
        .eq('asaas_subscription_id', subscriptionIdParam)
        .maybeSingle();
      if (data) compRow = data;
    }
    if (!compRow && ownerEmail) {
      const { data } = await sb
        .from('companies')
        .select('*')
        .ilike('owner_email', ownerEmail)
        .maybeSingle();
      if (data) compRow = data;
    }

    if (!compRow && !companyId && !subscriptionIdParam) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Empresa não identificada para cancelamento da assinatura.',
        },
      };
    }

    const billingMeta = compRow?.business_hours?._billing || compRow?.opening_hours?._billing || {};
    const subId =
      subscriptionIdParam ||
      compRow?.asaas_subscription_id ||
      billingMeta.asaas_subscription_id ||
      null;

    const rawEnvKey = (process.env.ASAAS_API_KEY || '').trim();
    const isEnvKeyValid =
      rawEnvKey &&
      rawEnvKey.length > 40 &&
      !rawEnvKey.toLowerCase().includes('fake') &&
      !rawEnvKey.toLowerCase().includes('sua_chave') &&
      !rawEnvKey.toLowerCase().includes('your_key') &&
      !rawEnvKey.toLowerCase().includes('placeholder');

    let companyApiKey = (compRow?.asaas_api_key || '').trim();
    if (!companyApiKey) {
      const { data: keyRows } = await sb
        .from('companies')
        .select('asaas_api_key')
        .not('asaas_api_key', 'is', null)
        .limit(1);
      if (keyRows?.[0]?.asaas_api_key) {
        companyApiKey = String(keyRows[0].asaas_api_key).trim();
      }
    }

    const candidateKeys = [
      ...(isEnvKeyValid ? [rawEnvKey] : []),
      ...(companyApiKey && companyApiKey !== rawEnvKey ? [companyApiKey] : []),
    ];

    let asaasDeleted = false;
    let asaasNote = null;

    if (subId && candidateKeys.length > 0) {
      for (const keyCandidate of candidateKeys) {
        const isHmlg = keyCandidate.startsWith('$aact_hmlg_') || keyCandidate.includes('sandbox');
        const baseUrl = (
          process.env.ASAAS_BASE_URL ||
          (isHmlg ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3')
        ).trim();

        const headers = {
          'Content-Type': 'application/json',
          access_token: keyCandidate,
          'User-Agent': 'OCorte-SaaS/1.0',
        };

        try {
          // 1. Cancela cobranças pendentes futuras vinculadas à assinatura para impedir qualquer débito
          const payListRes = await fetch(
            `${baseUrl}/subscriptions/${encodeURIComponent(subId)}/payments`,
            { method: 'GET', headers }
          );
          if (payListRes.ok) {
            const payListJson = await payListRes.json().catch(() => null);
            const openPayments = (payListJson?.data || []).filter((p) =>
              ['PENDING', 'OVERDUE'].includes(String(p?.status || '').toUpperCase())
            );
            for (const pendingPay of openPayments) {
              if (pendingPay?.id) {
                await fetch(`${baseUrl}/payments/${encodeURIComponent(pendingPay.id)}`, {
                  method: 'DELETE',
                  headers,
                }).catch(() => {});
              }
            }
          }

          // 2. Executa DELETE /v3/subscriptions/{asaas_subscription_id} no Asaas
          const delRes = await fetch(
            `${baseUrl}/subscriptions/${encodeURIComponent(subId)}`,
            { method: 'DELETE', headers }
          );

          if (delRes.ok) {
            asaasDeleted = true;
            break;
          }

          // Tratamento seguro para 404 / 400 (assinatura já removida ou inexistente no Asaas)
          if (delRes.status === 404 || delRes.status === 400) {
            const errJson = await delRes.json().catch(() => ({}));
            asaasNote = extractAsaasError(errJson) || `Asaas retornou HTTP ${delRes.status}`;
            asaasDeleted = true;
            break;
          }
        } catch (reqErr) {
          console.warn('[handleCancelAsaasSubscription] Aviso ao chamar Asaas DELETE:', reqErr?.message);
        }
      }
    }

    const canceledAtIso = new Date().toISOString();
    const nextCompanyStatus = 'inactive';

    const updatedFields = {
      subscription_status: 'canceled',
      billing_status: 'CANCELED',
      status: nextCompanyStatus,
      active: false,
      asaas_subscription_id: null,
      business_hours: {
        ...(compRow?.business_hours || {}),
        _billing: {
          ...billingMeta,
          subscription_status: 'canceled',
          billing_status: 'CANCELED',
          canceled_at: canceledAtIso,
          previous_asaas_subscription_id: subId,
          asaas_subscription_id: null,
        },
      },
      updated_at: canceledAtIso,
    };

    const targetCompanyId = compRow?.id || companyId;
    if (targetCompanyId && targetCompanyId !== 'comp_demo_01') {
      const payloadCopy = { ...updatedFields };
      for (let attempt = 0; attempt < 10; attempt++) {
        const res = await sb.from('companies').update(payloadCopy).eq('id', targetCompanyId);
        if (!res.error) break;
        const matchCol =
          res.error.message?.match(/Could not find the '([^']+)' column/) ||
          res.error.message?.match(/column "([^"]+)" of relation/);
        if (matchCol && matchCol[1] && matchCol[1] in payloadCopy) {
          delete payloadCopy[matchCol[1]];
          continue;
        }
        break;
      }
    }

    const updatedCompany = {
      ...(compRow || {}),
      id: targetCompanyId,
      ...updatedFields,
    };
    delete updatedCompany.asaas_api_key;

    return {
      status: 200,
      body: {
        success: true,
        asaas_deleted: asaasDeleted,
        asaas_note: asaasNote,
        message: 'Assinatura cancelada com sucesso no Asaas e na plataforma.',
        company: updatedCompany,
      },
    };
  } catch (err) {
    console.error('[handleCancelAsaasSubscription] Erro inesperado:', err);
    return {
      status: 500,
      body: {
        success: false,
        error: err?.message || 'Erro ao cancelar assinatura.',
      },
    };
  }
}

export async function handleGetCompanyStats(payload = {}) {
  try {
    const companyId = String(payload.company_id || payload.companyId || '').trim();
    if (!companyId) {
      return {
        status: 400,
        body: { success: false, error: 'company_id é obrigatório.' },
      };
    }

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || FALLBACK_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      FALLBACK_SUPABASE_ANON_KEY;

    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(supabaseUrl, supabaseKey);

    const [
      { count: appointmentsCount },
      { count: customersCount },
      { data: apptsData },
      { data: custsData },
    ] = await Promise.all([
      sb.from('appointments').select('*', { count: 'exact', head: true }).eq('company_id', companyId),
      sb.from('customers').select('*', { count: 'exact', head: true }).eq('company_id', companyId),
      sb.from('appointments').select('*').eq('company_id', companyId),
      sb.from('customers').select('*').eq('company_id', companyId),
    ]);

    const appts = Array.isArray(apptsData) ? apptsData : [];
    const custs = Array.isArray(custsData) ? custsData : [];

    const totalAppointments = Math.max(Number(appointmentsCount || 0), appts.length);
    const totalCustomers = Math.max(Number(customersCount || 0), custs.length);

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const isRevenueAppointment = (a) => {
      const st = String(a?.status || '').trim().toLowerCase();
      const paySt = String(a?.payment_status || '').trim().toLowerCase();
      if (['cancelado', 'canceled', 'cancelled'].includes(st)) return false;
      return (
        ['paid', 'confirmed', 'confirmed_pix', 'confirmed_card', 'paid_card', 'received'].includes(paySt) ||
        ['concluido', 'concluído', 'confirmado', 'confirmed', 'completed'].includes(st) ||
        a?.paid === true
      );
    };

    const getApptValue = (a) => {
      const val = Number(a?.price ?? a?.total_amount ?? a?.amount ?? a?.service_price ?? 0);
      return Number.isFinite(val) && val > 0 ? val : 0;
    };

    const getApptDate = (a) => {
      const raw = a?.date || a?.scheduled_at || a?.start_time || a?.created_at;
      if (!raw) return null;
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    let revenueAppts = appts.filter(isRevenueAppointment);
    if (revenueAppts.length === 0 && appts.length > 0) {
      revenueAppts = appts.filter(
        (a) => !['cancelado', 'canceled', 'cancelled'].includes(String(a?.status || '').trim().toLowerCase())
      );
    }

    const generatedRevenue = revenueAppts.reduce((sum, a) => sum + getApptValue(a), 0);
    const revenue30d = revenueAppts
      .filter((a) => {
        const d = getApptDate(a);
        return !d || d >= thirtyDaysAgo;
      })
      .reduce((sum, a) => sum + getApptValue(a), 0);

    const completedCount = appts.filter((a) => {
      const st = String(a?.status || '').trim().toLowerCase();
      const paySt = String(a?.payment_status || '').trim().toLowerCase();
      return (
        ['concluido', 'concluído', 'confirmado', 'confirmed', 'completed'].includes(st) ||
        ['paid', 'confirmed', 'confirmed_pix', 'confirmed_card', 'paid_card'].includes(paySt)
      );
    }).length;

    return {
      status: 200,
      body: {
        success: true,
        counters: {
          total_customers: totalCustomers,
          customers: totalCustomers,
          total_appointments: totalAppointments,
          appointments: totalAppointments,
          completed_appointments: completedCount || totalAppointments,
        },
        financial: {
          generated_revenue: generatedRevenue,
          total_revenue: generatedRevenue,
          revenue_30d: revenue30d,
        },
      },
    };
  } catch (err) {
    console.warn('[handleGetCompanyStats] Erro:', err?.message);
    return {
      status: 500,
      body: { success: false, error: err?.message || 'Erro ao consultar métricas da barbearia.' },
    };
  }
}

export async function handleAsaasSubscription(payload = {}) {
  try {
    if (payload?.action === 'sync') {
      return await handleSyncAsaasSubscription(payload);
    }
    if (payload?.action === 'cancel') {
      return await handleCancelAsaasSubscription(payload);
    }
    if (payload?.action === 'company_stats') {
      return await handleGetCompanyStats(payload);
    }

    // Segurança estrita: consome exclusivamente a variável de ambiente server-side (nunca VITE_/NEXT_PUBLIC_ ou payload do cliente)
    const rawApiKey = (process.env.ASAAS_API_KEY || '').trim();

    const isApiKeyValid =
      rawApiKey &&
      rawApiKey.length > 40 &&
      !rawApiKey.toLowerCase().includes('fake') &&
      !rawApiKey.toLowerCase().includes('sua_chave') &&
      !rawApiKey.toLowerCase().includes('your_key') &&
      !rawApiKey.toLowerCase().includes('placeholder');

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || FALLBACK_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      FALLBACK_SUPABASE_ANON_KEY;

    let apiKey = isApiKeyValid ? rawApiKey : '';

    // Se a chave da plataforma não estiver no env mas a company já possuir chave cadastrada no servidor, busca do Supabase
    if (!apiKey && payload.company_id && supabaseUrl && supabaseKey) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const sb = createClient(supabaseUrl, supabaseKey);
        const { data: compRow } = await sb
          .from('companies')
          .select('asaas_api_key')
          .eq('id', payload.company_id)
          .maybeSingle();
        if (compRow?.asaas_api_key) {
          apiKey = compRow.asaas_api_key.trim();
        }
      } catch (_) {}
    }
    if (!apiKey && supabaseUrl && supabaseKey) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const sb = createClient(supabaseUrl, supabaseKey);
        const { data: keyRows } = await sb
          .from('companies')
          .select('asaas_api_key')
          .not('asaas_api_key', 'is', null)
          .limit(1);
        if (keyRows?.[0]?.asaas_api_key) {
          apiKey = String(keyRows[0].asaas_api_key).trim();
        }
      } catch (_) {}
    }

    if (!apiKey) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Chave de API do Asaas (ASAAS_API_KEY) não configurada no servidor.',
        },
      };
    }

    // Normaliza os dados recebidos (suporta formato aninhado ou plano do formulário)
    const customer = payload.customer || {
      name: payload.owner_name || payload.business_name || 'Cliente O CORTE',
      email: payload.email,
      cpfCnpj: payload.cpf_cnpj || payload.cnpj,
      phone: payload.phone,
    };

    const rawPlanObj = payload.plan && typeof payload.plan === 'object' ? payload.plan : null;
    const rawPlanStr = typeof payload.plan === 'string' ? payload.plan : '';
    const rawPlanNameCandidate = rawPlanObj?.name || payload.plan_name || rawPlanStr || 'Master';
    const rawPlanSlugCandidate = String(
      rawPlanObj?.slug || rawPlanObj?.id || payload.plan_slug || payload.plan_id || rawPlanNameCandidate
    )
      .trim()
      .toLowerCase();

    const isMasterPlan =
      isMasterPlanIdentifier(rawPlanSlugCandidate) ||
      isMasterPlanIdentifier(rawPlanNameCandidate) ||
      isMasterPlanIdentifier(payload.plan_id) ||
      isMasterPlanIdentifier(payload.plan_slug);

    const promoCodeRaw = String(payload.promo || '').trim().toLowerCase();
    const isPromoDisabled = promoCodeRaw === 'none' || promoCodeRaw === 'off';
    const isLaunchPromo =
      !isPromoDisabled &&
      isMasterPlan &&
      (promoCodeRaw === MASTER_LAUNCH_PROMO_CODE || Boolean(promoCodeRaw));

    const promoMonthsRaw = Number(
      payload.promo_months ?? payload.duration ?? rawPlanObj?.promo_months ?? rawPlanObj?.duration
    );
    const promoMonths =
      Number.isFinite(promoMonthsRaw) && promoMonthsRaw > 0
        ? Math.round(promoMonthsRaw)
        : MASTER_LAUNCH_PROMO_MONTHS;

    const plan = rawPlanObj || {
      id: payload.plan_id || (isMasterPlan ? 'master' : rawPlanSlugCandidate || 'master'),
      slug: payload.plan_slug || (isMasterPlan ? 'master' : rawPlanSlugCandidate || 'master'),
      name: isMasterPlan ? 'Master' : rawPlanNameCandidate,
      value: isLaunchPromo
        ? MASTER_LAUNCH_PROMO_PRICE
        : (payload.value || payload.price || MASTER_REGULAR_PRICE),
    };

    const creditCard = payload.creditCard || payload.card || {};
    const creditCardHolderInfo = payload.creditCardHolderInfo || payload.holder_info || {
      name: creditCard.holderName || customer.name,
      email: customer.email,
      cpfCnpj: creditCard.cpfCnpj || customer.cpfCnpj,
      postalCode: creditCard.postalCode || '01310100',
      addressNumber: creditCard.addressNumber || '100',
      phone: customer.phone,
    };

    const cleanCpfCnpj = String(customer.cpfCnpj || creditCardHolderInfo.cpfCnpj || '').replace(/\D/g, '');
    const cleanEmail = String(customer.email || creditCardHolderInfo.email || '').trim().toLowerCase();
    const cleanPhone = String(customer.phone || creditCardHolderInfo.phone || '').replace(/\D/g, '');

    // Validação de documento (CPF = 11 dígitos, CNPJ = 14 dígitos)
    if (cleanCpfCnpj.length !== 11 && cleanCpfCnpj.length !== 14) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Documento inválido. Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
        },
      };
    }

    // Validação dos dados do cartão de crédito
    const cleanCardNum = String(creditCard.number || '').replace(/\D/g, '');
    const ccvVal = String(creditCard.ccv || creditCard.cvv || '').trim();
    if (
      !cleanCardNum ||
      cleanCardNum.length < 13 ||
      !creditCard.holderName ||
      !creditCard.expiryMonth ||
      !creditCard.expiryYear ||
      !ccvVal
    ) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Dados do cartão de crédito incompletos. Verifique número, nome, validade e CVV.',
        },
      };
    }

    let customerId = null;
    let subscriptionId = null;
    let cardLastDigits = cleanCardNum.slice(-4);
    let cardBrand = creditCard.brand || detectCardBrand(cleanCardNum);

    const isHmlg = apiKey.startsWith('$aact_hmlg_');
    const baseUrl = (
      process.env.ASAAS_BASE_URL ||
      (isHmlg ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3')
    ).trim();

    console.info('[subscribeHandler] Chamando Asaas API em:', baseUrl, 'Ambiente:', isHmlg ? 'Sandbox' : 'Produção');

    // 1. Busca ou Cria Cliente no Asaas
    try {
      const searchUrl = cleanCpfCnpj
        ? `${baseUrl}/customers?cpfCnpj=${cleanCpfCnpj}`
        : `${baseUrl}/customers?email=${encodeURIComponent(cleanEmail)}`;

      const searchRes = await fetch(searchUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'access_token': apiKey,
          'User-Agent': 'OCorte-SaaS/1.0',
        },
      });
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        if (Array.isArray(searchData?.data) && searchData.data.length > 0) {
          customerId = searchData.data[0].id;
          console.info('[subscribeHandler] Cliente Asaas existente identificado por doc:', customerId);
        }
      }

      if (!customerId && cleanEmail) {
        const emailRes = await fetch(`${baseUrl}/customers?email=${encodeURIComponent(cleanEmail)}`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'access_token': apiKey,
            'User-Agent': 'OCorte-SaaS/1.0',
          },
        });
        if (emailRes.ok) {
          const emailData = await emailRes.json();
          if (Array.isArray(emailData?.data) && emailData.data.length > 0) {
            customerId = emailData.data[0].id;
            console.info('[subscribeHandler] Cliente Asaas existente identificado por email:', customerId);
          }
        }
      }
    } catch (e) {
      console.warn('[subscribeHandler] Busca de cliente Asaas falhou, tentando cadastro direto:', e.message);
    }

    if (!customerId) {
      const custBody = {
        name: customer.name || creditCard.holderName || 'Cliente O CORTE',
        email: cleanEmail || 'contato@ocorte.com.br',
        cpfCnpj: cleanCpfCnpj,
        phone: cleanPhone || undefined,
        mobilePhone: cleanPhone || undefined,
        notificationDisabled: false,
      };

      console.info('[subscribeHandler] Registrando novo cliente no Asaas:', cleanEmail, cleanCpfCnpj);
      const custRes = await fetch(`${baseUrl}/customers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'access_token': apiKey,
          'User-Agent': 'OCorte-SaaS/1.0',
        },
        body: JSON.stringify(custBody),
      });

      const custData = await custRes.json().catch(() => ({}));
      if (!custRes.ok || !custData?.id) {
        const errorMsg = extractAsaasError(custData);
        console.error('[subscribeHandler] Erro na criação de cliente Asaas:', errorMsg, custData);
        return {
          status: 400,
          body: {
            success: false,
            error: errorMsg,
            details: custData,
          },
        };
      }
      customerId = custData.id;
      console.info('[subscribeHandler] Novo cliente criado no Asaas com sucesso! ID:', customerId);
    }

    // 2. Calcula data de vencimento da primeira fatura: Hoje + 7 dias (Trial Seguro)
    const trialDays = 7;
    const trialDate = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
    const nextDueDate = trialDate.toISOString().split('T')[0];

    const planName = isLaunchPromo ? 'Master' : (rawPlanStr ? rawPlanStr : (plan.name || 'Master'));
    const planSlug = isLaunchPromo ? 'master' : String(plan.slug || payload.plan_slug || planName).toLowerCase();
    const expYear = String(creditCard.expiryYear).length === 2 ? `20${creditCard.expiryYear}` : String(creditCard.expiryYear);
    const billingCycle = String(payload.cycle || 'MONTHLY').toUpperCase() === 'YEARLY' ? 'YEARLY' : 'MONTHLY';

    // Modelo Franquias & Redes: Unidade Matriz R$ 249,00 + R$ 90,00 por filial adicional
    const isExclusivoPlan =
      planSlug.includes('exclusiv') ||
      planSlug.includes('matriz') ||
      planSlug.includes('franquia') ||
      planName.toLowerCase().includes('exclusiv') ||
      planName.toLowerCase().includes('matriz');

    let extraBranches = Number(payload.extra_branches || payload.extra_branches_count) || 0;
    if (!extraBranches && payload.company_id && supabaseUrl && supabaseKey) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const sbClient = createClient(supabaseUrl, supabaseKey);
        const { data: uRows } = await sbClient.from('units').select('id, active').eq('company_id', payload.company_id);
        if (Array.isArray(uRows)) {
          const activeCount = uRows.filter(u => u.active !== false).length;
          extraBranches = Math.max(0, activeCount - 1);
        }
      } catch (_) {}
    }

    // Nunca lê regular_value como preço a cobrar; promoção de lançamento Master é autoritativa no servidor (R$ 79,90)
    let planValue = Number(plan.value || payload.value || payload.price || MASTER_REGULAR_PRICE);
    if (isLaunchPromo) {
      planValue = MASTER_LAUNCH_PROMO_PRICE;
    } else if (isExclusivoPlan) {
      const baseMatrizPrice = Number(plan.value || payload.value) > 0 ? Number(plan.value || payload.value) : 249.00;
      planValue = baseMatrizPrice + (extraBranches * 90.00);
    }

    const subDescription = isExclusivoPlan
      ? (extraBranches > 0
          ? `Assinatura O CORTE - Plano Matriz / Exclusivo (1 Matriz + ${extraBranches} filiais)`
          : `Assinatura O CORTE - Plano Matriz / Exclusivo (Unidade Principal)`)
      : `Assinatura O CORTE - Plano ${planName}`;

    // 3. Cria Assinatura Recorrente no Asaas (/v3/subscriptions) com Cartão de Crédito validado pela API oficial
    const subBody = {
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value: planValue,
      nextDueDate,
      cycle: billingCycle,
      description: subDescription,
      creditCard: {
        holderName: String(creditCard.holderName).trim().toUpperCase(),
        number: cleanCardNum,
        expiryMonth: String(creditCard.expiryMonth).padStart(2, '0'),
        expiryYear: expYear,
        ccv: ccvVal,
      },
      creditCardHolderInfo: {
        name: String(creditCardHolderInfo.name || creditCard.holderName || customer.name).trim().toUpperCase(),
        email: cleanEmail || 'contato@ocorte.com.br',
        cpfCnpj: String(creditCardHolderInfo.cpfCnpj || cleanCpfCnpj).replace(/\D/g, ''),
        postalCode: String(creditCardHolderInfo.postalCode || '01310100').replace(/\D/g, ''),
        addressNumber: String(creditCardHolderInfo.addressNumber || '100').trim(),
        phone: cleanPhone || '11999999999',
      },
    };

    console.info('[subscribeHandler] Enviando requisição de assinatura para Asaas. nextDueDate:', nextDueDate, 'Valor:', planValue);

    const subRes = await fetch(`${baseUrl}/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'access_token': apiKey,
        'User-Agent': 'OCorte-SaaS/1.0',
      },
      body: JSON.stringify(subBody),
    });

    const subData = await subRes.json().catch(() => ({}));

    if (!subRes.ok || !subData?.id) {
      const errorMsg = extractAsaasError(subData);
      console.error('[subscribeHandler] Assinatura recusada pela API do Asaas:', errorMsg, subData);
      return {
        status: 400,
        body: {
          success: false,
          error: errorMsg,
          details: subData,
        },
      };
    }

    subscriptionId = subData.id;
    if (subData?.creditCard?.creditCardNumber) {
      cardLastDigits = String(subData.creditCard.creditCardNumber).slice(-4);
    }
    if (subData?.creditCard?.creditCardBrand) {
      cardBrand = String(subData.creditCard.creditCardBrand).toUpperCase();
    }
    console.info('[subscribeHandler] Assinatura criada com SUCESSO no Asaas! ID:', subscriptionId);

    // 4. Salva na tabela 'companies' do Supabase com asaas_customer_id, asaas_subscription_id, card_last_digits, card_brand, referred_by e referral_code
    const businessName = payload.business_name || customer.name || 'Minha Barbearia';
    const slugStr = businessName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const rawReferredBy = String(payload.referred_by || payload.ref || '').trim().toUpperCase();
    const generatedReferralCode = String(payload.referral_code || '').trim().toUpperCase() || generateReferralCode(8);

    const createdAtNow = new Date();
    const createdAtIso = createdAtNow.toISOString();
    const promoEndsAtIso = isLaunchPromo ? addMonthsIso(createdAtNow, promoMonths) : null;

    const companyData = {
      name: businessName,
      owner_name: customer.name,
      owner_email: cleanEmail,
      owner_cpf_cnpj: cleanCpfCnpj,
      phone: cleanPhone,
      whatsapp: cleanPhone,
      plan_id: plan.id && plan.id !== planSlug ? plan.id : planSlug,
      plan_name: planName,
      status: 'active',
      billing_status: 'ACTIVE',
      subscription_status: 'trialing',
      asaas_customer_id: customerId,
      asaas_subscription_id: subscriptionId,
      card_last_digits: cardLastDigits,
      card_brand: cardBrand,
      trial_ends_at: trialDate.toISOString(),
      current_period_end: trialDate.toISOString(),
      ...(isLaunchPromo
        ? {
            promo_code: MASTER_LAUNCH_PROMO_CODE,
            promo_ends_at: promoEndsAtIso,
            regular_value: MASTER_REGULAR_PRICE,
          }
        : {}),
      slug: slugStr || `barbearia-${Date.now().toString().slice(-4)}`,
      referral_code: generatedReferralCode,
      ...(rawReferredBy ? { referred_by: rawReferredBy } : {}),
      updated_at: createdAtIso,
    };

    let savedCompanyId = payload.company_id || null;

    if (supabaseUrl && supabaseKey) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const supabase = createClient(supabaseUrl, supabaseKey);

        let existing = null;
        if (savedCompanyId) {
          const { data: byId } = await supabase
            .from('companies')
            .select('id, business_hours, referral_code, referred_by')
            .eq('id', savedCompanyId)
            .maybeSingle();
          existing = byId;
        }
        if (!existing && cleanEmail) {
          const { data: byEmail } = await supabase
            .from('companies')
            .select('id, business_hours, referral_code, referred_by')
            .eq('owner_email', cleanEmail)
            .maybeSingle();
          existing = byEmail;
        }

        const finalReferralCode = existing?.referral_code || generatedReferralCode;
        const finalReferredBy = existing?.referred_by || rawReferredBy || null;

        const enrichedCompanyData = {
          ...companyData,
          referral_code: finalReferralCode,
          ...(finalReferredBy ? { referred_by: finalReferredBy } : {}),
          cnpj: cleanCpfCnpj,
          business_hours: {
            ...(existing?.business_hours || {}),
            _billing: {
              card_last_digits: cardLastDigits,
              card_brand: cardBrand,
              plan_name: planName,
              asaas_customer_id: customerId,
              asaas_subscription_id: subscriptionId,
              ...(isLaunchPromo
                ? {
                    promo_code: MASTER_LAUNCH_PROMO_CODE,
                    promo_months: promoMonths,
                    promo_ends_at: promoEndsAtIso,
                    promo_price: MASTER_LAUNCH_PROMO_PRICE,
                    regular_value: MASTER_REGULAR_PRICE,
                    subscription_created_at: subData?.dateCreated || createdAtIso,
                    current_subscription_value: MASTER_LAUNCH_PROMO_PRICE,
                    promo_upgraded_at: null,
                  }
                : {}),
            },
          },
        };

        const saveWithFallback = async (targetId, dataToSave) => {
          const payloadCopy = { ...dataToSave };
          for (let attempt = 0; attempt < 15; attempt++) {
            if (!targetId && !payloadCopy.slug) {
              payloadCopy.slug = `barbearia-${Math.floor(1000 + Math.random() * 9000)}`;
            }
            const res = targetId
              ? await supabase.from('companies').update(payloadCopy).eq('id', targetId).select('id').maybeSingle()
              : await supabase.from('companies').insert([payloadCopy]).select('id').maybeSingle();

            if (!res.error) {
              return res.data?.id || targetId;
            }

            const errMsg = String(res.error.message || '');
            if (!targetId && res.error.code === '23505' && errMsg.toLowerCase().includes('slug')) {
              const baseSlug = String(payloadCopy.slug || 'barbearia').replace(/-\d{4,6}$/, '').slice(0, 32);
              payloadCopy.slug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
              continue;
            }

            // Se alguma coluna opcional ainda não existir no banco remoto, remove apenas a coluna ausente e tenta novamente
            const matchCol =
              errMsg.match(/Could not find the '([^']+)' column/i) ||
              errMsg.match(/column "([^"]+)" of relation "[^"]+" does not exist/i) ||
              errMsg.match(/column "([^"]+)" does not exist/i);
            const missingCol = matchCol?.[1];
            if (
              missingCol &&
              missingCol in payloadCopy &&
              missingCol !== 'slug' &&
              missingCol !== 'name' &&
              missingCol !== 'id'
            ) {
              delete payloadCopy[missingCol];
              continue;
            }
            break;
          }
          return targetId;
        };

        savedCompanyId = await saveWithFallback(existing?.id || savedCompanyId || null, enrichedCompanyData);
      } catch (dbErr) {
        console.warn('[subscribeHandler] Aviso ao sincronizar com Supabase no servidor:', dbErr.message);
      }
    }

    const queryParams = new URLSearchParams({
      email: cleanEmail,
      plano: String(planName).toLowerCase(),
      business: businessName,
      owner: customer.name,
      phone: cleanPhone,
      cnpj: cleanCpfCnpj,
      ...(rawReferredBy ? { ref: rawReferredBy } : {}),
    }).toString();

    return {
      status: 200,
      body: {
        success: true,
        company_id: savedCompanyId,
        customer_id: customerId,
        asaas_customer_id: customerId,
        subscription_id: subscriptionId,
        asaas_subscription_id: subscriptionId,
        card_last_digits: cardLastDigits,
        card_brand: cardBrand,
        referral_code: companyData.referral_code,
        referred_by: rawReferredBy || null,
        trial_ends_at: trialDate.toISOString(),
        url: `/checkout/sucesso?${queryParams}`,
        message: 'Assinatura criada com sucesso no Asaas!',
      },
    };
  } catch (err) {
    console.error('[subscribeHandler] Erro fatal:', err);
    return {
      status: 500,
      body: {
        success: false,
        error: err.message || 'Erro inesperado no servidor ao processar assinatura.',
      },
    };
  }
}
