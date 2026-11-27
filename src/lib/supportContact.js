// Centraliza o contato oficial de suporte do O CORTE (WhatsApp e E-mail).
// Lê a variável de ambiente VITE_SUPPORT_WHATSAPP via src/lib/env.js quando configurada.

import { getEnv } from '@/lib/env';

const DEFAULT_SUPPORT_WHATSAPP = '5511999999999';

function sanitizePhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits || digits.length < 10) return DEFAULT_SUPPORT_WHATSAPP;
  if (digits.length <= 11 && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export const SUPPORT_WHATSAPP_NUMBER = sanitizePhoneDigits(
  getEnv('VITE_SUPPORT_WHATSAPP') || DEFAULT_SUPPORT_WHATSAPP
);

export const SUPPORT_EMAIL = 'suporte@ocorte.app';

/**
 * Monta URL segura de WhatsApp (https://wa.me/...) para o suporte oficial do O CORTE.
 */
export function buildSupportWhatsAppUrl(message = '') {
  const text = String(message || '').trim();
  const base = `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
