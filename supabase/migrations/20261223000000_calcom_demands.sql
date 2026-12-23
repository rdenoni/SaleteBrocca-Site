-- Painel Administrativo — Demandas e Agendamentos Cal.com
-- Regras:
--   * RLS ligado em todas as tabelas.
--   * Apenas administradores (private.is_admin) e o servidor (service_role) leem ou alteram.
--   * calcom_bookings armazena sincronizações da API v2, webhooks do Cal.com e demandas manuais,
--     preservando triagem interna, responsável, prioridade, observações e vínculo com o CRM (leads).

create table if not exists public.calcom_bookings (
  id uuid primary key default gen_random_uuid(),
  booking_uid text not null unique check (btrim(booking_uid) <> ''),
  cal_booking_id bigint,
  event_type_id bigint,
  event_type_slug text not null default '',
  event_title text not null default '',
  cal_status text not null default 'accepted' check (btrim(cal_status) <> ''),
  triage_status text not null default 'nova' check (triage_status in ('nova', 'em_triagem', 'confirmada', 'atendida', 'cancelada', 'no_show')),
  priority text not null default 'normal' check (priority in ('normal', 'alta', 'urgente')),
  start_time timestamptz not null,
  end_time timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes >= 0),
  attendee_name text not null default '',
  attendee_email text not null default '',
  attendee_phone text not null default '',
  attendee_timezone text not null default 'America/Sao_Paulo',
  organizer_name text not null default '',
  organizer_email text not null default '',
  location text not null default '',
  meeting_url text not null default '',
  assigned_to text not null default '',
  internal_notes text not null default '',
  cancellation_reason text not null default '',
  rescheduled_from_uid text,
  responses jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  lead_id uuid references public.leads (id) on delete set null,
  source text not null default 'calcom_api' check (source in ('calcom_api', 'calcom_webhook', 'manual')),
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.calcom_bookings is
  'Agendamentos e demandas do Cal.com sincronizados por API v2/webhook e administrados no painel ADM.';

create index if not exists calcom_bookings_start_time_idx on public.calcom_bookings (start_time desc);
create index if not exists calcom_bookings_triage_idx on public.calcom_bookings (triage_status, start_time desc);
create index if not exists calcom_bookings_email_idx on public.calcom_bookings (lower(attendee_email));
create index if not exists calcom_bookings_lead_idx on public.calcom_bookings (lead_id);

create trigger calcom_bookings_touch_updated_at
  before update on public.calcom_bookings
  for each row execute function private.touch_updated_at();

alter table public.calcom_bookings enable row level security;

create policy "admin gerencia agendamentos calcom"
  on public.calcom_bookings for all
  to authenticated
  using (private.is_admin((select auth.uid())))
  with check (private.is_admin((select auth.uid())));

create table if not exists public.calcom_webhook_events (
  id bigint generated always as identity primary key,
  booking_uid text not null default '',
  trigger_event text not null check (btrim(trigger_event) <> ''),
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);

comment on table public.calcom_webhook_events is
  'Auditoria de eventos recebidos via webhook do Cal.com (/api/calcom/webhook).';

create index if not exists calcom_webhook_events_received_idx on public.calcom_webhook_events (received_at desc);
create index if not exists calcom_webhook_events_uid_idx on public.calcom_webhook_events (booking_uid);

alter table public.calcom_webhook_events enable row level security;

create policy "admin le webhooks calcom"
  on public.calcom_webhook_events for select
  to authenticated
  using (private.is_admin((select auth.uid())));

revoke all on public.calcom_bookings, public.calcom_webhook_events from anon;
revoke all on public.calcom_bookings, public.calcom_webhook_events from authenticated;

grant select, insert, update, delete on public.calcom_bookings to authenticated;
grant select on public.calcom_webhook_events to authenticated;
grant select, insert, update, delete on public.calcom_bookings, public.calcom_webhook_events to service_role;
