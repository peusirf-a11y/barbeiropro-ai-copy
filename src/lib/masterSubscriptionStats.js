// src/lib/masterSubscriptionStats.js
// Fonte única de verdade para classificação de cobrança e agregação de valores (Trial, Pagantes, Inadimplentes, Canceladas)
// compartilhada entre Dashboard Master, Financeiro Master e Lista de Barbearias.
import { calculateSubscriptionPrice, formatBRL, normalizePlanKey } from '@/lib/planPricing';

/**
 * Classifica o status de cobrança de uma barbearia com regra única e determinística.
 * Valores possíveis:
 * - 'BLOCKED'
 * - 'MANUAL_ACTIVE'
 * - 'PENDING_PAYMENT'
 * - 'CANCELED'
 * - 'OVERDUE'
 * - 'PAST_DUE'
 * - 'ACTIVE'
 * - 'TRIAL'
 */
export function resolveCompanyBillingClassification(company) {
  const subStatus = String(
    company?.subscription_status ?? company?.business_hours?._billing?.subscription_status ?? ''
  )
    .trim()
    .toLowerCase();
  const billStatus = String(
    company?.billing_status ?? company?.business_hours?._billing?.billing_status ?? ''
  )
    .trim()
    .toUpperCase();
  const rawStatus = String(company?.status || '').trim().toLowerCase();

  const hasCardOrSubscription = Boolean(
    (company?.card_last_digits && String(company.card_last_digits).trim() !== '') ||
      (company?.asaas_subscription_id && String(company.asaas_subscription_id).trim() !== '')
  );
  const isTrialActive = Boolean(
    company?.trial_ends_at && new Date(company.trial_ends_at) >= new Date()
  );
  const isTrialExpired = Boolean(
    company?.trial_ends_at && new Date(company.trial_ends_at) < new Date()
  );

  if (rawStatus === 'blocked' || billStatus === 'BLOCKED') return 'BLOCKED';
  if (
    rawStatus === 'canceled' ||
    rawStatus === 'cancelled' ||
    (rawStatus === 'inactive' && subStatus !== 'pending_payment') ||
    company?.active === false ||
    subStatus === 'canceled' ||
    subStatus === 'cancelled' ||
    billStatus === 'CANCELED' ||
    billStatus === 'CANCELLED'
  ) {
    return 'CANCELED';
  }
  if (rawStatus === 'overdue' || subStatus === 'overdue' || billStatus === 'OVERDUE') {
    return 'OVERDUE';
  }
  if (rawStatus === 'past_due' || subStatus === 'past_due' || billStatus === 'PAST_DUE') {
    return 'PAST_DUE';
  }

  const isPaying =
    rawStatus === 'active' &&
    (subStatus === 'active' || billStatus === 'ACTIVE') &&
    hasCardOrSubscription;

  if (isPaying) return 'ACTIVE';

  // Trial ativo com data futura tem precedência sobre cortesia / manual_active
  if (isTrialActive && !hasCardOrSubscription) {
    return 'TRIAL';
  }

  if (subStatus === 'manual_active') return 'MANUAL_ACTIVE';
  if (subStatus === 'pending_payment' || billStatus === 'PENDING') return 'PENDING_PAYMENT';

  if (isTrialExpired && !hasCardOrSubscription) {
    return 'OVERDUE';
  }

  return 'TRIAL';
}

export function isCortesiaCompany(company, resolvedPlanName = '') {
  // Se estiver em trial ativo com data futura (e sem cartão/pagamento), o status TRIAL tem precedência sobre Cortesia
  const hasCardOrSubscription = Boolean(
    (company?.card_last_digits && String(company.card_last_digits).trim() !== '') ||
      (company?.asaas_subscription_id && String(company.asaas_subscription_id).trim() !== '')
  );
  const isTrialActive = Boolean(
    company?.trial_ends_at && new Date(company.trial_ends_at) >= new Date()
  );
  if (isTrialActive && !hasCardOrSubscription) {
    return false;
  }

  const subStatus = String(
    company?.subscription_status ?? company?.business_hours?._billing?.subscription_status ?? ''
  )
    .trim()
    .toLowerCase();
  const planNameNorm = String(resolvedPlanName || company?.plan_name || '').trim().toLowerCase();
  const planIdNorm = String(company?.plan_id || '').trim().toLowerCase();
  return (
    subStatus === 'manual_active' ||
    planNameNorm.includes('cortesia') ||
    planIdNorm.includes('cortesia')
  );
}

export function isLegacyProCompany(company, resolvedPlanName = '') {
  const planNameNorm = String(resolvedPlanName || company?.plan_name || '').trim().toLowerCase();
  const planIdNorm = String(company?.plan_id || '').trim().toLowerCase();
  return planNameNorm === 'pro' || planIdNorm === 'pro' || planIdNorm === 'plan-pro';
}

/**
 * Normaliza apenas exibição e classificação de planos legados (Pro → equivalente a Master)
 * e cortesia (manual_active / Cortesia → R$ 0), sem alterar permissões ou dados persistidos.
 */
export function resolveCompanyPlanDisplay(company, pricing) {
  const rawName = String(company?.plan_name || '').trim();
  const cortesia = isCortesiaCompany(company, rawName);
  const legacyPro = isLegacyProCompany(company, rawName);

  let label = rawName || 'Starter';
  if (legacyPro) {
    label = 'Master';
  } else if (cortesia && (!rawName || rawName.toLowerCase().includes('cortesia'))) {
    label = 'Cortesia';
  }

  let badge = null;
  if (cortesia && legacyPro) {
    badge = 'Cortesia · Legado Pro';
  } else if (cortesia) {
    badge = label === 'Cortesia' ? 'Isenção R$ 0' : 'Cortesia';
  } else if (legacyPro) {
    badge = 'Legado: Pro';
  }

  return {
    label,
    badge,
    isCortesia: cortesia,
    isLegacyPro: legacyPro,
    formattedPrice: cortesia ? formatBRL(0) : pricing?.formattedTotalPrice || formatBRL(0),
  };
}

/**
 * Calcula o preço mensal oficial da barbearia usando exatamente calculateSubscriptionPrice (src/lib/planPricing.js),
 * respeitando gratuidade (R$ 0) para contas Cortesia / manual_active.
 */
export function resolveCompanyMonthlyPricing(company, { unitsByCompany = {}, planMap = null } = {}) {
  const matchedPlan =
    planMap && company?.plan_id ? planMap.get(String(company.plan_id)) : null;

  const isUuidLike = (val) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || '').trim());
  const rawPlanName =
    company?.plan_name ||
    matchedPlan?.name ||
    (company?.plan_id && !isUuidLike(company.plan_id) ? company.plan_id : '') ||
    'Starter';

  const compUnits = unitsByCompany[String(company?.id || '')] || [];
  const activeUnits = compUnits.filter((u) => u.active !== false);
  const activeUnitsCount = Math.max(
    1,
    Number(company?.active_units_count || 0) || activeUnits.length || 1
  );
  const extraBranchesCount =
    typeof company?.extra_branches_count === 'number'
      ? Math.max(0, company.extra_branches_count)
      : Math.max(0, activeUnitsCount - 1);

  const explicitPrice = Number(company?.plan_price || 0);
  const pricing = calculateSubscriptionPrice({
    planName: rawPlanName,
    basePrice: explicitPrice > 0 ? explicitPrice : undefined,
    activeUnitsCount,
    extraBranchesCount,
  });

  if (isCortesiaCompany(company, rawPlanName)) {
    return {
      ...pricing,
      basePrice: 0,
      extraBranchesCost: 0,
      totalPrice: 0,
      formattedBasePrice: formatBRL(0),
      formattedExtraBranchesCost: formatBRL(0),
      formattedTotalPrice: formatBRL(0),
      planName: rawPlanName,
      planKey: normalizePlanKey(rawPlanName),
      isCortesia: true,
    };
  }

  return {
    ...pricing,
    planName: rawPlanName,
    planKey: normalizePlanKey(rawPlanName),
    isCortesia: false,
  };
}

/**
 * Resolve o timestamp de cancelamento da barbearia para janelas temporais de churn.
 */
export function resolveCompanyCanceledAt(company) {
  return (
    company?.business_hours?._billing?.canceled_at ||
    company?.canceled_at ||
    company?.cancelled_at ||
    company?.updated_at ||
    company?.updated_date ||
    company?.created_at ||
    company?.created_date ||
    null
  );
}

/**
 * Agrega contagem e receita mensal (MRR, Trial, Inadimplentes, Canceladas, Bloqueadas, Churn 30d)
 * garantindo consistência total entre Dashboard, Financeiro e Lista de Empresas.
 */
export function summarizeCompanySubscriptions(
  companies = [],
  { unitsByCompany = {}, planMap = null, nowMs = Date.now() } = {}
) {
  let pagantes = 0;
  let trialing = 0;
  let mrr = 0;
  let mrrTrialing = 0;
  let mrrPastDue = 0;
  let lostMrr30d = 0;

  const ago30Ms = nowMs - 30 * 24 * 60 * 60 * 1000;

  const payingCompanies = [];
  const trialingCompanies = [];
  const pastDueCompanies = [];
  const canceledCompanies = [];
  const canceled30dCompanies = [];
  const blockedCompanies = [];
  const manualActiveCompanies = [];
  const pendingPaymentCompanies = [];
  const activeCompanies = [];

  for (const c of companies) {
    if (!c) continue;
    const classification = resolveCompanyBillingClassification(c);
    const pricing = resolveCompanyMonthlyPricing(c, { unitsByCompany, planMap });
    const companyPrice = pricing.totalPrice;
    const enriched = { ...c, _resolvedPricing: pricing };

    if (classification === 'BLOCKED') {
      blockedCompanies.push(enriched);
    } else if (classification === 'CANCELED') {
      canceledCompanies.push(enriched);
      const canceledAtRaw = resolveCompanyCanceledAt(c);
      const canceledAtMs = canceledAtRaw ? new Date(canceledAtRaw).getTime() : NaN;
      if (Number.isFinite(canceledAtMs) && canceledAtMs >= ago30Ms) {
        canceled30dCompanies.push(enriched);
        lostMrr30d += companyPrice;
      }
    } else {
      activeCompanies.push(enriched);
    }

    if (classification === 'ACTIVE') {
      pagantes += 1;
      mrr += companyPrice;
      payingCompanies.push(enriched);
    } else if (classification === 'OVERDUE' || classification === 'PAST_DUE') {
      pastDueCompanies.push(enriched);
      mrrPastDue += companyPrice;
    } else if (classification === 'TRIAL') {
      trialing += 1;
      mrrTrialing += companyPrice;
      trialingCompanies.push(enriched);
    } else if (classification === 'MANUAL_ACTIVE') {
      manualActiveCompanies.push(enriched);
    } else if (classification === 'PENDING_PAYMENT') {
      pendingPaymentCompanies.push(enriched);
    }
  }

  const canceled30d = canceled30dCompanies.length;
  // Base de assinantes/trials no início do período de 30d: empresas não canceladas/não bloqueadas + canceladas nos últimos 30d
  const churnBase30d = activeCompanies.length + canceled30d;
  const churnRate30d =
    churnBase30d > 0 ? Math.round((canceled30d / churnBase30d) * 10000) / 100 : 0;

  return {
    pagantes,
    trialing,
    mrr,
    arr: mrr * 12,
    mrrTrialing,
    mrrPastDue,
    canceled30d,
    lostMrr30d,
    churnBase30d,
    churnRate30d,
    payingCompanies,
    trialingCompanies,
    pastDueCompanies,
    canceledCompanies,
    canceled30dCompanies,
    blockedCompanies,
    manualActiveCompanies,
    pendingPaymentCompanies,
    activeCompanies,
  };
}
