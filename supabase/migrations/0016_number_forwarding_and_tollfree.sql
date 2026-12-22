-- Phase: existing-number forwarding + toll-free SMS verification.
-- Same idempotent/non-destructive conventions as 0001-0015.

-- A phone_connections row is always a Twilio number Ringly actually owns.
-- number_type records which Twilio search/purchase path created it, so the
-- UI and SMS-verification flow can tell a toll-free number from a local
-- one without re-deriving it from the number's prefix.
alter table phone_connections add column if not exists number_type text not null default 'local';
do $$ begin
  alter table phone_connections add constraint phone_connections_number_type_check
    check (number_type in ('local', 'tollfree'));
exception when duplicate_object then null;
end $$;

-- Forwarding: a business keeps its existing public number and forwards it
-- (at their own carrier) to one of this business's Ringly numbers. Nothing
-- here changes call routing — Twilio's voice webhook already matches
-- whatever number it sees as `To`, which is the Ringly number once
-- forwarding is active. These columns only track the business's own
-- forwarding intent and whether a real inbound call has actually confirmed
-- it's working.
alter table phone_connections add column if not exists forwarding_source_number text;
alter table phone_connections add column if not exists forwarding_requested_at timestamptz;
alter table phone_connections add column if not exists forwarding_verified_at timestamptz;

-- One row per phone_connections row that's ever been submitted (or is being
-- prepared) for Twilio toll-free SMS verification. Unique on
-- phone_connection_id so a resubmission updates the same row rather than
-- creating a duplicate pending request.
create table if not exists toll_free_verifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  phone_connection_id uuid not null references phone_connections(id) on delete cascade,
  twilio_verification_sid text,
  status text not null default 'not_submitted',
  business_name text,
  business_street_address text,
  business_city text,
  business_state_region text,
  business_postal_code text,
  business_country text not null default 'US',
  website text,
  use_case_summary text,
  contact_first_name text,
  contact_last_name text,
  contact_email text,
  contact_phone text,
  notification_email text,
  rejection_reason text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_verification_per_number unique (phone_connection_id)
);

do $$ begin
  alter table toll_free_verifications add constraint toll_free_verifications_status_check
    check (status in ('not_submitted', 'pending', 'approved', 'rejected', 'action_required'));
exception when duplicate_object then null;
end $$;

create index if not exists toll_free_verifications_business_id_idx
  on toll_free_verifications (business_id);

alter table toll_free_verifications enable row level security;

-- Same sensitivity/shape as phone_connections (0004): any active member can
-- see verification status, only the owner can submit/manage it.
drop policy if exists "members can read toll free verifications" on toll_free_verifications;
create policy "members can read toll free verifications"
  on toll_free_verifications for select
  using (is_business_member(business_id));

drop policy if exists "owners can manage toll free verifications" on toll_free_verifications;
create policy "owners can manage toll free verifications"
  on toll_free_verifications for all
  using (is_business_owner(business_id))
  with check (is_business_owner(business_id));

grant select, insert, update, delete on public.toll_free_verifications to authenticated;
grant all on public.toll_free_verifications to service_role;
