-- Phase: Phone Connections (Twilio + Retell AI). Three new tables, same
-- idempotent/non-destructive conventions as 0001/0002/0003.
--
-- Architecture note: each business owns at most one Twilio number and one
-- Retell agent for now (one phone_connections row, one retell_agents row,
-- both unique on business_id) — matches the one-calendar-per-business shape
-- already used for calendar_connections. Multiple numbers per business can
-- come later by dropping the uniqueness constraint; nothing here forecloses
-- that.

do $$ begin
  create type phone_connection_status as enum ('pending', 'connecting', 'connected', 'error', 'disconnected');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type retell_agent_status as enum ('draft', 'active', 'error');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type call_direction as enum ('inbound', 'outbound');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type call_status as enum (
    'registered', 'ringing', 'in_progress', 'completed', 'failed',
    'no_answer', 'busy', 'canceled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type call_outcome as enum (
    'booked', 'message_taken', 'transferred', 'emergency', 'spam', 'no_action', 'unknown'
  );
exception when duplicate_object then null;
end $$;

-- One row per business's Twilio number. `status = 'pending'` means no number
-- has been purchased/assigned yet (the normal starting state for every
-- business right now, since Twilio stays on Trial until there's real
-- customer demand) — this is a placeholder row the dashboard can read from
-- day one, not evidence a number exists.
create table if not exists phone_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  twilio_phone_number_sid text,
  phone_number text,
  status phone_connection_status not null default 'pending',
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_phone_connection_per_business unique (business_id)
);

-- One row per business's Retell receptionist agent. `config` is a snapshot
-- of what we told Retell to configure (greeting, hours, escalation, voice) so
-- the dashboard can show current config without a live Retell round-trip,
-- and so we can detect drift later.
create table if not exists retell_agents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  retell_agent_id text,
  retell_llm_id text,
  voice_id text,
  status retell_agent_status not null default 'draft',
  last_error text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_retell_agent_per_business unique (business_id)
);

-- One row per call. Written by the Twilio/Retell webhook handlers (service
-- role), read by the dashboard (business members). `call_analysis` keeps
-- Retell's raw analysis payload (jsonb) alongside our own derived `outcome`
-- enum so nothing Retell sends is lost even before we've built real outcome
-- classification.
create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  phone_connection_id uuid references phone_connections(id) on delete set null,
  retell_agent_id uuid references retell_agents(id) on delete set null,
  twilio_call_sid text,
  retell_call_id text,
  direction call_direction not null default 'inbound',
  from_number text,
  to_number text,
  status call_status not null default 'registered',
  outcome call_outcome not null default 'unknown',
  transcript text,
  summary text,
  call_analysis jsonb,
  recording_url text,
  started_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calls_business_id_started_at_idx
  on calls (business_id, started_at desc nulls last);
create unique index if not exists calls_twilio_call_sid_idx
  on calls (twilio_call_sid) where twilio_call_sid is not null;
create unique index if not exists calls_retell_call_id_idx
  on calls (retell_call_id) where retell_call_id is not null;

alter table phone_connections enable row level security;
alter table retell_agents enable row level security;
alter table calls enable row level security;

-- phone_connections / retell_agents: connecting or reconfiguring the
-- business's phone line is an owner-level action (same sensitivity as
-- calendar connections); any active member can see status.
drop policy if exists "members can read phone connections" on phone_connections;
create policy "members can read phone connections"
  on phone_connections for select
  using (is_business_member(business_id));

drop policy if exists "owners can manage phone connections" on phone_connections;
create policy "owners can manage phone connections"
  on phone_connections for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

drop policy if exists "members can read retell agents" on retell_agents;
create policy "members can read retell agents"
  on retell_agents for select
  using (is_business_member(business_id));

drop policy if exists "owners can manage retell agents" on retell_agents;
create policy "owners can manage retell agents"
  on retell_agents for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

-- calls: every member can read call history; nobody writes through the
-- authenticated role at all — rows are only ever written by the Twilio/Retell
-- webhook handlers using the service-role key (which bypasses RLS), after
-- those handlers verify the request's signature themselves. That's enforced
-- below by granting select only (no insert/update/delete) to `authenticated`.
drop policy if exists "members can read calls" on calls;
create policy "members can read calls"
  on calls for select
  using (is_business_member(business_id));

-- Base grants, matching 0002/0003's pattern exactly — RLS narrows rows, these
-- grants are what let the role attempt the operation at all. Note `calls`
-- only grants select to `authenticated`: insert/update/delete there is
-- service_role-only, by design (see policy comment above).
grant select, insert, update, delete on public.phone_connections to authenticated;
grant select, insert, update, delete on public.retell_agents to authenticated;
grant select on public.calls to authenticated;
grant all on public.phone_connections, public.retell_agents, public.calls to service_role;
