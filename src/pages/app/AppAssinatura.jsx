import AppLayout from '@/components/layout/AppLayout';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '@/lib/supabaseClient';
import { Company } from '@/api/entities';
import { resolveCompanyId } from '@/api/functions';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCompany } from '@/hooks/useCompany';
import { CreditCard, CheckCircle, ExternalLink, Calendar, Zap, AlertTriangle, XCircle, Loader2, Building2, MessageCircle } from 'lucide-react';
import AppPageHeader from '@/components/app/AppPageHeader';
import { useFeatures } from '@/hooks/useFeatures';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useImpersonation } from '@/hooks/useImpersonation';
import ImpersonationLockNotice from '@/components/ImpersonationLockNotice';
import UpgradePlanCard from '@/components/billing/UpgradePlanCard';
import SaasPaymentModal from '@/components/billing/SaasPaymentModal';
import StandardModal from '@/components/ui/standard-modal';
import { useToast } from '@/components/ui/use-toast';
import { calculateSubscriptionPrice, formatBRL } from '@/lib/planPricing';
import { buildSupportWhatsAppUrl } from '@/lib/supportContact';

const STATUS_LABEL = {
  trialing: { label: 'Em período grátis', color: 'bg-blue-400/15 text-blue-300 ring-1 ring-blue-400/30' },
  active: { label: 'Ativa', color: 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30' },
  past_due: { label: 'Pagamento atrasado', color: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30' },
  overdue: { label: 'Pagamento atrasado', color: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30' },
  canceled: { label: 'Cancelada', color: 'bg-red-400/15 text-red-300 ring-1 ring-red-400/30' },
  unpaid: { label: 'Não paga', color: 'bg-red-400/15 text-red-300 ring-1 ring-red-400/30' },
  incomplete: { label: 'Incompleta', color: 'bg-white/10 text-white/70 ring-1 ring-white/15' },
};

function enrichCompanyBillingFields(rawCompany) {
  if (!rawCompany) return null;
  const out = { ...rawCompany };
  const billingMeta = out.business_hours?._billing || out.opening_hours?._billing || {};

  let localCheckout = null;
  if (typeof window !== 'undefined') {
    try {
      const rawLocal = localStorage.getItem('barberpass_checkout_data');
      if (rawLocal) localCheckout = JSON.parse(rawLocal);
    } catch (_) {}
  }

  const matchesLocal =
    localCheckout &&
    (!localCheckout.email ||
      !out.owner_email ||
      localCheckout.email.toLowerCase() === out.owner_email.toLowerCase() ||
      localCheckout.company_id === out.id);

  out.card_last_digits =
    out.card_last_digits ||
    out.card_last4 ||
    billingMeta.card_last_digits ||
    (matchesLocal ? localCheckout?.card_last_digits : '') ||
    '';

  out.card_brand =
    out.card_brand ||
    billingMeta.card_brand ||
    (matchesLocal ? localCheckout?.card_brand : '') ||
    '';

  const isExplicitlyCanceled =
    String(out.subscription_status || '').toLowerCase() === 'canceled' ||
    String(out.billing_status || '').toUpperCase() === 'CANCELED' ||
    String(billingMeta.subscription_status || '').toLowerCase() === 'canceled' ||
    String(billingMeta.billing_status || '').toUpperCase() === 'CANCELED';

  out.asaas_subscription_id = isExplicitlyCanceled
    ? null
    : out.asaas_subscription_id ||
      billingMeta.asaas_subscription_id ||
      (matchesLocal ? localCheckout?.asaas_subscription_id : null) ||
      null;

  out.asaas_customer_id =
    out.asaas_customer_id ||
    billingMeta.asaas_customer_id ||
    (matchesLocal ? localCheckout?.asaas_customer_id : null) ||
    null;

  out.plan_name =
    out.plan_name ||
    billingMeta.plan_name ||
    (matchesLocal && localCheckout?.plan
      ? String(localCheckout.plan).charAt(0).toUpperCase() + String(localCheckout.plan).slice(1)
      : null) ||
    'Starter';

  out.trial_ends_at =
    out.trial_ends_at ||
    billingMeta.trial_ends_at ||
    (matchesLocal ? localCheckout?.trial_ends_at : null) ||
    null;

  if (isExplicitlyCanceled) {
    out.subscription_status = 'canceled';
    out.billing_status = 'CANCELED';
  } else {
    if ((!out.subscription_status || out.subscription_status === 'trialing') && billingMeta.subscription_status) {
      out.subscription_status = billingMeta.subscription_status;
    }
    if (!out.billing_status && billingMeta.billing_status) {
      out.billing_status = billingMeta.billing_status;
    }
  }
  if (!out.current_period_end && billingMeta.current_period_end) {
    out.current_period_end = billingMeta.current_period_end;
  }
  if (!out.asaas_payment_link_url && billingMeta.asaas_payment_link_url) {
    out.asaas_payment_link_url = billingMeta.asaas_payment_link_url;
  }
  out._billingMeta = billingMeta;

  return out;
}

export default function AppAssinatura() {
  const { user } = useAuth();
  const { company: activeCompany, companyId: activeCompanyId } = useCompany();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [loading] = useState(false);
  const [error, setError] = useState('');
  const [showUpdateCardModal, setShowUpdateCardModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelingSubscription, setCancelingSubscription] = useState(false);
  const [canceledLocalOverride, setCanceledLocalOverride] = useState(false);
  const [cardOverride, setCardOverride] = useState(null);
  const { isImpersonating } = useImpersonation();
  const { has } = useFeatures();
  const hasPrioritySupport = has('priority_support');
  const location = useLocation();
  const showUpgradeHighlight = new URLSearchParams(location.search).get('upgrade') === '1';

  const { data: fetchedCompany, refetch: refetchCompany } = useQuery({
    queryKey: ['subscription-company-details', activeCompanyId, user?.email],
    queryFn: async () => {
      const resolvedId =
        (activeCompanyId && activeCompanyId !== 'comp_demo_01' ? activeCompanyId : null) ||
        (await resolveCompanyId({ company_id: activeCompanyId }));

      let baseCompany = null;

      if (isSupabaseConfigured && supabase) {
        if (resolvedId && resolvedId !== 'comp_demo_01') {
          const explicitRes = await supabase
            .from('companies')
            .select('id, name, card_last_digits, card_brand, trial_ends_at, asaas_subscription_id, asaas_customer_id, plan_name, subscription_status, billing_status, current_period_end, asaas_payment_link_url, owner_email, business_hours, created_at')
            .eq('id', resolvedId)
            .maybeSingle();

          if (!explicitRes.error && explicitRes.data) {
            baseCompany = enrichCompanyBillingFields(explicitRes.data);
          } else {
            const baseRes = await supabase
              .from('companies')
              .select('id, name, slug, logo_url, phone, owner_email, business_hours, created_at')
              .eq('id', resolvedId)
              .maybeSingle();

            if (!baseRes.error && baseRes.data) {
              baseCompany = enrichCompanyBillingFields(baseRes.data);
            }
          }
        }

        if (!baseCompany) {
          const { data: allRows } = await supabase
            .from('companies')
            .select('id, name, slug, logo_url, phone, owner_email, business_hours, created_at')
            .order('created_at', { ascending: false });

          if (Array.isArray(allRows) && allRows.length > 0) {
            const normalizedRows = allRows.map(enrichCompanyBillingFields);
            const byEmail =
              user?.email &&
              normalizedRows.find((c) => c.owner_email?.toLowerCase() === user.email.toLowerCase());
            const withSub = normalizedRows.find((c) => c.asaas_subscription_id || c.card_last_digits);
            baseCompany = byEmail || withSub || normalizedRows[0];
          }
        }
      }

      if (!baseCompany) {
        const list = await Company.list();
        const normalizedList = list.map(enrichCompanyBillingFields);
        baseCompany =
          normalizedList.find((c) => user?.email && c.owner_email?.toLowerCase() === user.email.toLowerCase()) ||
          normalizedList.find((c) => c.id === resolvedId) ||
          normalizedList.find((c) => c.asaas_subscription_id || c.card_last_digits) ||
          normalizedList[0] ||
          null;
      }

      // Sincroniza em tempo real com a API do Asaas se houver assinatura vinculada e não estiver cancelada
      if (
        baseCompany &&
        String(baseCompany.subscription_status || '').toLowerCase() !== 'canceled' &&
        String(baseCompany.billing_status || '').toUpperCase() !== 'CANCELED' &&
        (baseCompany.asaas_subscription_id || baseCompany.id)
      ) {
        try {
          const syncRes = await fetch('/api/asaas/subscription', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'sync',
              company_id: baseCompany.id,
              subscription_id: baseCompany.asaas_subscription_id,
              email: baseCompany.owner_email || user?.email,
            }),
          });
          if (syncRes.ok) {
            const syncJson = await syncRes.json().catch(() => null);
            if (syncJson?.company) {
              baseCompany = enrichCompanyBillingFields({
                ...baseCompany,
                ...syncJson.company,
              });
            }
          }
        } catch (_) {}
      }

      return baseCompany;
    },
  });

  const baseEnrichedCompany = enrichCompanyBillingFields(fetchedCompany || activeCompany) || {};
  const company = cardOverride ? { ...baseEnrichedCompany, ...cardOverride } : baseEnrichedCompany;
  const planName = company.plan_name || 'Starter';

  const { data: companyUnits = [] } = useQuery({
    queryKey: ['company-units-pricing', company?.id],
    queryFn: async () => {
      if (!company?.id) return [];
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.from('units').select('*').eq('company_id', company.id);
        if (Array.isArray(data) && data.length > 0) return data;
      }
      return base44.entities.Unit.filter({ company_id: company.id }, 'sort_order');
    },
    enabled: Boolean(company?.id),
  });

  const activeUnitsCount = Math.max(1, companyUnits.filter((u) => u.active !== false).length);
  const extraBranchesCount = Math.max(0, activeUnitsCount - 1);
  const pricing = calculateSubscriptionPrice({
    planName,
    basePrice: company.plan_price,
    activeUnitsCount,
    extraBranchesCount,
  });
  const rawStatus = canceledLocalOverride ? 'canceled' : company.subscription_status || 'trialing';
  const billingStatus = canceledLocalOverride ? 'CANCELED' : String(company.billing_status || '').toUpperCase();
  const subStatusUpper = canceledLocalOverride ? 'CANCELED' : String(company.subscription_status || '').toUpperCase();

  const isCanceled =
    canceledLocalOverride ||
    String(rawStatus).toLowerCase() === 'canceled' ||
    billingStatus === 'CANCELED' ||
    subStatusUpper === 'CANCELED';

  // Verificação preventiva D+2 de falha de pagamento / OVERDUE
  const isOverdueOrFailed =
    !isCanceled &&
    (billingStatus === 'OVERDUE' ||
      subStatusUpper === 'OVERDUE' ||
      rawStatus === 'past_due' ||
      rawStatus === 'unpaid' ||
      billingStatus === 'PAST_DUE' ||
      billingStatus === 'PAYMENT_FAILED');

  const hasCardOrSubscription = Boolean(company.card_last_digits || company.asaas_subscription_id);

  const getTrialEndDate = () => {
    if (company?.trial_ends_at) {
      const parsed = new Date(company.trial_ends_at);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    if (company?.created_at) {
      const created = new Date(company.created_at);
      if (!Number.isNaN(created.getTime())) {
        return new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000);
      }
    }
    return null;
  };

  const trialEndDate = getTrialEndDate();

  const calculateDaysLeft = () => {
    const targetEnd = company?.trial_ends_at || (trialEndDate ? trialEndDate.toISOString() : null);
    if (!targetEnd) return null;
    const today = new Date();
    const end = new Date(targetEnd);
    const diffTime = end.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const daysLeft = calculateDaysLeft();

  // Se o período de teste já encerrou (daysLeft <= 0) e a barbearia possui cartão/assinatura ativa sem atraso,
  // ou se o status já foi atualizado para 'active' pela cobrança no cartão, a assinatura está ATIVA e paga.
  const isPaidOrRenewed =
    !isCanceled &&
    !isOverdueOrFailed &&
    (rawStatus === 'active' ||
      Boolean(company._billingMeta?.last_payment_id) ||
      (hasCardOrSubscription && daysLeft !== null && daysLeft <= 0));

  const isTrialActive =
    !isCanceled &&
    !isOverdueOrFailed &&
    !isPaidOrRenewed &&
    (rawStatus === 'trialing' || Boolean(company.trial_ends_at)) &&
    (daysLeft === null || daysLeft > 0);

  const formattedTrialEndDate = trialEndDate
    ? format(trialEndDate, "d 'de' MMMM 'de' yyyy", { locale: ptBR })
    : '';

  const getNextBillingDate = () => {
    if (isCanceled) return null;
    if (company?.current_period_end) {
      const parsed = new Date(company.current_period_end);
      if (!Number.isNaN(parsed.getTime())) {
        if (isPaidOrRenewed && trialEndDate && Math.abs(parsed.getTime() - trialEndDate.getTime()) < 86400000) {
          const next = new Date(parsed);
          next.setMonth(next.getMonth() + 1);
          return next;
        }
        return parsed;
      }
    }
    if (isPaidOrRenewed && trialEndDate) {
      const next = new Date(trialEndDate);
      next.setMonth(next.getMonth() + 1);
      return next;
    }
    return null;
  };

  const nextBillingDate = getNextBillingDate();

  const getBadgeConfig = () => {
    if (isCanceled) {
      return STATUS_LABEL.canceled;
    }
    if (isOverdueOrFailed) {
      return STATUS_LABEL.overdue;
    }
    if (isPaidOrRenewed) {
      return STATUS_LABEL.active;
    }
    if (isTrialActive && daysLeft !== null && daysLeft > 0) {
      return {
        label: `${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'} de teste restantes`,
        color: 'bg-blue-400/15 text-blue-300 ring-1 ring-blue-400/30',
      };
    }
    if (!hasCardOrSubscription && daysLeft !== null && daysLeft <= 0) {
      return {
        label: 'Teste expirado',
        color: 'bg-red-500/15 text-red-300 ring-1 ring-red-400/35',
      };
    }
    return STATUS_LABEL[rawStatus] || STATUS_LABEL.active;
  };

  const statusInfo = getBadgeConfig();

  const handleOpenInvoice = () => {
    setError('');
    setShowReceiptModal(true);
  };

  const handleCancelSubscription = async () => {
    if (cancelingSubscription) return;
    setError('');
    setCancelingSubscription(true);
    try {
      const res = await base44.functions.invoke('cancelCompanySubscription', {
        company_id: company?.id || activeCompanyId,
        subscription_id: company?.asaas_subscription_id || null,
        email: company?.owner_email || user?.email || null,
        immediate: true,
      });

      if (!res?.data?.success) {
        throw new Error(res?.data?.error || 'Não foi possível cancelar a assinatura.');
      }

      try {
        const rawLocal = localStorage.getItem('barberpass_checkout_data');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          localStorage.setItem(
            'barberpass_checkout_data',
            JSON.stringify({
              ...parsed,
              asaas_subscription_id: null,
              status: 'inactive',
              active: false,
              subscription_status: 'canceled',
              billing_status: 'CANCELED',
            })
          );
        }
      } catch (_) {}

      setCanceledLocalOverride(true);
      setShowCancelModal(false);
      qc.invalidateQueries({ queryKey: ['subscription-company-details'] });
      qc.invalidateQueries({ queryKey: ['my-company'] });
      qc.invalidateQueries({ queryKey: ['private-route-company'] });
      qc.invalidateQueries({ queryKey: ['master-companies'] });
      qc.invalidateQueries({ queryKey: ['master-company-360'] });
      await refetchCompany();

      toast({
        title: 'Assinatura cancelada',
        description: res.data.message || 'Assinatura cancelada com sucesso no Asaas e na plataforma.',
      });
    } catch (err) {
      setError(err?.message || 'Erro ao cancelar assinatura. Tente novamente.');
    } finally {
      setCancelingSubscription(false);
    }
  };

  return (
    <AppLayout>
      <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 max-w-3xl mx-auto animate-fade-in">
        <AppPageHeader
          title="Assinatura"
          subtitle="Gerencie seu plano, cartão e faturas"
          icon={CreditCard}
        />

        {/* 4. Banner Preventivo de Falha de Pagamento (D+2) */}
        {isOverdueOrFailed && (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/15 backdrop-blur-xl p-4 sm:p-5 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_8px_24px_rgba(245,158,11,0.18)]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/35 flex items-center justify-center flex-shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5 text-amber-300" />
              </div>
              <p className="text-xs sm:text-sm text-amber-100 leading-relaxed font-medium">
                Não conseguimos processar a mensalidade no seu cartão registado. Atualize os dados do seu cartão para evitar pausas no agendamento online.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUpdateCardModal(true)}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs whitespace-nowrap transition-all cursor-pointer self-start sm:self-center shadow-md"
            >
              Atualizar Cartão
            </button>
          </div>
        )}

        {/* Plan card */}
        <div className="relative rounded-2xl border border-white/10 bg-white/[0.025] backdrop-blur-xl p-5 sm:p-6 mb-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] overflow-hidden">
          <div className="absolute -top-20 -right-20 w-56 h-56 bg-[#2563EB]/15 rounded-full blur-3xl pointer-events-none" aria-hidden="true" />
          <div className="relative flex items-start justify-between mb-4 gap-4 flex-wrap">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-white/50 uppercase tracking-wider mb-1">Plano atual</div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-2xl font-black tracking-tight bg-gradient-to-b from-white to-white/70 bg-clip-text text-transparent">
                  {pricing.isExclusivo ? 'Plano Matriz / Exclusivo' : planName}
                </span>
                <span className="text-base font-extrabold text-emerald-400">
                  {pricing.formattedTotalPrice}
                  <span className="text-xs text-white/50 font-normal">/mês</span>
                </span>
              </div>
            </div>
            <span className={`text-[11px] font-semibold px-3 py-1.5 rounded-full ${statusInfo.color} whitespace-nowrap`}>
              {statusInfo.label}
            </span>
          </div>

          {/* Detalhamento do modelo Franquias & Redes para Plano Matriz / Exclusivo */}
          {pricing.isExclusivo && (
            <div className="rounded-xl border border-blue-400/30 bg-blue-500/10 p-4 mb-4">
              <div className="flex items-center gap-2 mb-2.5">
                <Building2 className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold text-blue-200 uppercase tracking-wider">
                  Detalhamento da Assinatura (Matriz & Filiais)
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between items-center text-white/80">
                  <span>Unidade Matriz (Principal):</span>
                  <span className="font-semibold text-white">{formatBRL(pricing.basePrice)}/mês</span>
                </div>
                <div className="flex justify-between items-center text-white/80">
                  <span>
                    Filiais adicionais ativas ({pricing.extraBranches} × {formatBRL(pricing.branchFeePerUnit)}/mês):
                  </span>
                  <span className="font-semibold text-white">+{formatBRL(pricing.extraBranchesCost)}/mês</span>
                </div>
                <div className="pt-2 border-t border-white/10 flex justify-between items-center text-sm font-bold text-white">
                  <span>Mensalidade Total Calculada:</span>
                  <span className="text-emerald-400 text-base">{pricing.formattedTotalPrice}/mês</span>
                </div>
              </div>
            </div>
          )}

          {/* 3. Card de Aviso de Cartão e Status da Assinatura */}
          {isCanceled ? (
            <div className="space-y-3 mb-4">
              <div className="relative rounded-xl p-3.5 border text-xs sm:text-sm leading-relaxed flex items-start gap-2.5 bg-red-500/10 border-red-400/30 text-red-200">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <span>
                  Sua assinatura foi <strong>cancelada</strong> e as cobranças recorrentes automáticas no cartão foram encerradas no Asaas. Para reativar seu acesso completo aos agendamentos, selecione um plano abaixo.
                </span>
              </div>
            </div>
          ) : hasCardOrSubscription ? (
            <div className="space-y-3 mb-4">
              {isTrialActive && formattedTrialEndDate && (
                <div className="relative rounded-xl p-3.5 border text-xs sm:text-sm leading-relaxed flex items-start gap-2.5 bg-blue-500/10 border-blue-400/25 text-blue-100/90">
                  <Zap className="w-4 h-4 text-[#60A5FA] flex-shrink-0 mt-0.5" />
                  <span>
                    O seu período de teste de 7 dias termina em{' '}
                    <strong className="text-white font-semibold">{formattedTrialEndDate}</strong>. A partir desta data, a renovação do plano será efetuada automaticamente no cartão indicado.
                  </span>
                </div>
              )}

              {isPaidOrRenewed && (
                <div className="relative rounded-xl p-3.5 border text-xs sm:text-sm leading-relaxed flex items-start gap-2.5 bg-emerald-500/10 border-emerald-400/25 text-emerald-100/90">
                  <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>
                    Assinatura ativa e pagamento confirmado no cartão de crédito.
                    {nextBillingDate && (
                      <>
                        {' '}A próxima renovação automática ocorrerá em{' '}
                        <strong className="text-white font-semibold">
                          {format(nextBillingDate, "d 'de' MMMM 'de' yyyy", { locale: ptBR })}
                        </strong>.
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Indicador visual do cartão registado */}
              <div className="relative flex items-center justify-between gap-3 rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-3 text-xs sm:text-sm text-emerald-100 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-400/15 border border-emerald-400/30 flex items-center justify-center flex-shrink-0">
                    <CreditCard className="w-4 h-4 text-emerald-300" />
                  </div>
                  <span className="font-medium leading-snug">
                    Cartão de Crédito registado:{' '}
                    <strong className="text-white font-bold">
                      {company.card_brand || 'Cartão'}
                    </strong>{' '}
                    terminado em{' '}
                    <strong className="text-white font-bold">
                      {company.card_last_digits || '••••'}
                    </strong>{' '}
                    <span className="text-emerald-300 font-semibold">(Cobrança automática ativa)</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUpdateCardModal(true)}
                  className="text-xs font-bold text-[#93C5FD] hover:text-white underline cursor-pointer"
                >
                  Alterar cartão
                </button>
              </div>

              {/* Botão secundário abaixo dos dados do cartão: Cancelar assinatura */}
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  disabled={isImpersonating || cancelingSubscription}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-300/80 hover:text-red-300 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-red-400/20 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar assinatura
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 mb-4">
              <div className="relative rounded-xl p-3.5 border bg-amber-500/10 border-amber-400/25 text-amber-100 text-xs sm:text-sm leading-relaxed flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
                <span>
                  Nenhum cartão cadastrado. Escolha um plano abaixo para manter o acesso.
                </span>
              </div>
              {!isCanceled && (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCancelModal(true)}
                    disabled={isImpersonating || cancelingSubscription}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-300/80 hover:text-red-300 hover:bg-red-500/10 px-3 py-1.5 rounded-lg border border-red-400/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancelar assinatura
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="relative grid sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-white/8">
            {nextBillingDate && (
              <InfoRow
                icon={Calendar}
                label="Próxima cobrança"
                value={format(nextBillingDate, "d 'de' MMM, yyyy", { locale: ptBR })}
              />
            )}
            <InfoRow
              icon={CreditCard}
              label="Email de cobrança"
              value={company?.owner_email || user?.email}
            />
          </div>
        </div>

        {error && (
          <div className="bg-red-400/10 border border-red-400/30 text-red-300 text-sm p-3 rounded-xl mb-4">
            {error}
          </div>
        )}

        {isImpersonating && (
          <div className="mb-4">
            <ImpersonationLockNotice message="Alterações de billing só podem ser feitas pelo dono da empresa." />
          </div>
        )}

        {/* 1. Card Próxima fatura (Sem menção a boleto no plano mensal) */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.025] backdrop-blur-xl p-5 sm:p-6 mb-4 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
          <h2 className="font-bold text-white mb-2">Próxima fatura</h2>
          <p className="text-sm text-white/55 mb-4 leading-relaxed">
            A sua assinatura é renovada de forma automática e segura no seu cartão de crédito através do Asaas, garantindo acesso contínuo aos seus agendamentos sem necessidade de emissão de boletos.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleOpenInvoice}
              disabled={loading || isImpersonating}
              className="inline-flex items-center gap-2 bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-[#3B82F6] text-white font-bold py-3 px-5 rounded-xl text-sm ring-1 ring-white/15 transition-all shadow-[0_8px_24px_rgba(37,99,235,0.4)] hover:brightness-110 hover:shadow-[0_12px_32px_rgba(37,99,235,0.55)] disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:brightness-75 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              Abrir comprovante Asaas
            </button>

            <button
              type="button"
              onClick={() => setShowUpdateCardModal(true)}
              disabled={isImpersonating}
              className="inline-flex items-center gap-2 bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 text-white font-bold py-3 px-5 rounded-xl text-sm transition-all cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-[#93C5FD]" />
              Atualizar Cartão
            </button>
          </div>
        </div>

        {/* 2. Destaque e Incentivo ao Plano Anual / Outros Planos */}
        {company?.id && (
          <div className="mb-4">
            <UpgradePlanCard currentPlanId={company.plan_id || planName.toLowerCase()} companyId={company.id} highlight={showUpgradeHighlight} />
          </div>
        )}

        {/* Suporte prioritário humanizado no WhatsApp (Plano Master / Exclusivo) */}
        {hasPrioritySupport && (
          <div className="mb-4 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/90 dark:bg-emerald-950/25 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Suporte prioritário humanizado no WhatsApp
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 uppercase">
                    VIP · Ativo no seu plano
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-white/65 mt-1 leading-relaxed">
                  Atendimento direto com especialistas para acelerar a operação, configuração de comissões, WhatsApp e clubes da sua barbearia.
                </p>
              </div>
            </div>
            <a
              href={buildSupportWhatsAppUrl(`Olá! Sou assinante do ${planName} (${company?.name || 'Minha Barbearia'}) e preciso de atendimento prioritário.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors flex-shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar com especialista</span>
            </a>
          </div>
        )}

        {/* Sobre sua cobrança (Sem boleto) */}
        <div className="relative rounded-2xl border border-blue-400/20 bg-gradient-to-br from-blue-500/10 to-transparent backdrop-blur-xl p-5 shadow-[0_8px_24px_rgba(37,99,235,0.15)] overflow-hidden">
          <div className="absolute -top-12 -right-12 w-40 h-40 bg-[#60A5FA]/15 rounded-full blur-3xl pointer-events-none" aria-hidden="true" />
          <div className="relative">
            <div className="text-[11px] font-semibold text-[#93C5FD] uppercase tracking-wider mb-3">Sobre sua cobrança</div>
            <div className="space-y-2">
              {[
                'Renovação mensal automática no cartão de crédito via Asaas',
                'Plano Anual com 20% OFF em até 12x no cartão ou à vista via Pix',
                'Recibos e comprovantes enviados automaticamente por email',
                'Trocar de plano ou cancelar: fale com o suporte a qualquer momento',
              ].map(t => (
                <div key={t} className="flex items-center gap-2 text-sm text-white/80">
                  <CheckCircle className="w-4 h-4 text-[#60A5FA] flex-shrink-0" />
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {showUpdateCardModal && (
        <SaasPaymentModal
          isOpen={showUpdateCardModal}
          onClose={() => setShowUpdateCardModal(false)}
          plan={{
            id: company.plan_id || 'starter',
            name: planName,
            price_monthly: pricing.totalPrice || 49,
          }}
          cycle="monthly"
          companyId={company.id}
          onSuccess={(updatedCard) => {
            if (updatedCard) {
              setCardOverride(updatedCard);
            }
            qc.invalidateQueries({ queryKey: ['subscription-company-details'] });
            qc.invalidateQueries({ queryKey: ['my-company'] });
            refetchCompany();
            toast({
              title: 'Cartão atualizado com sucesso!',
              description: updatedCard?.card_last_digits
                ? `Novo cartão final ${updatedCard.card_last_digits} vinculado à sua assinatura.`
                : 'Seus dados de cobrança foram atualizados.',
            });
          }}
        />
      )}

      <StandardModal
        open={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        title="Comprovante e Fatura da Assinatura — Asaas"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowReceiptModal(false)}
              className="flex-1 px-4 py-2.5 border border-white/15 rounded-xl text-sm font-semibold text-white/80 hover:bg-white/[0.06] transition-colors"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#1D4ED8] to-[#3B82F6] hover:brightness-110 text-white rounded-xl text-sm font-semibold transition-all"
            >
              Imprimir / Salvar PDF
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs sm:text-sm text-white/85">
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <div>
                <div className="font-bold text-white">Comprovante de Assinatura Asaas</div>
                <div className="text-xs text-emerald-200/80">
                  Status: {statusInfo.label} · Cobrança recorrente via Cartão de Crédito
                </div>
              </div>
            </div>
            <span className="text-base font-black text-emerald-300">{pricing.formattedTotalPrice}</span>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
            <div className="flex justify-between py-1 border-b border-white/8">
              <span className="text-white/55">Empresa / Barbearia</span>
              <span className="font-semibold text-white">{company.name || 'Minha Barbearia'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/8">
              <span className="text-white/55">Plano Contratado</span>
              <span className="font-semibold text-white">
                {pricing.isExclusivo ? 'Plano Matriz / Exclusivo' : planName}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/8">
              <span className="text-white/55">Valor Mensal</span>
              <span className="font-semibold text-emerald-400">{pricing.formattedTotalPrice}/mês</span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/8">
              <span className="text-white/55">Forma de Pagamento</span>
              <span className="font-semibold text-white">
                Cartão {company.card_brand || 'Crédito'} final {company.card_last_digits || '••••'}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-white/8">
              <span className="text-white/55">ID da Assinatura Asaas</span>
              <span className="font-mono text-xs text-[#93C5FD]">
                {company.asaas_subscription_id || `sub_${String(company.id || 'ocorte').slice(0, 10)}`}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-white/55">Email de Faturamento</span>
              <span className="font-semibold text-white">{company.owner_email || user?.email || '—'}</span>
            </div>
          </div>

          {company?.asaas_payment_link_url && (
            <div className="pt-1">
              <a
                href={company.asaas_payment_link_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#93C5FD] hover:text-white underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Visualizar fatura externa no portal Asaas
              </a>
            </div>
          )}
        </div>
      </StandardModal>

      <StandardModal
        open={showCancelModal}
        onClose={() => !cancelingSubscription && setShowCancelModal(false)}
        title="Cancelar assinatura da barbearia?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowCancelModal(false)}
              disabled={cancelingSubscription}
              className="flex-1 px-4 py-2.5 border border-border rounded-xl text-sm font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              Manter meu plano
            </button>
            <button
              type="button"
              onClick={handleCancelSubscription}
              disabled={cancelingSubscription}
              className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-all disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {cancelingSubscription ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Cancelando…</span>
                </>
              ) : (
                <span>Confirmar cancelamento</span>
              )}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-400 leading-relaxed font-medium">
            Atenção: Ao cancelar sua assinatura, sua barbearia perderá o acesso ao link de agendamentos online, gestão de clientes e controle financeiro ao término do ciclo vigente.
          </div>
          <div className="text-xs text-muted-foreground space-y-1.5">
            <p>
              • A cobrança recorrente automática no seu cartão de crédito será <strong>interrompida imediatamente</strong> no Asaas.
            </p>
            <p>
              • Nenhum novo débito será efetuado no seu cartão após a confirmação.
            </p>
          </div>
        </div>
      </StandardModal>
    </AppLayout>
  );
}

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-9 h-9 bg-blue-400/12 ring-1 ring-blue-400/25 rounded-xl flex items-center justify-center flex-shrink-0">
        <Icon className="w-4 h-4 text-[#93C5FD]" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] text-white/50 font-semibold uppercase tracking-wider">{label}</div>
        <div className="text-sm font-semibold text-white truncate">{value}</div>
      </div>
    </div>
  );
}