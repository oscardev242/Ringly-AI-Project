-- Phase: automatic quoting. Adds the `auto_quoting` automation (gated by
-- lib/automations.ts same as the other 7) and the `quotes` table it writes
-- to from the request_quote Retell tool
-- (app/api/webhooks/retell/request-quote).
--
-- Same idempotent/non-destructive conventions as 0001-0024: safe to re-run,
-- never drops a table or deletes a row.

do $$ begin
  alter type automation_type add value if not exists 'auto_quoting';
exception when duplicate_object then null;
end $$;

-- A quote needing review has its notification type kept distinct from
-- 'new_lead' — a lead is a caller, a quote is a priced request that may
-- need a human to fill in or confirm the number before it goes out.
do $$ begin
  alter type notification_type add value if not exists 'quote_ready';
exception when duplicate_object then null;
end $$;

do $$ begin
  create type quote_status as enum (
    'needs_review', 'ready', 'sent', 'delivered', 'accepted', 'declined'
  );
exception when duplicate_object then null;
end $$;

-- One row per quote request captured by the AI receptionist's
-- request_quote tool. price_low/price_high come straight from the matched
-- service's configured range in business_knowledge.services — never
-- invented — so both are null whenever that lookup doesn't resolve to a
-- confident number, which also forces status to 'needs_review' (see
-- app/api/webhooks/retell/request-quote/route.ts).
create table if not exists quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  call_id uuid references calls(id) on delete set null,
  customer_id uuid references customers(id) on delete set null,
  customer_name text,
  customer_phone text,
  customer_email text,
  service text not null,
  matched_service_name text,
  job_description text,
  location text,
  price_low numeric,
  price_high numeric,
  status quote_status not null default 'needs_review',
  review_reason text,
  sms_sid text,
  sms_status text,
  sent_at timestamptz,
  delivered_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Retell can retry the same tool call (e.g. a flaky response on the first
-- attempt) — this is the request_quote webhook's own dedupe, same role
-- automation_runs_dedupe_idx plays for automations: one quote per call,
-- not a fresh row per retry. A web test call's calls row is reused across
-- resets so this is scoped to real calls (call_id not null); demo calls
-- never reach the insert at all (see the webhook's isDemo guard).
create unique index if not exists quotes_call_id_dedupe_idx
  on quotes (call_id) where call_id is not null;

create index if not exists quotes_business_status_idx
  on quotes (business_id, status, created_at desc);

alter table quotes enable row level security;

drop policy if exists "members can read quotes" on quotes;
create policy "members can read quotes"
  on quotes for select
  using (is_business_member(business_id));

-- Staff and owners can review/price/send a quote — same bar as resolving an
-- urgent alert, not owner-only like automations' own config (editing a
-- quote doesn't change what the AI says or does on future calls).
drop policy if exists "staff and owners can update quotes" on quotes;
create policy "staff and owners can update quotes"
  on quotes for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

-- Insert is service-role only, written from the Retell webhook — same
-- pattern as urgent_alerts/calls, no session exists at that point.
grant select, update on public.quotes to authenticated;
grant all on public.quotes to service_role;
