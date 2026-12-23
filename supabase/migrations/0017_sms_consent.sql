-- Phase: SMS consent records (transactional + marketing), separate from the
-- existing carrier-mandated customers.sms_opt_out flag (0012) which this
-- migration leaves untouched and keeps working exactly as before.
--
-- Same idempotent/non-destructive conventions as 0001-0016.

-- One row per consent EVENT, not per customer — granting, and revoking,
-- both insert/update rows rather than ever overwriting what a previous
-- event recorded, so this table is a real audit trail: what wording a
-- customer saw, when, from where, and whether/when/why it was later
-- revoked. "Current status" for a phone number is whichever row (if any)
-- is still granted and not revoked — see the partial unique index below,
-- which guarantees there's at most one such row per
-- (business_id, phone, consent_type).
create table if not exists sms_consents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  phone text not null,
  consent_type text not null,
  status text not null default 'granted',
  consent_given_at timestamptz not null default now(),
  consent_source text not null,
  consent_text text not null,
  consent_version text not null,
  form_reference text,
  revoked_at timestamptz,
  revoked_reason text,
  created_at timestamptz not null default now()
);

do $$ begin
  alter table sms_consents add constraint sms_consents_consent_type_check
    check (consent_type in ('transactional', 'marketing'));
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table sms_consents add constraint sms_consents_status_check
    check (status in ('granted', 'revoked'));
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table sms_consents add constraint sms_consents_revoked_fields_check
    check (status = 'granted' or revoked_at is not null);
exception when duplicate_object then null;
end $$;

create index if not exists sms_consents_business_id_idx on sms_consents (business_id);
create index if not exists sms_consents_customer_id_idx on sms_consents (customer_id);
create index if not exists sms_consents_phone_idx on sms_consents (business_id, phone);

-- At most one *active* (granted, not revoked) consent row per
-- business/phone/type — this is what "avoid duplicate or conflicting
-- consent records" means here. It does not stop a phone number from
-- accumulating history (grant -> revoke -> grant again all stay as
-- separate rows); it only stops two simultaneously-active grants existing
-- at once for the same thing.
create unique index if not exists sms_consents_one_active_per_phone_type
  on sms_consents (business_id, phone, consent_type)
  where status = 'granted' and revoked_at is null;

alter table sms_consents enable row level security;

-- Read: any active member of the business (owner, staff or technician) can
-- see consent records — matches customers' own read policy (0008).
drop policy if exists "members can read sms consents" on sms_consents;
create policy "members can read sms consents"
  on sms_consents for select
  using (is_business_member(business_id));

-- Insert: staff or owner only, same gate as creating/editing a customer
-- (0008) — this is how a new consent grant gets captured, from a booking
-- or customer form.
drop policy if exists "staff and owners can record sms consent" on sms_consents;
create policy "staff and owners can record sms consent"
  on sms_consents for insert
  with check (is_staff_or_owner(business_id));

-- No update/delete policy for `authenticated` at all, and no such grant
-- below: a business can add a new consent grant, but can never edit or
-- revoke one through the app itself. Only the service role (the Twilio
-- SMS webhook, acting on a real STOP/HELP/START reply) can revoke a grant
-- or record a new one after a STOP — this is what "do not allow businesses
-- to manually override a customer's STOP request" means at the database
-- level, not just in the UI.
grant select, insert on public.sms_consents to authenticated;
grant all on public.sms_consents to service_role;

-- ---------- Toll-Free Verification evidence ----------
-- Read-only, auto-populated fields surfaced on the verification submission
-- screen so a business can copy real, non-fabricated evidence (the actual
-- consent wording in use, and this app's real public Privacy/Terms URLs)
-- into Twilio's own verification form. Nothing here is submitted to Twilio
-- automatically — see lib/actions/toll-free-verification.ts.
alter table toll_free_verifications add column if not exists privacy_policy_url text;
alter table toll_free_verifications add column if not exists terms_url text;
alter table toll_free_verifications add column if not exists consent_wording_snapshot text;
