-- Phase: AI receptionist automations (SMS follow-up, job reminders,
-- post-service follow-up, urgent escalation, custom knowledge, repeat
-- customer ID, customer value classification).
--
-- Same idempotent/non-destructive conventions as 0001-0011: safe to re-run,
-- never drops a table or deletes a row.

do $$ begin
  create type automation_type as enum (
    'sms_follow_up', 'job_reminders', 'post_service_follow_up',
    'urgent_escalation', 'custom_knowledge', 'repeat_customer_id',
    'customer_value'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type automation_run_status as enum (
    'scheduled', 'sent', 'failed', 'skipped', 'awaiting_reply', 'resolved'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type urgent_alert_status as enum ('open', 'escalated', 'resolved');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type knowledge_entry_source as enum ('manual', 'upload');
exception when duplicate_object then null;
end $$;

-- A post-service follow-up's negative reply needs its own notification_type
-- (0008's enum has nothing that fits "customer said they weren't happy").
do $$ begin
  alter type notification_type add value if not exists 'negative_feedback';
exception when duplicate_object then null;
end $$;

-- ---------- Automations: per-business config ----------
-- One row per (business, automation type). `config` is untyped jsonb — each
-- automation's own shape is defined and validated in lib/automations.ts, not
-- in the schema, so adding a new config field never needs a migration.
create table if not exists automations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  automation_type automation_type not null,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint one_automation_per_business_type unique (business_id, automation_type)
);

alter table automations enable row level security;

drop policy if exists "members can read automations" on automations;
create policy "members can read automations"
  on automations for select
  using (is_business_member(business_id));

-- Owner-only: matches business_knowledge's sensitivity — automations change
-- what the AI says/does and when customers get messaged.
drop policy if exists "owners can manage automations" on automations;
create policy "owners can manage automations"
  on automations for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

grant select, insert, update, delete on public.automations to authenticated;
grant all on public.automations to service_role;

-- ---------- Automation activity log ----------
-- Every automation run (scheduled, sent, failed, skipped, awaiting a reply,
-- or resolved) — this IS the "activity history" the dashboard shows, and
-- also what prevents duplicate sends: each automation type uses
-- `trigger_ref` + `run_key` to mean "the one thing this type can only fire
-- once for" (e.g. job_reminders: trigger_ref = appointment id, run_key =
-- the reminder interval in minutes; sms_follow_up/post_service_follow_up:
-- trigger_ref = call/appointment id, run_key = 'default').
create table if not exists automation_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  automation_type automation_type not null,
  trigger_ref uuid,
  run_key text not null default 'default',
  customer_id uuid references customers(id) on delete set null,
  status automation_run_status not null default 'scheduled',
  outcome text,
  error text,
  scheduled_for timestamptz,
  executed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists automation_runs_business_created_idx
  on automation_runs (business_id, created_at desc);
create index if not exists automation_runs_due_idx
  on automation_runs (automation_type, status, scheduled_for);
create unique index if not exists automation_runs_dedupe_idx
  on automation_runs (business_id, automation_type, trigger_ref, run_key)
  where trigger_ref is not null;

alter table automation_runs enable row level security;

drop policy if exists "members can read automation runs" on automation_runs;
create policy "members can read automation runs"
  on automation_runs for select
  using (is_business_member(business_id));

-- Nobody writes through `authenticated` — every row is written by cron/
-- webhook handlers using the service-role key, same pattern as `calls`.
grant select on public.automation_runs to authenticated;
grant all on public.automation_runs to service_role;

-- ---------- Urgent alerts ----------
create table if not exists urgent_alerts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  call_id uuid references calls(id) on delete set null,
  customer_name text,
  customer_phone text,
  address text,
  job_type text,
  reason text,
  status urgent_alert_status not null default 'open',
  alerted_at timestamptz not null default now(),
  escalated_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists urgent_alerts_business_status_idx
  on urgent_alerts (business_id, status, created_at desc);

alter table urgent_alerts enable row level security;

drop policy if exists "members can read urgent alerts" on urgent_alerts;
create policy "members can read urgent alerts"
  on urgent_alerts for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can update urgent alerts" on urgent_alerts;
create policy "staff and owners can update urgent alerts"
  on urgent_alerts for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

-- Insert is service-role only (written from the Retell webhook), matching
-- `calls`'s pattern — `authenticated` only gets select/update.
grant select, update on public.urgent_alerts to authenticated;
grant all on public.urgent_alerts to service_role;

-- ---------- Custom knowledge entries ----------
-- Freeform instructions/FAQs/notes, additional to the structured
-- business_knowledge row — both feed the same agent-prompt assembly.
create table if not exists knowledge_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  title text not null,
  body text not null,
  source knowledge_entry_source not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists knowledge_entries_business_id_idx on knowledge_entries (business_id);

alter table knowledge_entries enable row level security;

drop policy if exists "members can read knowledge entries" on knowledge_entries;
create policy "members can read knowledge entries"
  on knowledge_entries for select
  using (is_business_member(business_id));

-- Owner-only, matching business_knowledge exactly (same prompt-sync
-- sensitivity).
drop policy if exists "owners can manage knowledge entries" on knowledge_entries;
create policy "owners can manage knowledge entries"
  on knowledge_entries for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

grant select, insert, update, delete on public.knowledge_entries to authenticated;
grant all on public.knowledge_entries to service_role;

-- ---------- Customers: SMS consent + value tier ----------
alter table customers add column if not exists sms_opt_out boolean not null default false;
alter table customers add column if not exists value_tier text not null default 'standard';
do $$ begin
  alter table customers add constraint customers_value_tier_check
    check (value_tier in ('high', 'standard', 'low'));
exception when duplicate_object then null;
end $$;
alter table customers add column if not exists value_tier_override boolean not null default false;
alter table customers add column if not exists value_tier_reason text;

-- ---------- Calls: link to the matched customer ----------
-- Previously calls and customers were only ever joined at read time by
-- matching from_number — fine for display, too fragile for automations that
-- need to act on "this call, this customer" together (follow-ups, value
-- reclassification). Set once, at call-registration time, from the same
-- findOrCreateCustomer lookup the voice webhook already does.
alter table calls add column if not exists customer_id uuid references customers(id) on delete set null;
create index if not exists calls_customer_id_idx on calls (customer_id);

-- Same reasoning for appointments — job reminders and post-service
-- follow-ups need to resolve a customer (for sms_opt_out, value tier,
-- history) without re-matching by phone every time.
alter table appointments add column if not exists customer_id uuid references customers(id) on delete set null;
create index if not exists appointments_customer_id_idx on appointments (customer_id);

-- ---------- Appointments: genuine completion status ----------
do $$ begin
  alter type appointment_status add value if not exists 'completed';
exception when duplicate_object then null;
end $$;
do $$ begin
  alter type appointment_status add value if not exists 'no_show';
exception when duplicate_object then null;
end $$;
alter table appointments add column if not exists completed_at timestamptz;
