/**
 * metaPixel.js — Meta Pixel do O CORTE (medição e remarketing).
 *
 * Regras:
 * - O script só é carregado e inicializado após o consentimento da
 *   categoria "marketing" do banner de cookies existente
 *   (localStorage "ocorte_cookie_consent", accepted_categories).
 *   Sem consentimento, ou com recusa, nenhum evento é enviado.
 * - Eventos só disparam em rotas de aquisição (landing, lançamento,
 *   cadastro/checkout e parceiros). Nunca em /agendar/*, /app/*,
 *   /master/* ou qualquer outra rota.
 * - Nenhum dado pessoal (nome, e-mail, telefone ou documento) é
 *   enviado nos parâmetros dos eventos.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export const META_PIXEL_ID = '1707147764091225';

// Mesma chave usada por src/lib/cookieConsent.js.
const CONSENT_STORAGE_KEY = 'ocorte_cookie_consent';
const PENDING_REGISTRATION_KEY = 'ocorte_meta_registration_pending';
const PENDING_REGISTRATION_TTL_MS = 30 * 60 * 1000;

const MARKETING_ROUTES = new Set([
  '/landing',
  '/lancamento',
  '/cadastro',
  '/register',
  '/checkout',
  '/checkout/sucesso',
  '/parceiro',
  '/parceiros',
]);

let initialized = false;
let consentRevoked = false;
let lastPageViewPath = null;
// Eventos ocorridos antes do consentimento na mesma rota (ex.: seção de
// preços já visível). Só são enviados se o visitante aceitar o marketing
// ainda nesta rota; nada é enviado em caso de recusa.
const pendingEvents = new Map();

function normalizePathname(pathname) {
  if (!pathname) return '';
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

export function isMarketingRoute(pathname) {
  return MARKETING_ROUTES.has(normalizePathname(pathname));
}

export function hasMarketingConsent() {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return false;
    const state = JSON.parse(raw);
    if (state?.expires_at && new Date(state.expires_at) < new Date()) return false;
    return (
      Array.isArray(state?.accepted_categories) &&
      state.accepted_categories.includes('marketing')
    );
  } catch {
    return false;
  }
}

function ensurePixelInitialized() {
  if (initialized) return true;
  if (typeof window === 'undefined') return false;
  // Código base padrão do Meta Pixel.
  !function (f, b, e, v, n, t, s) {
    if (f.fbq) return;
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = !0;
    n.version = '2.0';
    n.queue = [];
    t = b.createElement(e);
    t.async = !0;
    t.src = v;
    s = b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t, s);
  }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
  window.fbq('init', META_PIXEL_ID);
  initialized = true;
  consentRevoked = false;
  return true;
}

function prunePendingEvents(currentPathname) {
  for (const [eventName, pending] of pendingEvents) {
    if (pending.pathname !== currentPathname) pendingEvents.delete(eventName);
  }
}

/**
 * Dispara um evento padrão do Meta, se houver consentimento de marketing
 * e a rota atual for de aquisição. Retorna true se o evento foi enviado.
 */
export function trackMetaEvent(eventName, params = {}, options = {}) {
  if (typeof window === 'undefined') return false;
  const pathname = normalizePathname(window.location.pathname);
  if (!isMarketingRoute(pathname)) return false;
  // A URL de sucesso pode conter dados pessoais na query; nada dispara
  // antes de a página removê-la (ver CheckoutSuccess.jsx).
  if (pathname === '/checkout/sucesso' && window.location.search) return false;
  if (!hasMarketingConsent()) {
    if (options.queueUntilConsent !== false) {
      pendingEvents.set(eventName, { pathname, params });
    }
    return false;
  }
  if (!ensurePixelInitialized()) return false;
  if (consentRevoked) {
    window.fbq('consent', 'grant');
    consentRevoked = false;
  }
  window.fbq('track', eventName, params);
  pendingEvents.delete(eventName);
  return true;
}

/**
 * PageView uma vez por visualização de rota de aquisição. Se ainda não
 * houver consentimento, não marca a rota como vista: ao aceitar o
 * marketing, o PageView da rota atual é disparado em syncMetaPixelConsent.
 */
export function trackMetaPageView(pathnameArg, options = {}) {
  if (typeof window === 'undefined') return false;
  const pathname = normalizePathname(pathnameArg || window.location.pathname);
  prunePendingEvents(pathname);
  if (!isMarketingRoute(pathname)) {
    lastPageViewPath = null;
    return false;
  }
  if (pathname === '/checkout/sucesso' && !options.afterUrlSanitized) {
    // CheckoutSuccess chama de novo após remover a query com dados pessoais.
    return false;
  }
  if (pathname === '/checkout/sucesso' && window.location.search) return false;
  if (lastPageViewPath === pathname) return false;
  if (!hasMarketingConsent()) return false;
  if (!ensurePixelInitialized()) return false;
  if (consentRevoked) {
    window.fbq('consent', 'grant');
    consentRevoked = false;
  }
  window.fbq('track', 'PageView');
  lastPageViewPath = pathname;
  return true;
}

/**
 * Chamado pelo gerenciador de consentimento (cookieConsent.js) ao aplicar
 * a escolha do visitante e na inicialização com consentimento já salvo.
 */
export function syncMetaPixelConsent(marketingGranted) {
  if (typeof window === 'undefined') return;
  if (!marketingGranted) {
    lastPageViewPath = null;
    if (initialized && window.fbq && !consentRevoked) {
      window.fbq('consent', 'revoke');
      consentRevoked = true;
    }
    return;
  }
  if (!hasMarketingConsent()) return;
  const pathname = normalizePathname(window.location.pathname);
  if (!isMarketingRoute(pathname)) return;
  if (pathname === '/checkout/sucesso') {
    // Só após a query ser removida; CheckoutSuccess também chama isto.
    if (!window.location.search) {
      trackMetaPageView(pathname, { afterUrlSanitized: true });
      flushPendingRegistration();
    }
    return;
  }
  trackMetaPageView(pathname);
  for (const [eventName, pending] of [...pendingEvents]) {
    if (pending.pathname === pathname) {
      trackMetaEvent(eventName, pending.params, { queueUntilConsent: false });
    }
  }
}

/**
 * Registra um cadastro confirmado (resposta de sucesso de
 * POST /api/subscribe) para disparar CompleteRegistration na página de
 * sucesso, já sem dados pessoais na URL. Sem dados pessoais: apenas
 * plano e valor.
 */
export function markPendingRegistration(params = {}) {
  try {
    const safeParams = {
      value: params.value,
      currency: params.currency || 'BRL',
      content_name: params.content_name,
      content_ids: params.content_ids,
      content_type: 'product',
      status: 'trial',
    };
    sessionStorage.setItem(
      PENDING_REGISTRATION_KEY,
      JSON.stringify({ params: safeParams, created_at: Date.now() })
    );
  } catch {
    // sessionStorage indisponível: sem registro pendente, sem evento.
  }
}

export function flushPendingRegistration() {
  if (typeof window === 'undefined') return false;
  if (normalizePathname(window.location.pathname) !== '/checkout/sucesso') return false;
  if (window.location.search) return false;
  let pending = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_REGISTRATION_KEY) || 'null');
  } catch {
    pending = null;
  }
  if (!pending?.params) return false;
  if (Date.now() - (pending.created_at || 0) > PENDING_REGISTRATION_TTL_MS) {
    try { sessionStorage.removeItem(PENDING_REGISTRATION_KEY); } catch { /* noop */ }
    return false;
  }
  const fired = trackMetaEvent('CompleteRegistration', pending.params, {
    queueUntilConsent: false,
  });
  if (fired) {
    try { sessionStorage.removeItem(PENDING_REGISTRATION_KEY); } catch { /* noop */ }
  }
  return fired;
}

/**
 * Acompanha as trocas de rota da SPA e dispara PageView nas rotas de
 * aquisição (uma vez por visualização, sem duplicar o carregamento).
 */
export function MetaPixelRouteTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackMetaPageView(pathname);
  }, [pathname]);
  return null;
}
