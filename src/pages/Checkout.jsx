import { useEffect, useRef, useState } from 'react';
import { markPendingRegistration, trackMetaEvent } from '@/lib/metaPixel';
import { Link } from 'react-router-dom';
import Logo from '@/components/Logo';
import { CheckCircle, ArrowLeft, Shield, Star, Zap, Lock, Rocket } from 'lucide-react';
import CardPaymentFormAsaas from '@/components/booking/CardPaymentFormAsaas';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { base44 } from '@/api/base44Client';

// Oferta de lançamento: Plano Master por R$ 79,90/mês nos primeiros 3 meses, depois R$ 119,00/mês, com 7 dias grátis.
const LAUNCH_PROMO = {
  code: 'lancamento',
  price: 79.90,
  priceFormatted: '79,90',
  regularPrice: 119.00,
  regularPriceFormatted: '119,00',
  durationMonths: 3,
  plan: 'master',
  planName: 'Master',
};

function formatCurrencyBRL(val) {
  const num = Number(val || 0);
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: num % 1 !== 0 ? 2 : 2,
    maximumFractionDigits: 2,
  });
}

function isPromoDisabledInUrl() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const promoParam = (params.get('promo') || '').toLowerCase();
  return promoParam === 'none' || promoParam === 'off';
}

function getInitialLaunchModeActive() {
  if (typeof window === 'undefined') return true;
  try {
    const direct = localStorage.getItem('ocorte_landing_mode');
    if (direct === 'default') return false;
    if (direct === 'launch') return true;
    const rawFlags = localStorage.getItem('barberpass_local_feature_flags');
    if (rawFlags) {
      const flags = JSON.parse(rawFlags);
      const match = Array.isArray(flags) && flags.find((f) => f && f.key === 'landing_mode');
      if (match) return Boolean(match.enabled);
    }
  } catch (_) {}
  return true;
}

function getPromoFromUrl() {
  if (typeof window === 'undefined') return LAUNCH_PROMO;
  const params = new URLSearchParams(window.location.search);
  const promoParam = (params.get('promo') || '').toLowerCase();
  const planoParam = (params.get('plano') || params.get('plan') || '').toLowerCase();
  if (promoParam === 'none' || promoParam === 'off') return null;
  if (promoParam === LAUNCH_PROMO.code) return LAUNCH_PROMO;
  if (!planoParam || planoParam === 'master' || planoParam === 'pro') return LAUNCH_PROMO;
  return null;
}

function getReferralFromUrlOrStorage() {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const refParam = (params.get('ref') || '').trim().toUpperCase();
    if (refParam) {
      localStorage.setItem('ocorte_referred_by', refParam);
      return refParam;
    }
    return (localStorage.getItem('ocorte_referred_by') || '').trim().toUpperCase();
  } catch (_) {
    return '';
  }
}

function planKeyFromName(name, slug = '') {
  const n = `${String(name || '')} ${String(slug || '')}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (n.includes('classic') || n.includes('starter') || n.includes('basico')) return 'classico';
  if (n.includes('master') || n.includes('pro')) return 'master';
  if (n.includes('exclusiv') || n.includes('enterprise') || n.includes('premium')) return 'exclusivo';
  return 'master';
}

const PLAN_DESC = {
  classico: 'Para barbearias que estão começando',
  master: 'Para barbearias em crescimento',
  exclusivo: 'Para redes e franquias: R$ 249/mês (matriz) + R$ 90/mês por filial adicional',
};

const STATIC_FEATURE_COPY = {
  classico: [
    '1 barbeiro cadastrado',
    'Agendamentos online ilimitados',
    'Link público e exclusivo (/agendar/:slug)',
    'Recebimento via PIX e cartões (Asaas)',
    'Painel financeiro com fechamento de caixa',
    'Lembretes automáticos no WhatsApp',
    'Cadastro e histórico de clientes',
  ],
  master: [
    'Barbeiros e profissionais ilimitados',
    'Agendamentos online ilimitados',
    'CRM de retenção inteligente (IA anti-churn)',
    'Clientes VIP e clubes de assinatura recorrente',
    'Cálculo e conciliação automática de comissões',
    'Automação de mensagens e pós-atendimento',
    'Relatórios avançados de faturamento e ticket médio',
    'Suporte prioritário humanizado no WhatsApp',
  ],
  exclusivo: ['Unidade Matriz (R$ 249/mês)', '+ R$ 90,00/mês por filial extra', 'Profissionais e filiais ilimitadas', 'Tudo do Master', 'White-label total', 'Onboarding dedicado'],
};

const PLANS_FALLBACK = [
  { id: 'classico', key: 'classico', slug: 'classico', name: 'Clássico', price: 69.00, desc: PLAN_DESC.classico, features: STATIC_FEATURE_COPY.classico },
  { id: 'master', key: 'master', slug: 'master', name: 'Master', price: 119.00, desc: PLAN_DESC.master, features: STATIC_FEATURE_COPY.master, highlight: true },
  { id: 'exclusivo', key: 'exclusivo', slug: 'exclusivo', name: 'Matriz / Exclusivo', price: 249.00, desc: PLAN_DESC.exclusivo, features: STATIC_FEATURE_COPY.exclusivo },
];

function mapDbPlansToUi(dbPlans) {
  if (!Array.isArray(dbPlans) || dbPlans.length === 0) return PLANS_FALLBACK;
  return dbPlans.map(p => {
    const key = planKeyFromName(p.name, p.slug);
    const defaultPrice = key === 'master' ? 119.00 : key === 'classico' ? 69.00 : 249.00;
    return {
      id: p.id || key,
      key,
      slug: p.slug || key,
      name: key === 'master' ? 'Master' : (p.name || 'Master'),
      price: Number(p.price_monthly || p.price) || defaultPrice,
      desc: p.description || PLAN_DESC[key] || '',
      features: key === 'classico'
        ? STATIC_FEATURE_COPY.classico
        : key === 'master'
        ? STATIC_FEATURE_COPY.master
        : (Array.isArray(p.features) && p.features.length > 0
            ? p.features.map(f => String(f).replace(/_/g, ' '))
            : (STATIC_FEATURE_COPY[key] || STATIC_FEATURE_COPY.master)),
      highlight: key === 'master' || Boolean(p.is_recommended),
    };
  });
}

function getInitialPlan() {
  if (typeof window === 'undefined') return 'master';
  const params = new URLSearchParams(window.location.search);
  if (params.get('promo') === LAUNCH_PROMO.code) return LAUNCH_PROMO.plan;
  const p = (params.get('plano') || params.get('plan') || '').toLowerCase();
  if (p === 'starter' || p === 'classico') return 'classico';
  if (p === 'enterprise' || p === 'exclusivo') return 'exclusivo';
  if (p === 'pro' || p === 'master') return 'master';
  return 'master';
}

// Máscara dinâmica que se adapta tanto para CPF (11 dígitos) quanto para CNPJ (14 dígitos)
function maskCpfCnpj(value) {
  const d = String(value || '').replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export default function Checkout() {
  const [selectedPlan, setSelectedPlan] = useState(getInitialPlan());
  const [startedWithLaunch] = useState(() => Boolean(getPromoFromUrl()));
  const [promoDisabled] = useState(() => isPromoDisabledInUrl());
  const [launchModeActive, setLaunchModeActive] = useState(() => getInitialLaunchModeActive());
  const [referredBy] = useState(getReferralFromUrlOrStorage());
  const { plans: dbPlans, isLoading: loadingPlans } = usePublicPlans();
  const PLANS = mapDbPlansToUi(dbPlans);
  const [form, setForm] = useState({
    business_name: '',
    owner_name: '',
    email: '',
    phone: '',
    cpf_cnpj: '',
  });
  const [error, setError] = useState('');
  const initiateCheckoutFiredRef = useRef(false);
  const [stage, setStage] = useState('form'); // 'form' = dados cadastrais | 'method' = cartão de crédito

  // Sincroniza o estado da oferta de lançamento com a fonte única de verdade (`landing_mode`)
  useEffect(() => {
    let mounted = true;
    base44.functions
      .invoke('getLandingMode', {})
      .then((res) => {
        if (mounted && (res?.data?.mode === 'default' || res?.data?.mode === 'launch')) {
          setLaunchModeActive(res.data.mode === 'launch');
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const isMasterSelected = selectedPlan === 'master' || selectedPlan === 'pro';
  const promo = !promoDisabled && launchModeActive && isMasterSelected ? LAUNCH_PROMO : null;
  const isLaunch = Boolean(promo) && isMasterSelected;
  const masterPlan = PLANS.find(p => p.key === 'master') || PLANS_FALLBACK[1];
  const plan = isLaunch
    ? {
        ...masterPlan,
        key: 'master',
        name: 'Master',
        price: Number(masterPlan.price) > 0 ? Number(masterPlan.price) : LAUNCH_PROMO.regularPrice,
      }
    : (PLANS.find(p => p.key === selectedPlan) || masterPlan);

  const effectivePrice = isLaunch ? LAUNCH_PROMO.price : plan.price;
  const regularMasterPrice = isLaunch ? LAUNCH_PROMO.regularPrice : plan.price;

  const validate = () => {
    if (!form.business_name.trim()) return 'Informe o nome da barbearia';
    if (!form.owner_name.trim()) return 'Informe o nome do responsável';
    if (!form.email.trim() || !form.email.includes('@')) return 'Informe um email válido';
    if (!form.phone.trim()) return 'Informe o WhatsApp';
    const cleanDoc = form.cpf_cnpj.replace(/\D/g, '');
    if (cleanDoc.length !== 11 && cleanDoc.length !== 14) {
      return 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.';
    }
    return null;
  };

  const handleContinue = (e) => {
    e?.preventDefault();
    setError('');
    const err = validate();
    if (err) {
      setError(err);
      return;
    }
    // InitiateCheckout: início do fluxo, com o valor real do plano selecionado.
    if (!initiateCheckoutFiredRef.current) {
      initiateCheckoutFiredRef.current = true;
      trackMetaEvent('InitiateCheckout', {
        value: effectivePrice,
        currency: 'BRL',
        content_name: isLaunch ? 'Master' : plan.name,
        content_ids: [isLaunch ? 'master' : (plan.slug || plan.key)],
        content_type: 'product',
        num_items: 1,
      });
    }
    setStage('method');
  };

  // Processamento exclusivo com Cartão de Crédito e Bloqueio Rigoroso de Segurança
  const handleCardSubmit = async (card) => {
    setError('');
    const cleanCpfCnpj = form.cpf_cnpj.replace(/\D/g, '');

    const cleanCardDigits = String(card.number || '').replace(/\D/g, '');
    const targetPlanSlug = isLaunch ? 'master' : (plan.slug || plan.key || 'master');
    const targetPlanName = isLaunch ? 'Master' : (plan.name || 'Master');

    const checkoutData = {
      business_name: form.business_name.trim(),
      owner_name: form.owner_name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      cnpj: cleanCpfCnpj,
      plan: targetPlanSlug,
      plan_id: plan.id || targetPlanSlug,
      plan_name: targetPlanName,
      payment_method: 'card',
      card_last_digits: cleanCardDigits.slice(-4),
      card_brand: card.brand || undefined,
      ...(referredBy ? { referred_by: referredBy } : {}),
    };
    try {
      localStorage.setItem('barberpass_checkout_data', JSON.stringify(checkoutData));
      localStorage.setItem('barberpass_auth_email', form.email.trim().toLowerCase());
    } catch (_) {}

    const payload = {
      customer: {
        name: form.owner_name.trim(),
        email: form.email.trim().toLowerCase(),
        cpfCnpj: cleanCpfCnpj,
        phone: form.phone.trim(),
      },
      plan: {
        id: plan.id || targetPlanSlug,
        slug: targetPlanSlug,
        name: targetPlanName,
        value: effectivePrice,
        regular_value: regularMasterPrice,
        ...(isLaunch
          ? {
              promo_months: LAUNCH_PROMO.durationMonths,
              duration: LAUNCH_PROMO.durationMonths,
            }
          : {}),
      },
      creditCard: {
        holderName: card.holderName,
        number: card.number,
        expiryMonth: card.expiryMonth,
        expiryYear: card.expiryYear,
        ccv: card.ccv,
        brand: card.brand,
      },
      creditCardHolderInfo: {
        name: card.holderName || form.owner_name.trim(),
        email: card.email || form.email.trim().toLowerCase(),
        cpfCnpj: card.cpfCnpj ? card.cpfCnpj.replace(/\D/g, '') : cleanCpfCnpj,
        postalCode: card.postalCode ? card.postalCode.replace(/\D/g, '') : '01310100',
        addressNumber: card.addressNumber || '100',
        phone: card.phone ? card.phone.replace(/\D/g, '') : form.phone.trim(),
      },
      business_name: form.business_name.trim(),
      owner_name: form.owner_name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      cpf_cnpj: cleanCpfCnpj,
      plan_id: plan.id || targetPlanSlug,
      plan_slug: targetPlanSlug,
      plan_name: targetPlanName,
      value: effectivePrice,
      regular_value: regularMasterPrice,
      promo: isLaunch ? LAUNCH_PROMO.code : undefined,
      promo_months: isLaunch ? LAUNCH_PROMO.durationMonths : undefined,
      duration: isLaunch ? LAUNCH_PROMO.durationMonths : undefined,
      referred_by: referredBy || undefined,
    };

    console.info('[Checkout] Submetendo ao endpoint real do Asaas /api/subscribe...');

    // 🔒 Chamada HTTP REAL ao endpoint backend
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    // 🔒 NUNCA avança se a resposta não for status 200 do Asaas
    if (!res.ok || !data.success) {
      const errorMsg = data?.error || data?.message || 'Cartão não autorizado ou dados inválidos no Asaas.';
      console.error('[Checkout] Erro retornado pela API Asaas:', errorMsg);
      setError(errorMsg);
      throw new Error(errorMsg);
    }

    try {
      const enrichedCheckout = {
        ...checkoutData,
        company_id: data.company_id,
        asaas_customer_id: data.asaas_customer_id || data.customer_id,
        asaas_subscription_id: data.asaas_subscription_id || data.subscription_id,
        card_last_digits: data.card_last_digits || cleanCardDigits.slice(-4),
        card_brand: data.card_brand || card.brand || 'CARTAO',
        referral_code: data.referral_code || undefined,
        referred_by: data.referred_by || referredBy || undefined,
        trial_ends_at: data.trial_ends_at,
      };
      localStorage.setItem('barberpass_checkout_data', JSON.stringify(enrichedCheckout));
    } catch (_) {}

    const queryParams = new URLSearchParams({
      email: form.email.trim().toLowerCase(),
      plano: targetPlanSlug,
      business: form.business_name.trim(),
      owner: form.owner_name.trim(),
      phone: form.phone.trim(),
      cnpj: cleanCpfCnpj,
      ...(referredBy ? { ref: referredBy } : {}),
    }).toString();

    // CompleteRegistration só após a confirmação de POST /api/subscribe:
    // registra o evento pendente (sem dados pessoais) para disparar na
    // página de sucesso, já com a URL limpa. O trial gratuito de 7 dias
    // não gera Subscribe nem Purchase.
    markPendingRegistration({
      value: effectivePrice,
      currency: 'BRL',
      content_name: targetPlanName,
      content_ids: [targetPlanSlug],
    });

    // Somente com cartão validado e assinatura confirmada, redireciona para a tela final de acesso
    window.location.href = data?.url || `/checkout/sucesso?${queryParams}`;
  };

  return (
    <div className="min-h-screen bg-[#F8F7F3] dark:bg-[#050816] font-inter transition-colors">
      {/* Top bar */}
      <header className="bg-white dark:bg-[#0B1121] border-b border-black/5 dark:border-white/10 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          <Link to="/landing">
            <Logo size={32} />
          </Link>
          <Link to="/landing" className="text-xs text-gray-500 dark:text-slate-400 hover:text-[#2563EB] dark:hover:text-blue-400 flex items-center gap-1 cursor-pointer">
            <ArrowLeft className="w-3 h-3" /> Voltar
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-12 pb-32 lg:pb-12">
        <div className="grid lg:grid-cols-2 gap-8 lg:gap-12">
          {/* LEFT — Resumo */}
          <div className="order-2 lg:order-1">
            <div className={`inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full mb-4 ${
              isLaunch
                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-500/30'
                : 'bg-[#2563EB]/10 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-400'
            }`}>
              {isLaunch ? <Rocket className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
              {isLaunch
                ? `OFERTA DE LANÇAMENTO ATIVA · R$ ${LAUNCH_PROMO.priceFormatted}/mês`
                : '7 dias grátis · Cancele quando quiser'}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-[#0F172A] dark:text-white leading-tight mb-3">
              {isLaunch ? 'Garanta sua condição de lançamento' : 'Comece a usar O CORTE hoje'}
            </h1>
            <p className="text-gray-500 dark:text-slate-400 mb-8">
              {isLaunch ? (
                <>
                  Plano <strong className="text-[#0F172A] dark:text-white">Master</strong> com condição especial: <strong className="text-[#0F172A] dark:text-white">R$ {LAUNCH_PROMO.priceFormatted}/mês nos primeiros {LAUNCH_PROMO.durationMonths} meses</strong>. Depois, R$ {LAUNCH_PROMO.regularPriceFormatted}/mês. Experimente com <strong className="text-[#0F172A] dark:text-white">7 dias grátis</strong>.
                </>
              ) : (
                <>Cadastre sua barbearia, escolha o plano e ganhe <strong className="text-[#0F172A] dark:text-white">7 dias grátis</strong>. A primeira fatura só será debitada em 7 dias.</>
              )}
            </p>

            {/* Resumo do plano */}
            <div className={`bg-white dark:bg-[#0B1121] rounded-2xl border p-5 mb-5 shadow-card ${
              isLaunch ? 'border-amber-300 dark:border-amber-500/40 ring-2 ring-amber-200 dark:ring-amber-500/20' : 'border-black/8 dark:border-white/10'
            }`}>
              {isLaunch && (
                <div className="flex items-center gap-2 mb-3 -mt-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-500/30">
                    <Rocket className="w-3 h-3" /> Oferta de lançamento ativa
                  </span>
                </div>
              )}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="text-xs text-gray-400 dark:text-slate-400 font-semibold uppercase tracking-wide">Plano selecionado</div>
                  <div className="text-xl font-black text-[#0F172A] dark:text-white">O CORTE · {isLaunch ? 'Master' : plan.name}</div>
                </div>
                <div className="text-right">
                  {isLaunch && (
                    <div className="text-xs text-gray-400 dark:text-slate-500 line-through">R$ {LAUNCH_PROMO.regularPriceFormatted}/mês</div>
                  )}
                  <div className="text-2xl font-black text-[#0F172A] dark:text-white">
                    {loadingPlans && !isLaunch ? '—' : `R$ ${formatCurrencyBRL(effectivePrice)}`}
                  </div>
                  <div className="text-xs text-gray-400 dark:text-slate-400">/mês</div>
                </div>
              </div>
              <div className="border-t border-black/5 dark:border-white/10 pt-3 space-y-2">
                {plan.features.slice(0, 4).map(f => (
                  <div key={f} className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-300">
                    <CheckCircle className="w-4 h-4 text-[#2563EB] dark:text-blue-400 flex-shrink-0" />
                    {f}
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-black/5 dark:border-white/10 flex items-center justify-between text-sm">
                <span className="text-gray-500 dark:text-slate-400 font-medium">Cobrança hoje (Trial de 7 dias)</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">R$ 0,00</span>
              </div>
              <div className="text-xs text-gray-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                {isLaunch
                  ? `Você não será cobrado nos primeiros 7 dias. Após o período gratuito: R$ ${LAUNCH_PROMO.priceFormatted}/mês nos primeiros ${LAUNCH_PROMO.durationMonths} meses. Depois, R$ ${LAUNCH_PROMO.regularPriceFormatted}/mês.`
                  : `Você não será cobrado nos primeiros 7 dias. Após 7 dias grátis: R$ ${formatCurrencyBRL(plan.price)}/mês.`}
              </div>
            </div>

            {/* Garantias */}
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div className="bg-white dark:bg-[#0B1121] rounded-xl border border-black/8 dark:border-white/10 p-3 text-center">
                <Shield className="w-5 h-5 text-[#2563EB] dark:text-blue-400 mx-auto mb-1" />
                <div className="text-[11px] font-semibold text-gray-700 dark:text-slate-200">Validação segura</div>
              </div>
              <div className="bg-white dark:bg-[#0B1121] rounded-xl border border-black/8 dark:border-white/10 p-3 text-center">
                <Star className="w-5 h-5 text-[#2563EB] dark:text-blue-400 mx-auto mb-1" />
                <div className="text-[11px] font-semibold text-gray-700 dark:text-slate-200">7 dias grátis</div>
              </div>
              <div className="bg-white dark:bg-[#0B1121] rounded-xl border border-black/8 dark:border-white/10 p-3 text-center">
                <Lock className="w-5 h-5 text-[#2563EB] dark:text-blue-400 mx-auto mb-1" />
                <div className="text-[11px] font-semibold text-gray-700 dark:text-slate-200">Cancele quando quiser</div>
              </div>
            </div>

            <p className="text-xs text-gray-400 dark:text-slate-400 leading-relaxed">
              Processamento seguro no cartão de crédito via Asaas. 7 dias grátis com cancelamento a qualquer momento direto no painel, sem multas e sem burocracia.
            </p>
          </div>

          {/* RIGHT — Form */}
          <div className="order-1 lg:order-2">
            <div className="bg-white dark:bg-[#0B1121] rounded-2xl border border-black/8 dark:border-white/10 p-5 sm:p-7 shadow-card">
              {/* Plan picker */}
              {!(startedWithLaunch && launchModeActive) && (
                <div className="mb-6">
                  <div className="text-xs font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-3">Escolha seu plano</div>
                  <div className="grid grid-cols-3 gap-2">
                    {PLANS.map(p => {
                      const isMasterPromoCard = p.key === 'master' && launchModeActive && !promoDisabled;
                      const pickerPrice = isMasterPromoCard ? LAUNCH_PROMO.price : p.price;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => setSelectedPlan(p.key)}
                          className={`relative text-center px-2 py-3 rounded-xl border-2 transition-all cursor-pointer ${
                            selectedPlan === p.key
                              ? 'border-[#2563EB] bg-[#2563EB]/5 dark:bg-blue-500/15'
                              : 'border-black/8 dark:border-white/10 hover:border-black/20 dark:hover:border-white/25'
                          }`}
                        >
                          {p.highlight && (
                            <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-[#2563EB] text-white text-[9px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap">
                              RECOMENDADO
                            </span>
                          )}
                          <div className="text-xs font-bold text-[#0F172A] dark:text-white">{p.name}</div>
                          <div className="text-base font-black text-[#0F172A] dark:text-white mt-0.5">
                            {loadingPlans && !isMasterPromoCard ? '—' : `R$ ${formatCurrencyBRL(pickerPrice)}`}
                          </div>
                          <div className="text-[10px] text-gray-400 dark:text-slate-400">/mês</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Banner de promoção de lançamento */}
              {isLaunch && (
                <div className="mb-6 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-500/15 dark:to-amber-500/5 border border-amber-300 dark:border-amber-500/30 p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-200/70 dark:bg-amber-500/25 border border-amber-300 dark:border-amber-500/40 flex items-center justify-center flex-shrink-0">
                      <Rocket className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        OFERTA DE LANÇAMENTO ATIVA
                      </div>
                      <div className="text-sm text-amber-900 dark:text-amber-100 mt-0.5 leading-snug">
                        Plano <strong>Master</strong> com condição especial: <strong>R$ {LAUNCH_PROMO.priceFormatted}/mês nos primeiros {LAUNCH_PROMO.durationMonths} meses</strong>. Depois, R$ {LAUNCH_PROMO.regularPriceFormatted}/mês. Experimente com 7 dias grátis.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ETAPA 1: SEUS DADOS */}
              {stage === 'form' && (
                <form onSubmit={handleContinue} className="space-y-3.5">
                  <div className="text-xs font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-2">Seus dados</div>

                  <Field
                    label="Nome da barbearia"
                    value={form.business_name}
                    onChange={v => setForm(f => ({ ...f, business_name: v }))}
                    placeholder="Ex: Barbearia do João"
                  />
                  <Field
                    label="Nome do responsável"
                    value={form.owner_name}
                    onChange={v => setForm(f => ({ ...f, owner_name: v }))}
                    placeholder="Seu nome completo"
                  />
                  <Field
                    label="Email"
                    type="email"
                    value={form.email}
                    onChange={v => setForm(f => ({ ...f, email: v }))}
                    placeholder="voce@suabarbearia.com"
                  />
                  <Field
                    label="WhatsApp"
                    value={form.phone}
                    onChange={v => setForm(f => ({ ...f, phone: v }))}
                    placeholder="(11) 99999-9999"
                  />
                  <Field
                    label="CPF ou CNPJ"
                    value={form.cpf_cnpj}
                    onChange={v => setForm(f => ({ ...f, cpf_cnpj: maskCpfCnpj(v) }))}
                    placeholder="000.000.000-00 ou 00.000.000/0000-00"
                    helpText="Aceitamos CPF, MEI ou CNPJ. Profissionais autônomos podem se cadastrar com CPF."
                  />

                  {error && (
                    <div className="bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg font-medium">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-bold py-3.5 rounded-xl text-sm transition-all shadow-brand active:scale-[0.99] cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Continuar para o pagamento</span>
                  </button>

                  <p className="text-[11px] text-gray-400 dark:text-slate-400 text-center leading-relaxed">
                    Você não será cobrado nos primeiros 7 dias. Cancele a qualquer momento.<br />
                    Ao continuar, você concorda com os{' '}
                    <Link to="/termos-de-uso" className="underline hover:text-[#2563EB] dark:hover:text-blue-400">Termos de Uso</Link>
                    {' '}e a{' '}
                    <Link to="/politica-de-privacidade" className="underline hover:text-[#2563EB] dark:hover:text-blue-400">Política de Privacidade</Link>.
                  </p>
                </form>
              )}

              {/* ETAPA 2: COMO DESEJA PAGAR? (EXCLUSIVO CARTÃO DE CRÉDITO) */}
              {stage === 'method' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => { setStage('form'); setError(''); }}
                    className="flex items-center gap-1 text-xs text-gray-500 dark:text-slate-400 hover:text-[#2563EB] dark:hover:text-blue-400 cursor-pointer font-medium"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Editar meus dados
                  </button>

                  <div
                    data-testid="checkout-signup-summary"
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
                  >
                    <div>
                      <span className="text-gray-500 dark:text-slate-400 block font-medium">Nome da barbearia</span>
                      <span className="text-[#0F172A] dark:text-white font-bold">{form.business_name || '—'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-slate-400 block font-medium">E-mail de acesso</span>
                      <span className="text-[#0F172A] dark:text-white font-bold break-all">{form.email || '—'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-slate-400 block font-medium">Responsável</span>
                      <span className="text-[#0F172A] dark:text-white font-semibold">{form.owner_name || '—'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-slate-400 block font-medium">CPF/CNPJ · WhatsApp</span>
                      <span className="text-[#0F172A] dark:text-white font-semibold">{form.cpf_cnpj || '—'} · {form.phone || '—'}</span>
                    </div>
                  </div>

                  <div className="border-b border-black/5 dark:border-white/10 pb-2">
                    <div className="text-xs font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">Como deseja pagar?</div>
                    <h2 className="text-base font-black text-[#0F172A] dark:text-white">Cartão de Crédito</h2>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Você não será cobrado nos primeiros 7 dias. Cancele quando quiser. A primeira fatura só será debitada após os 7 dias de avaliação gratuita.
                    </p>
                  </div>

                  {error && (
                    <div className="bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs p-3.5 rounded-xl font-medium">
                      {error}
                    </div>
                  )}

                  <CardPaymentFormAsaas
                    primaryColor="#2563EB"
                    amountLabel={
                      isLaunch
                        ? `Iniciar 7 dias grátis — depois R$ ${LAUNCH_PROMO.priceFormatted}/mês nos primeiros ${LAUNCH_PROMO.durationMonths} meses`
                        : `Iniciar 7 dias grátis — depois R$ ${formatCurrencyBRL(plan.price)}/mês`
                    }
                    defaultName={form.owner_name}
                    defaultEmail={form.email}
                    defaultPhone={form.phone}
                    defaultCpf={form.cpf_cnpj}
                    onSubmit={handleCardSubmit}
                  />

                  <p className="text-[11px] text-gray-400 dark:text-slate-400 text-center leading-relaxed">
                    Você não será cobrado nos primeiros 7 dias. Período de avaliação gratuita de 7 dias.<br />
                    Ao continuar, você concorda com os{' '}
                    <Link to="/termos-de-uso" className="underline hover:text-[#2563EB] dark:hover:text-blue-400">Termos de Uso</Link>
                    {' '}e a{' '}
                    <Link to="/politica-de-privacidade" className="underline hover:text-[#2563EB] dark:hover:text-blue-400">Política de Privacidade</Link>.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = 'text', helpText }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1326] text-[#0F172A] dark:text-white border border-black/10 dark:border-white/10 rounded-lg placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
      />
      {helpText && <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">{helpText}</p>}
    </div>
  );
}
