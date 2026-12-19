-- Phase 1: tenancy foundation (businesses, membership/roles, technicians, audit log)
--
-- Safe to run more than once: enum/table/policy creation is guarded so a
-- re-run (e.g. after a partial failure) does not error out or touch existing
-- rows. Nothing in this file drops a table or deletes data.

create extension if not exists "pgcrypto";

do $$ begin
  create type business_type as enum (
    'plumbing', 'electrical', 'hvac', 'roofing', 'locksmith', 'pest_control', 'other'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type member_role as enum ('owner', 'staff', 'technician');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type member_status as enum ('invited', 'active', 'removed');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type call_mode as enum ('missed', 'after_hours', 'all');
exception when duplicate_object then null;
end $$;

create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  business_type business_type not null default 'other',
  timezone text not null default 'Australia/Melbourne',
  plan_id text not null default 'unset', -- placeholder tier key; real plans TBD
  stripe_customer_id text,
  phone text,
  website text,
  call_mode call_mode not null default 'missed',
  -- Simple signup-step hours (which days are open, and one opens/closes
  -- time). Phase 1 scope only; per-day overrides belong in Settings later.
  open_days boolean[7] not null default '{true,true,true,true,true,false,false}',
  opens_at time not null default '08:00',
  closes_at time not null default '17:00',
  created_at timestamptz not null default now()
);

-- In case businesses already existed from a prior partial run without the
-- newer columns, add anything missing without touching existing rows/data.
alter table businesses add column if not exists phone text;
alter table businesses add column if not exists website text;
alter table businesses add column if not exists call_mode call_mode not null default 'missed';
alter table businesses add column if not exists open_days boolean[7] not null default '{true,true,true,true,true,false,false}';
alter table businesses add column if not exists opens_at time not null default '08:00';
alter table businesses add column if not exists closes_at time not null default '17:00';

create table if not exists business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  invited_email text,
  role member_role not null default 'staff',
  status member_status not null default 'invited',
  created_at timestamptz not null default now(),
  constraint one_membership_per_user unique (business_id, user_id)
);

create table if not exists technicians (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  member_id uuid references business_members(id) on delete set null,
  name text not null,
  service_area text,
  skills text[] not null default '{}',
  apiroc_connection_id text,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  actor_user_id uuid references auth.users(id),
  action text not null,
  target text,
  created_at timestamptz not null default now()
);

-- ---------- Helper functions (SECURITY DEFINER to avoid RLS recursion) ----------

create or replace function is_business_member(target_business_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and status = 'active'
  );
$$;

create or replace function is_business_owner(target_business_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and role = 'owner'
      and status = 'active'
  );
$$;

-- Staff run day-to-day dispatch and need to manage technician records too;
-- technicians themselves get read-only access (see the technicians policies
-- below) since their role is scoped to their own schedule, not the roster.
create or replace function is_staff_or_owner(target_business_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and role in ('owner', 'staff')
      and status = 'active'
  );
$$;

-- Atomically creates a business plus its owner membership. Callable by any
-- authenticated user; always makes the caller the owner of the new row.
create or replace function create_business_with_owner(
  business_name text,
  business_type_in business_type,
  timezone_in text default 'Australia/Melbourne',
  phone_in text default null,
  website_in text default null,
  call_mode_in call_mode default 'missed',
  open_days_in boolean[] default '{true,true,true,true,true,false,false}',
  opens_at_in time default '08:00',
  closes_at_in time default '17:00'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_business_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Must be authenticated';
  end if;

  insert into businesses (
    name, business_type, timezone, phone, website,
    call_mode, open_days, opens_at, closes_at
  )
  values (
    business_name, business_type_in, timezone_in, phone_in, website_in,
    call_mode_in, open_days_in, opens_at_in, closes_at_in
  )
  returning id into new_business_id;

  insert into business_members (business_id, user_id, role, status)
  values (new_business_id, auth.uid(), 'owner', 'active');

  return new_business_id;
end;
$$;

-- Defense in depth: the function already rejects unauthenticated callers
-- internally, but there's no reason the anon role should be able to invoke
-- it at all.
revoke execute on function create_business_with_owner from public;
grant execute on function create_business_with_owner to authenticated;

-- ---------- RLS ----------

alter table businesses enable row level security;
alter table business_members enable row level security;
alter table technicians enable row level security;
alter table audit_log enable row level security;

drop policy if exists "members can read their business" on businesses;
create policy "members can read their business"
  on businesses for select
  using (is_business_member(id));

drop policy if exists "owners can update their business" on businesses;
create policy "owners can update their business"
  on businesses for update
  using (is_business_owner(id));

drop policy if exists "members can read their membership rows" on business_members;
create policy "members can read their membership rows"
  on business_members for select
  using (is_business_member(business_id));

drop policy if exists "owners can invite members" on business_members;
create policy "owners can invite members"
  on business_members for insert
  with check (is_business_owner(business_id));

drop policy if exists "owners can update membership (role/status)" on business_members;
create policy "owners can update membership (role/status)"
  on business_members for update
  using (is_business_owner(business_id));

drop policy if exists "owners can remove members" on business_members;
create policy "owners can remove members"
  on business_members for delete
  using (is_business_owner(business_id));

drop policy if exists "members can read technicians" on technicians;
create policy "members can read technicians"
  on technicians for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can manage technicians" on technicians;
create policy "staff and owners can manage technicians"
  on technicians for insert
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can update technicians" on technicians;
create policy "staff and owners can update technicians"
  on technicians for update
  using (is_staff_or_owner(business_id))
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can delete technicians" on technicians;
create policy "staff and owners can delete technicians"
  on technicians for delete
  using (is_staff_or_owner(business_id));

drop policy if exists "owners can read the audit log" on audit_log;
create policy "owners can read the audit log"
  on audit_log for select
  using (is_business_owner(business_id));

-- audit_log is written by trusted server code (service role) only -
-- intentionally no insert/update/delete policy for regular users.
