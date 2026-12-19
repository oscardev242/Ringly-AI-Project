-- Phase 3: real calendar integration via Apiroc. Two new tables, same
-- idempotent/non-destructive conventions as 0001/0002.

do $$ begin
  create type calendar_provider as enum ('google', 'microsoft', 'apple', 'caldav');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type calendar_connection_status as enum ('connecting', 'connected', 'error', 'disconnected');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type appointment_status as enum ('confirmed', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type booked_by as enum ('ringly', 'staff');
exception when duplicate_object then null;
end $$;

-- One row per connected calendar account. We never store Apiroc's OAuth
-- tokens here — Apiroc holds those; we only keep its reference id.
create table if not exists calendar_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  provider calendar_provider not null,
  apiroc_end_user_account_id text not null,
  connected_email text,
  status calendar_connection_status not null default 'connecting',
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_connection_per_apiroc_account unique (apiroc_end_user_account_id)
);

create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  calendar_connection_id uuid references calendar_connections(id) on delete set null,
  apiroc_event_id text,
  apiroc_calendar_id text,
  customer_name text,
  customer_phone text,
  customer_email text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status appointment_status not null default 'confirmed',
  booked_by booked_by not null default 'staff',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table calendar_connections enable row level security;
alter table appointments enable row level security;

-- calendar_connections: connecting/disconnecting is an owner-level action
-- (same sensitivity as business settings); any active member can see status.
drop policy if exists "members can read calendar connections" on calendar_connections;
create policy "members can read calendar connections"
  on calendar_connections for select
  using (is_business_member(business_id));

drop policy if exists "owners can manage calendar connections" on calendar_connections;
create policy "owners can manage calendar connections"
  on calendar_connections for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

-- appointments: same read/write split as technicians — any member reads,
-- staff or owner manage bookings.
drop policy if exists "members can read appointments" on appointments;
create policy "members can read appointments"
  on appointments for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can manage appointments" on appointments;
create policy "staff and owners can manage appointments"
  on appointments for insert
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can update appointments" on appointments;
create policy "staff and owners can update appointments"
  on appointments for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can delete appointments" on appointments;
create policy "staff and owners can delete appointments"
  on appointments for delete
  using (is_staff_or_owner(business_id));

-- Base grants, matching 0002's pattern exactly — RLS narrows rows, these
-- grants are what let the role attempt the operation at all.
grant select, insert, update, delete on public.calendar_connections to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant all on public.calendar_connections, public.appointments to service_role;
