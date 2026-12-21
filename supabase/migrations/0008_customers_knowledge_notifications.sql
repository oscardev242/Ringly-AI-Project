-- Phase: Customers, Business knowledge, Notifications.
--
-- Same idempotent/non-destructive conventions as 0001-0007: safe to re-run,
-- never drops a table or deletes a row.

do $$ begin
  create type customer_status as enum ('lead', 'active', 'past');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type notification_type as enum (
    'new_lead', 'handoff', 'missed_call', 'appointment_change', 'billing_issue'
  );
exception when duplicate_object then null;
end $$;

-- ---------- Customers ----------
-- Manually-managed contact records (name/notes/status), identified primarily
-- by phone number. Call history and "last heard from" are NOT duplicated
-- here — they're computed at read time by matching customers.phone against
-- calls.from_number, so a customer record never drifts out of sync with the
-- calls table it's derived from.
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text,
  phone text,
  email text,
  status customer_status not null default 'lead',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customers_business_id_idx on customers (business_id);
create unique index if not exists customers_business_phone_idx
  on customers (business_id, phone) where phone is not null;

alter table customers enable row level security;

drop policy if exists "members can read customers" on customers;
create policy "members can read customers"
  on customers for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can manage customers" on customers;
create policy "staff and owners can manage customers"
  on customers for insert
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can update customers" on customers;
create policy "staff and owners can update customers"
  on customers for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can delete customers" on customers;
create policy "staff and owners can delete customers"
  on customers for delete
  using (is_staff_or_owner(business_id));

grant select, insert, update, delete on public.customers to authenticated;
grant all on public.customers to service_role;

-- ---------- Business knowledge ----------
-- One row per business — the persisted form of what's on the "Business
-- knowledge" page. `services` and `faqs` are jsonb arrays of
-- {name,from,to} / {question,answer} objects, matching the client's existing
-- ServiceDraft/FaqDraft shapes exactly so no reshaping is needed at the
-- boundary.
create table if not exists business_knowledge (
  business_id uuid primary key references businesses(id) on delete cascade,
  what_you_do text not null default '',
  address text not null default '',
  suburb text not null default '',
  how_to_find text not null default '',
  areas text not null default '',
  services jsonb not null default '[]'::jsonb,
  booking_policy text not null default '',
  payment_policy text not null default '',
  new_customers_policy text not null default '',
  refunds_policy text not null default '',
  faqs jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table business_knowledge enable row level security;

drop policy if exists "members can read business knowledge" on business_knowledge;
create policy "members can read business knowledge"
  on business_knowledge for select
  using (is_business_member(business_id));

-- Owner-only, not staff-or-owner: saving knowledge also pushes the updated
-- facts into Retell via updateBuilderAgent (lib/actions/agents.ts), which is
-- itself owner-gated to match agent-editing sensitivity. Keeping both at the
-- same level avoids a staff member being able to save here but always
-- failing the agent sync.
drop policy if exists "staff and owners can manage business knowledge" on business_knowledge;
drop policy if exists "owners can manage business knowledge" on business_knowledge;
create policy "owners can manage business knowledge"
  on business_knowledge for insert
  with check (is_business_owner(business_id));

drop policy if exists "staff and owners can update business knowledge" on business_knowledge;
drop policy if exists "owners can update business knowledge" on business_knowledge;
create policy "owners can update business knowledge"
  on business_knowledge for update
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

grant select, insert, update on public.business_knowledge to authenticated;
grant all on public.business_knowledge to service_role;

-- ---------- Notifications ----------
-- Event feed (read-only to members) and per-business alert preferences.
-- Nothing in this migration wires up automatic notification creation from
-- calls/bookings — that's a separate change to the webhook handlers, out of
-- scope here. These rows are written by ordinary business actions (staff or
-- owner) for now, same access shape as the tables above.
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  type notification_type not null,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_business_id_created_at_idx
  on notifications (business_id, created_at desc);

alter table notifications enable row level security;

drop policy if exists "members can read notifications" on notifications;
create policy "members can read notifications"
  on notifications for select
  using (is_business_member(business_id));

drop policy if exists "members can mark notifications read" on notifications;
create policy "members can mark notifications read"
  on notifications for update
  using (is_business_member(business_id))
  with check (is_business_member(business_id));

drop policy if exists "staff and owners can create notifications" on notifications;
create policy "staff and owners can create notifications"
  on notifications for insert
  with check (is_staff_or_owner(business_id));

grant select, insert, update on public.notifications to authenticated;
grant all on public.notifications to service_role;

create table if not exists notification_preferences (
  business_id uuid primary key references businesses(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table notification_preferences enable row level security;

drop policy if exists "members can read notification preferences" on notification_preferences;
create policy "members can read notification preferences"
  on notification_preferences for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can manage notification preferences" on notification_preferences;
create policy "staff and owners can manage notification preferences"
  on notification_preferences for insert
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can update notification preferences" on notification_preferences;
create policy "staff and owners can update notification preferences"
  on notification_preferences for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
