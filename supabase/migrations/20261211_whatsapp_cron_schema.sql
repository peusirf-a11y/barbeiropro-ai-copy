-- O CORTE: schema faltante do cron de lembretes WhatsApp (2026-12-11)
-- Causa raiz do HTTP 500 em /api/cron/whatsapp-reminders: o handler
-- (src/server/whatsappAutomation.js) consulta companies.whatsapp_settings,
-- appointments.unit_id/completed_at/review_token e a tabela
-- whatsapp_messages, que nao existiam no Supabase de producao.
-- Migration apenas aditiva e idempotente: nao apaga nem altera dados.
-- Aplicada no Supabase de producao em 2026-12-11.

alter table public.companies
  add column if not exists whatsapp_settings jsonb not null default '{}'::jsonb;

alter table public.appointments
  add column if not exists unit_id text,
  add column if not exists completed_at timestamptz,
  add column if not exists review_token text;

create table if not exists public.whatsapp_messages (
  id text primary key default gen_random_uuid()::text,
  company_id text,
  unit_id text,
  customer_id text,
  customer_name text,
  appointment_id text,
  phone text,
  type text,
  message_text text,
  status text,
  error_message text,
  idempotency_key text,
  provider text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_messages_idempotency_idx
  on public.whatsapp_messages (idempotency_key);
create index if not exists whatsapp_messages_appointment_type_idx
  on public.whatsapp_messages (appointment_id, type);
create index if not exists whatsapp_messages_company_created_idx
  on public.whatsapp_messages (company_id, created_at desc);

alter table public.whatsapp_messages enable row level security;

drop policy if exists whatsapp_messages_authenticated_all on public.whatsapp_messages;
create policy whatsapp_messages_authenticated_all
  on public.whatsapp_messages
  for all
  to authenticated
  using (true)
  with check (true);
