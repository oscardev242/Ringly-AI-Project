-- Phase: plan-first signup (pick a paid plan, pay via Stripe, then the
-- business account is created/activated).
--
-- Same idempotent/non-destructive conventions as 0001-0008: safe to re-run,
-- never drops a table or deletes a row.

alter table businesses add column if not exists subscription_status text not null default 'pending';
alter table businesses add column if not exists stripe_subscription_id text;

-- 'pending' means the business row doesn't really exist in the signup sense
-- yet — rows only get created by create_business_with_owner_for_user below,
-- already carrying 'active', once Stripe confirms payment. 'pending' here is
-- just the column default for defence in depth.

-- ---------- Pending signups ----------
-- Bridges a Supabase Auth user (created at signup) to the business profile
-- they entered, from signUp()/the email-confirmation callback through to the
-- Stripe webhook that actually provisions the business once payment
-- succeeds. Not cookie-based: the webhook has no cookies to read.
create table if not exists pending_signups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table pending_signups enable row level security;

-- No policies: this table is only ever touched via the service-role admin
-- client (signup actions, the auth callback, and the Stripe webhook all run
-- server-side with no end-user session attached to a specific row), which
-- bypasses RLS entirely. Revoke the default authenticated/anon grants so a
-- logged-in user can't read or guess at another user's pending signup.
revoke all on pending_signups from authenticated, anon;

-- ---------- Webhook-side business provisioning ----------
-- create_business_with_owner (0001) requires auth.uid(), which is never set
-- for a service-role call — there's no end-user session inside a Stripe
-- webhook. This variant takes the owner explicitly and is reachable only by
-- service_role, never by a logged-in user directly.
create or replace function create_business_with_owner_for_user(
  owner_user_id uuid,
  business_name text,
  business_type_in business_type,
  timezone_in text default 'Australia/Melbourne',
  phone_in text default null,
  website_in text default null,
  call_mode_in call_mode default 'missed',
  open_days_in boolean[] default '{true,true,true,true,true,false,false}',
  opens_at_in time default '08:00',
  closes_at_in time default '17:00',
  plan_id_in text default 'unset',
  stripe_customer_id_in text default null,
  stripe_subscription_id_in text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_business_id uuid;
begin
  if owner_user_id is null then
    raise exception 'owner_user_id is required';
  end if;

  insert into businesses (
    name, business_type, timezone, phone, website,
    call_mode, open_days, opens_at, closes_at,
    plan_id, stripe_customer_id, stripe_subscription_id, subscription_status
  )
  values (
    business_name, business_type_in, timezone_in, phone_in, website_in,
    call_mode_in, open_days_in, opens_at_in, closes_at_in,
    plan_id_in, stripe_customer_id_in, stripe_subscription_id_in, 'active'
  )
  returning id into new_business_id;

  insert into business_members (business_id, user_id, role, status)
  values (new_business_id, owner_user_id, 'owner', 'active');

  return new_business_id;
end;
$$;

revoke execute on function create_business_with_owner_for_user from public, authenticated, anon;
grant execute on function create_business_with_owner_for_user to service_role;
