-- The "Talk to us about Custom" page (app/(marketing)/contact-sales) lets an
-- anonymous visitor ask for a call before any account exists — there's no
-- signed-in user to own this row, so it's written via the admin client only,
-- same default-deny posture as every other internal table (see
-- 0019_stripe_webhook_event_dedup.sql). No business_id: there is no business
-- yet at this point, that's the whole reason this form exists.
create table if not exists custom_plan_leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  business_name text not null,
  phone text not null,
  email text not null,
  calls_per_week text not null check (calls_per_week in ('under_500', '500_to_1000', '1000_to_5000', 'over_5000', 'not_sure')),
  preferred_day date not null,
  preferred_time text not null,
  notes text,
  created_at timestamptz not null default now()
);

alter table custom_plan_leads enable row level security;

-- RLS alone doesn't grant privileges — service_role (the admin client this
-- form writes through) still needs an explicit base grant on a table
-- created outside Supabase's dashboard Table Editor.
grant all on public.custom_plan_leads to service_role;
