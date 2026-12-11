import { differenceInDays, startOfMonth, endOfMonth, subMonths, subDays, format } from 'date-fns';
import { buildWhatsAppLink, normalizeWhatsAppNumber } from '@/lib/whatsappCompose';

// Padrões comuns de registros de QA / teste / exploração (com limites de token para não afetar nomes reais)
const TEST_TOKEN_REGEX = /(?:^|[\s._\-/()[\]])(qa|test|teste|testes|testing|explore|seed|fake|dummy|sandbox|debug|e2e|playwright|cypress)(?:$|[\s._\-/()[\]\d])/i;
const TEST_EMAIL_REGEX = /(@test\.|@example\.|@mailinator\.|\+qa@|\+test@|^qa[._\-+]|^test[._\-+])/i;
const TEST_ID_REGEX = /(?:^|[_-])(qa|test|seed|dummy|fake)(?:[_-]|$)/i;

const CANCELLED_STATUSES = new Set(['cancelado', 'cancelled', 'canceled']);
const NO_SHOW_STATUSES = new Set(['faltou', 'no_show', 'noshow', 'ausente']);

export function isNoShowStatus(status) {
  return NO_SHOW_STATUSES.has(String(status || '').trim().toLowerCase());
}

export function isCancelledStatus(status) {
  return CANCELLED_STATUSES.has(String(status || '').trim().toLowerCase());
}

export function isTestText(value) {
  const text = String(value || '').trim();
  if (!text) return false;
  return TEST_TOKEN_REGEX.test(text);
}

export function isTestEmail(email) {
  const text = String(email || '').trim().toLowerCase();
  if (!text) return false;
  return TEST_EMAIL_REGEX.test(text) || TEST_TOKEN_REGEX.test(text.split('@')[0] || '');
}

export function isRealService(service) {
  if (!service) return false;
  if (service.active === false || service.is_active === false) return false;
  const status = String(service.status || '').toLowerCase();
  if (status === 'inactive' || status === 'inativo' || status === 'archived' || status === 'deleted') {
    return false;
  }
  if (service.deleted_at) return false;
  if (isTestText(service.name) || isTestText(service.description) || TEST_ID_REGEX.test(String(service.id || ''))) {
    return false;
  }
  return Boolean(String(service.name || '').trim());
}

export function isRealCustomer(customer) {
  if (!customer) return false;
  if (customer.deleted_at || customer.archived === true) return false;
  if (
    isTestText(customer.name) ||
    isTestEmail(customer.email) ||
    isTestText(customer.notes) ||
    TEST_ID_REGEX.test(String(customer.id || ''))
  ) {
    return false;
  }
  return Boolean(String(customer.name || '').trim());
}

/**
 * Valida se o agendamento representa um atendimento válido/real:
 * - Descarta cancelamentos e faltas (`faltou` / `no_show`)
 * - Descarta registros de teste/QA e vínculos com clientes/serviços filtrados
 */
export function isRealAppointment(appointment, validCustomerIds, validServiceIds) {
  if (!appointment) return false;
  if (isCancelledStatus(appointment.status) || isNoShowStatus(appointment.status)) return false;
  if (
    isTestText(appointment.customer_name) ||
    isTestText(appointment.service_name) ||
    isTestText(appointment.notes)
  ) {
    return false;
  }
  if (appointment.customer_id && validCustomerIds && validCustomerIds.size > 0 && !validCustomerIds.has(appointment.customer_id)) {
    return false;
  }
  if (appointment.service_id && validServiceIds && validServiceIds.size > 0 && !validServiceIds.has(appointment.service_id)) {
    return false;
  }
  return true;
}

export function getFirstName(fullName) {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'cliente';
  const first = clean.split(' ')[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

export function resolveBookingUrl(company) {
  const slug = String(company?.slug || '').trim();
  if (!slug) return '';
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ocorte.app';
  return `${origin}/agendar/${slug}`;
}

function parseValidDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Calcula a cadência individual média em dias entre visitas reais passadas distintas.
 * Requer pelo menos 2 dias distintos de visita real; retorna null quando não há histórico suficiente.
 */
function calculateIndividualCadenceDays(realPastVisits) {
  if (!Array.isArray(realPastVisits) || realPastVisits.length < 2) return null;

  // Consolida múltiplos agendamentos no mesmo dia em uma única visita
  const uniqueDaysMap = new Map();
  for (const appt of realPastVisits) {
    const dt = parseValidDate(appt.scheduled_at);
    if (!dt) continue;
    const dayKey = format(dt, 'yyyy-MM-dd');
    if (!uniqueDaysMap.has(dayKey)) {
      uniqueDaysMap.set(dayKey, dt);
    }
  }

  const sortedDates = Array.from(uniqueDaysMap.values()).sort((a, b) => a.getTime() - b.getTime());
  if (sortedDates.length < 2) return null;

  const gaps = [];
  for (let i = 1; i < sortedDates.length; i += 1) {
    const diff = differenceInDays(sortedDates[i], sortedDates[i - 1]);
    if (diff >= 1) gaps.push(diff);
  }
  if (gaps.length === 0) return null;

  const avg = Math.round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length);
  return Math.max(5, Math.min(90, avg));
}

function buildPersonalizedMessage({ type, firstName, companyName, bookingUrl, weakHoursLabel, serviceName }) {
  const brand = companyName ? ` da ${companyName}` : '';
  const linkLine = bookingUrl ? `\n\nReserve direto aqui: ${bookingUrl}` : '';

  switch (type) {
    case 'vip':
      return `Olá ${firstName}! Aqui é${brand}. Sentimos sua falta por aqui! Separamos horários especiais essa semana para você manter o visual em dia.${linkLine}`;
    case 'inactive':
      return `Oi ${firstName}, tudo bem? Faz um tempinho desde seu último corte${brand}. A agenda desta semana está aberta — escolha o melhor horário para você.${linkLine}`;
    case 'weak_hours':
      return `Oi ${firstName}! Estamos com horários livres às ${weakHoursLabel} nessa semana${brand}, com atendimento ainda mais tranquilo. Quer garantir o seu?${linkLine}`;
    case 'unsold':
      return `Oi ${firstName}! Já pensou em agendar ${serviceName}${brand} esta semana? Estamos com horários disponíveis para você garantir o seu.${linkLine}`;
    default:
      return `Olá ${firstName}! Temos horários disponíveis essa semana${brand}.${linkLine}`;
  }
}

function formatVisitMeta({ daysSinceLastVisit, visitCount, avgReturnDays, suggestedServiceName = null }) {
  const parts = [];
  if (suggestedServiceName) {
    parts.push(`Sugestão: ${suggestedServiceName}`);
  }
  if (typeof daysSinceLastVisit === 'number' && daysSinceLastVisit >= 0) {
    parts.push(
      daysSinceLastVisit === 0
        ? 'Visitou hoje'
        : daysSinceLastVisit === 1
          ? 'Última visita ontem'
          : `Há ${daysSinceLastVisit} dias sem retorno`
    );
  }
  if (typeof avgReturnDays === 'number' && avgReturnDays > 0) {
    parts.push(`ciclo ~${avgReturnDays}d`);
  }
  if (visitCount > 0) {
    parts.push(`${visitCount} ${visitCount === 1 ? 'visita' : 'visitas'}`);
  }
  return parts.join(' · ') || 'Cliente cadastrado';
}

function sortByActionability(a, b, fallbackTargetDays = null) {
  // 1. Clientes com WhatsApp válido sempre primeiro
  if (a.hasValidPhone !== b.hasValidPhone) return a.hasValidPhone ? -1 : 1;

  // 2. Proximidade do ciclo individual (ou alvo padrão quando não há cadência calculada)
  const targetA = a.avgReturnDays ?? fallbackTargetDays;
  const targetB = b.avgReturnDays ?? fallbackTargetDays;
  if (targetA !== null && targetB !== null) {
    const ratioDistA = Math.abs((a.daysSinceLastVisit ?? 999) - targetA) / Math.max(targetA, 1);
    const ratioDistB = Math.abs((b.daysSinceLastVisit ?? 999) - targetB) / Math.max(targetB, 1);
    if (Math.abs(ratioDistA - ratioDistB) > 0.05) {
      return ratioDistA - ratioDistB;
    }
  }

  // 3. Maior recorrência primeiro
  if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;

  // 4. Menor tempo de ausência (mais recuperável) primeiro
  return (a.daysSinceLastVisit ?? 999) - (b.daysSinceLastVisit ?? 999);
}

/**
 * Escolhe o serviço sem venda mais compatível com o histórico/preferência de cada cliente.
 * Prioridade:
 *   1. Serviço sem venda que o cliente já realizou mais vezes (desempate: mais recente, depois maior preço)
 *   2. Serviço sem venda cujo nome corresponde ao `favorite_service` do cliente
 *   3. Primeiro serviço da lista `unsoldServices`
 */
function pickBestUnsoldServiceForClient(client, unsoldServices) {
  if (!Array.isArray(unsoldServices) || unsoldServices.length === 0) {
    return { service: null, affinityScore: 0 };
  }

  let bestFromHistory = null;
  let bestCount = 0;
  let bestLastTime = 0;

  for (const service of unsoldServices) {
    const usage = client.serviceUsageById.get(service.id);
    if (!usage) continue;
    if (
      usage.count > bestCount ||
      (usage.count === bestCount && usage.lastTime > bestLastTime) ||
      (usage.count === bestCount &&
        usage.lastTime === bestLastTime &&
        Number(service.price || 0) > Number(bestFromHistory?.price || 0))
    ) {
      bestFromHistory = service;
      bestCount = usage.count;
      bestLastTime = usage.lastTime;
    }
  }

  if (bestFromHistory) {
    return { service: bestFromHistory, affinityScore: 2 + Math.min(bestCount, 3) * 0.1 };
  }

  if (client.favoriteService) {
    const favMatch = unsoldServices.find((s) => {
      const sName = String(s.name || '').trim().toLowerCase();
      return sName && (client.favoriteService.includes(sName) || sName.includes(client.favoriteService));
    });
    if (favMatch) {
      return { service: favMatch, affinityScore: 1 };
    }
  }

  return { service: unsoldServices[0], affinityScore: 0 };
}

/**
 * Seleciona até `limit` clientes evitando repetir IDs já presentes em cards de maior prioridade.
 * Só recorre a clientes já usados em outros cards se não houver nenhum cliente elegível inédito.
 */
function selectDeduplicated(candidates, usedClientIds, limit) {
  const uniqueFirst = candidates.filter((c) => !usedClientIds.has(c.id));
  if (uniqueFirst.length > 0) {
    return uniqueFirst.slice(0, limit);
  }
  return candidates.slice(0, limit);
}

/**
 * Motor principal de insights acionáveis do AI Growth Engine.
 * - Ignora registros de teste/QA, serviços inativos e faltas (`faltou` / `no_show`)
 * - Calcula cadência individual de retorno quando o cliente tem 2+ visitas reais passadas
 * - Deduplica clientes entre cards na ordem: VIP > Sem visita +30d > Serviços sem venda > Horários fracos
 * - Personaliza o serviço sem venda por cliente conforme histórico/preferência
 */
export function buildGrowthInsights({
  customers = [],
  appointments = [],
  services = [],
  company = null,
  now = new Date(),
  maxClientsPerCard = 5,
}) {
  const realServices = (Array.isArray(services) ? services : []).filter(isRealService);
  const realCustomers = (Array.isArray(customers) ? customers : []).filter(isRealCustomer);

  const validServiceIds = new Set(realServices.map((s) => s.id));
  const validCustomerIds = new Set(realCustomers.map((c) => c.id));

  // Mapeia faltas e cancelamentos por cliente para não contaminar lastVisitAt / visitCount
  const excludedDatesByCustomer = new Map();
  const noShowCountByCustomer = new Map();
  for (const appt of Array.isArray(appointments) ? appointments : []) {
    if (!appt?.customer_id) continue;
    const isNoShow = isNoShowStatus(appt.status);
    const isCancelled = isCancelledStatus(appt.status);
    if (!isNoShow && !isCancelled) continue;
    if (isNoShow) {
      noShowCountByCustomer.set(appt.customer_id, (noShowCountByCustomer.get(appt.customer_id) || 0) + 1);
    }
    const dt = parseValidDate(appt.scheduled_at);
    if (dt) {
      if (!excludedDatesByCustomer.has(appt.customer_id)) {
        excludedDatesByCustomer.set(appt.customer_id, new Set());
      }
      excludedDatesByCustomer.get(appt.customer_id).add(format(dt, 'yyyy-MM-dd'));
    }
  }

  const realAppointments = (Array.isArray(appointments) ? appointments : []).filter((a) =>
    isRealAppointment(a, validCustomerIds, validServiceIds)
  );

  // Agrupa histórico de agendamentos reais (sem cancelamentos e sem faltas) por cliente
  const apptsByCustomer = new Map();
  for (const appt of realAppointments) {
    if (!appt.customer_id) continue;
    if (!apptsByCustomer.has(appt.customer_id)) {
      apptsByCustomer.set(appt.customer_id, []);
    }
    apptsByCustomer.get(appt.customer_id).push(appt);
  }

  // Enriquece cada cliente real com visitas válidas, cadência individual e afinidade de serviços
  const enrichedCustomers = realCustomers.map((c) => {
    const custAppts = apptsByCustomer.get(c.id) || [];
    const realPastVisits = custAppts.filter((a) => {
      const dt = parseValidDate(a.scheduled_at);
      return dt && dt <= now;
    });

    const excludedDayKeys = excludedDatesByCustomer.get(c.id);
    const noShowCount = noShowCountByCustomer.get(c.id) || 0;

    // `last_appointment_at` só entra se for passado, não coincidir com falta/cancelamento e não houver histórico detalhado
    const rawLastCompleted = parseValidDate(c.last_completed_at);
    const lastCompletedDt = rawLastCompleted && rawLastCompleted <= now ? rawLastCompleted : null;
    const rawLastAppt = parseValidDate(c.last_appointment_at);
    const lastApptDt = rawLastAppt && rawLastAppt <= now ? rawLastAppt : null;
    const isLastApptExcluded =
      Boolean(lastApptDt && excludedDayKeys && excludedDayKeys.has(format(lastApptDt, 'yyyy-MM-dd'))) &&
      !realPastVisits.some((a) => {
        const dt = parseValidDate(a.scheduled_at);
        return dt && format(dt, 'yyyy-MM-dd') === format(lastApptDt, 'yyyy-MM-dd');
      });

    const candidateDates = [
      lastCompletedDt,
      ...realPastVisits.map((a) => parseValidDate(a.scheduled_at)),
      ...(!isLastApptExcluded && realPastVisits.length === 0 ? [lastApptDt] : []),
    ].filter(Boolean);

    const lastVisitAt =
      candidateDates.length > 0
        ? new Date(Math.max(...candidateDates.map((d) => d.getTime())))
        : null;

    const daysSinceLastVisit = lastVisitAt ? Math.max(0, differenceInDays(now, lastVisitAt)) : null;
    const adjustedStoredVisits = Math.max(0, Number(c.total_appointments || 0) - noShowCount);
    const visitCount = Math.max(adjustedStoredVisits, realPastVisits.length);
    const avgReturnDays = calculateIndividualCadenceDays(realPastVisits);

    // Mapeia histórico real de serviços usados pelo cliente (excluindo faltas e cancelamentos)
    const serviceUsageById = new Map();
    for (const appt of realPastVisits) {
      if (!appt.service_id) continue;
      const dt = parseValidDate(appt.scheduled_at);
      const ts = dt ? dt.getTime() : 0;
      const prev = serviceUsageById.get(appt.service_id) || { count: 0, lastTime: 0 };
      serviceUsageById.set(appt.service_id, {
        count: prev.count + 1,
        lastTime: Math.max(prev.lastTime, ts),
      });
    }

    const rawPhone = c.whatsapp || c.phone || '';
    const normalizedPhone = normalizeWhatsAppNumber(rawPhone);
    const hasValidPhone = normalizedPhone.length >= 12;

    return {
      id: c.id,
      name: String(c.name || '').trim(),
      firstName: getFirstName(c.name),
      phone: rawPhone,
      normalizedPhone,
      hasValidPhone,
      status: String(c.status || '').toLowerCase(),
      favoriteService: String(c.favorite_service || '').trim().toLowerCase(),
      lastVisitAt,
      daysSinceLastVisit,
      visitCount,
      avgReturnDays,
      serviceUsageById,
      hasFutureAppointment: custAppts.some((a) => {
        const dt = parseValidDate(a.scheduled_at);
        return dt && dt > now;
      }),
    };
  });

  const companyName = String(company?.name || '').trim();
  const bookingUrl = resolveBookingUrl(company);

  const buildClientRow = (client, insightType, extra = {}) => {
    const message = buildPersonalizedMessage({
      type: insightType,
      firstName: client.firstName,
      companyName,
      bookingUrl,
      ...extra,
    });
    return {
      id: client.id,
      name: client.name,
      firstName: client.firstName,
      phone: client.phone,
      hasValidPhone: client.hasValidPhone,
      daysSinceLastVisit: client.daysSinceLastVisit,
      visitCount: client.visitCount,
      avgReturnDays: client.avgReturnDays,
      metaText: formatVisitMeta({
        daysSinceLastVisit: client.daysSinceLastVisit,
        visitCount: client.visitCount,
        avgReturnDays: client.avgReturnDays,
        suggestedServiceName: insightType === 'unsold' ? extra.serviceName : null,
      }),
      message,
      whatsappUrl: client.hasValidPhone ? buildWhatsAppLink(client.phone, message) : null,
    };
  };

  // Controle global de deduplicação respeitando a prioridade:
  // 1. VIP sem retorno > 2. Sem visita +30d > 3. Serviços sem venda > 4. Horários com pouca demanda
  const usedClientIds = new Set();

  // ── 1. VIP sem retorno (cadência individual >= 1.15x ou fallback > 21 dias) ──
  const vipInactiveAll = enrichedCustomers
    .filter((c) => {
      if (c.status !== 'vip' || c.daysSinceLastVisit === null || c.hasFutureAppointment) return false;
      const threshold = c.avgReturnDays !== null ? Math.max(10, Math.round(c.avgReturnDays * 1.15)) : 22;
      return c.daysSinceLastVisit >= threshold;
    })
    .sort((a, b) => sortByActionability(a, b, 28));

  const vipAllIds = new Set(vipInactiveAll.map((c) => c.id));
  const vipSelected = vipInactiveAll.slice(0, maxClientsPerCard);
  vipSelected.forEach((c) => usedClientIds.add(c.id));

  // ── 2. Sem visita +30d / atrasados (cadência individual >= 1.25x ou fallback > 30 dias) ──
  const inactiveAll = enrichedCustomers
    .filter((c) => {
      if (vipAllIds.has(c.id) || c.daysSinceLastVisit === null || c.hasFutureAppointment) return false;
      const threshold = c.avgReturnDays !== null ? Math.max(14, Math.round(c.avgReturnDays * 1.25)) : 31;
      return c.daysSinceLastVisit >= threshold;
    })
    .sort((a, b) => sortByActionability(a, b, 45));

  const inactiveSelected = selectDeduplicated(inactiveAll, usedClientIds, maxClientsPerCard);
  inactiveSelected.forEach((c) => usedClientIds.add(c.id));

  // Seletor inteligente de clientes prestes a atrasar ou recém-atrasados (cadência individual ou fallback 15–45d)
  const rankReturningCandidates = ({ comparator } = {}) => {
    const sortFn = comparator || ((a, b) => sortByActionability(a, b, 25));

    // Tier 1: Clientes frequentes dentro da janela individual (0.8x–1.6x) ou fallback 15–45d
    const tier1 = enrichedCustomers
      .filter((c) => {
        if (c.hasFutureAppointment || c.daysSinceLastVisit === null) return false;
        if (c.avgReturnDays !== null) {
          const minDays = Math.max(7, Math.round(c.avgReturnDays * 0.8));
          const maxDays = Math.round(c.avgReturnDays * 1.6);
          return c.daysSinceLastVisit >= minDays && c.daysSinceLastVisit <= maxDays;
        }
        return c.visitCount >= 2 && c.daysSinceLastVisit >= 15 && c.daysSinceLastVisit <= 45;
      })
      .sort(sortFn);

    // Tier 2 (fallback): Clientes na janela ampliada (10–60d)
    const pickedIds = new Set(tier1.map((c) => c.id));
    const tier2 = enrichedCustomers
      .filter(
        (c) =>
          !pickedIds.has(c.id) &&
          !c.hasFutureAppointment &&
          c.daysSinceLastVisit !== null &&
          c.daysSinceLastVisit >= 10 &&
          c.daysSinceLastVisit <= 60
      )
      .sort(sortFn);

    const combined = [...tier1, ...tier2];
    const combinedIds = new Set(combined.map((c) => c.id));

    // Tier 3 (fallback final para bases novas): Clientes reais com telefone válido
    const tier3 = enrichedCustomers
      .filter((c) => !combinedIds.has(c.id) && c.hasValidPhone)
      .sort(sortFn);

    return [...combined, ...tier3];
  };

  // ── 3. Serviços ativos reais sem agendamento no mês atual ──
  const thisMonthStart = startOfMonth(now);
  const thisMonthEnd = endOfMonth(now);
  const thisMonthAppts = realAppointments.filter((a) => {
    const d = parseValidDate(a.scheduled_at);
    return d && d >= thisMonthStart && d <= thisMonthEnd;
  });
  const soldServiceIds = new Set(thisMonthAppts.map((a) => a.service_id).filter(Boolean));
  const unsoldServices = realServices.filter((s) => !soldServiceIds.has(s.id));

  let unsoldSelected = [];
  let unsoldTotalMatches = 0;
  if (unsoldServices.length > 0) {
    const matchByClientId = new Map();
    for (const c of enrichedCustomers) {
      matchByClientId.set(c.id, pickBestUnsoldServiceForClient(c, unsoldServices));
    }

    const unsoldCandidates = rankReturningCandidates({
      comparator: (a, b) => {
        const affA = matchByClientId.get(a.id)?.affinityScore || 0;
        const affB = matchByClientId.get(b.id)?.affinityScore || 0;
        if (affB !== affA) return affB - affA;
        return sortByActionability(a, b, 25);
      },
    });

    unsoldTotalMatches = unsoldCandidates.length;
    unsoldSelected = selectDeduplicated(unsoldCandidates, usedClientIds, maxClientsPerCard).map((client) => ({
      client,
      matchedService: matchByClientId.get(client.id)?.service || unsoldServices[0],
    }));
    unsoldSelected.forEach(({ client }) => usedClientIds.add(client.id));
  }

  // ── 4. Horários com pouca demanda (< 2 agendamentos reais no mês passado; fallback: últimos 30 dias) ──
  const prevMonthStart = startOfMonth(subMonths(now, 1));
  const prevMonthEnd = endOfMonth(subMonths(now, 1));
  let demandAppts = realAppointments.filter((a) => {
    const d = parseValidDate(a.scheduled_at);
    return d && d >= prevMonthStart && d <= prevMonthEnd;
  });
  let demandPeriodLabel = 'no mês passado';

  if (demandAppts.length === 0) {
    const last30Start = subDays(now, 30);
    demandAppts = realAppointments.filter((a) => {
      const d = parseValidDate(a.scheduled_at);
      return d && d >= last30Start && d <= now;
    });
    demandPeriodLabel = 'nos últimos 30 dias';
  }

  const hourCounts = {};
  for (const a of demandAppts) {
    const d = parseValidDate(a.scheduled_at);
    if (!d) continue;
    const h = d.getHours();
    if (h >= 7 && h <= 22) {
      hourCounts[h] = (hourCounts[h] || 0) + 1;
    }
  }
  const weakHours = Object.entries(hourCounts)
    .filter(([, count]) => count < 2)
    .sort(([ha], [hb]) => Number(ha) - Number(hb))
    .map(([h]) => `${String(h).padStart(2, '0')}:00`);

  let weakHoursSelected = [];
  let weakHoursTotalMatches = 0;
  if (weakHours.length > 0) {
    const weakHoursCandidates = rankReturningCandidates();
    weakHoursTotalMatches = weakHoursCandidates.length;
    weakHoursSelected = selectDeduplicated(weakHoursCandidates, usedClientIds, maxClientsPerCard);
    weakHoursSelected.forEach((c) => usedClientIds.add(c.id));
  }

  // Monta a lista final de insights na mesma ordem de prioridade
  const insights = [];

  if (vipInactiveAll.length > 0) {
    const clients = vipSelected.map((c) => buildClientRow(c, 'vip'));
    insights.push({
      id: 'vip',
      kind: 'vip',
      priority: 'alta',
      title: `${vipInactiveAll.length} ${vipInactiveAll.length === 1 ? 'cliente VIP com retorno atrasado' : 'clientes VIP com retorno atrasado'}`,
      description: 'Clientes mais valiosos acima do próprio ciclo de retorno (ou +21 dias). Envie um convite direto.',
      count: vipInactiveAll.length,
      totalMatches: vipInactiveAll.length,
      clients,
      sampleMessage: clients[0]?.message || buildPersonalizedMessage({ type: 'vip', firstName: 'João', companyName, bookingUrl }),
    });
  }

  if (inactiveAll.length > 0) {
    const clients = inactiveSelected.map((c) => buildClientRow(c, 'inactive'));
    insights.push({
      id: 'inactive',
      kind: 'inactive',
      priority: 'alta',
      title: `${inactiveAll.length} ${inactiveAll.length === 1 ? 'cliente com retorno atrasado' : 'clientes com retorno atrasado'}`,
      description: 'Clientes acima da própria frequência de visitas (ou +30 dias sem retorno). Um toque rápido costuma reativar.',
      count: inactiveAll.length,
      totalMatches: inactiveAll.length,
      clients,
      sampleMessage: clients[0]?.message || buildPersonalizedMessage({ type: 'inactive', firstName: 'Carlos', companyName, bookingUrl }),
    });
  }

  if (unsoldServices.length > 0) {
    const clients = unsoldSelected.map(({ client, matchedService }) =>
      buildClientRow(client, 'unsold', { serviceName: matchedService?.name || unsoldServices[0]?.name || 'serviço especial' })
    );
    insights.push({
      id: 'unsold',
      kind: 'unsold',
      priority: 'media',
      title: `${unsoldServices.length} ${unsoldServices.length === 1 ? 'serviço ativo sem agendamento' : 'serviços ativos sem agendamento'} este mês`,
      description: `Sem saída no mês atual: ${unsoldServices.slice(0, 3).map((s) => s.name).join(', ')}. Cada cliente abaixo recebe o serviço mais alinhado ao seu histórico.`,
      count: unsoldServices.length,
      totalMatches: unsoldTotalMatches,
      clients,
      sampleMessage:
        clients[0]?.message ||
        buildPersonalizedMessage({
          type: 'unsold',
          firstName: 'Rafael',
          companyName,
          bookingUrl,
          serviceName: unsoldServices[0]?.name || 'serviço especial',
        }),
    });
  }

  if (weakHours.length > 0) {
    const weakHoursLabel = weakHours.slice(0, 2).join(' e ');
    const clients = weakHoursSelected.map((c) => buildClientRow(c, 'weak_hours', { weakHoursLabel }));
    insights.push({
      id: 'weak_hours',
      kind: 'weak_hours',
      priority: 'media',
      title: `Horários com pouca demanda: ${weakHours.slice(0, 3).join(', ')}`,
      description: `Menos de 2 agendamentos reais ${demandPeriodLabel}. Convide clientes próximos do ciclo de retorno.`,
      count: weakHours.length,
      totalMatches: weakHoursTotalMatches,
      clients,
      sampleMessage:
        clients[0]?.message ||
        buildPersonalizedMessage({ type: 'weak_hours', firstName: 'Lucas', companyName, bookingUrl, weakHoursLabel }),
    });
  }

  return {
    insights,
    stats: {
      realCustomersCount: realCustomers.length,
      realServicesCount: (Array.isArray(services) ? services : []).filter((s) => s.is_active !== false && s.active !== false).length,
      activeServicesCount: (Array.isArray(services) ? services : []).filter((s) => s.is_active !== false && s.active !== false).length,
      realAppointmentsCount: realAppointments.length,
      filteredOutCustomers: Math.max(0, (customers?.length || 0) - realCustomers.length),
      filteredOutServices: Math.max(0, (services?.length || 0) - realServices.length),
    },
  };
}
