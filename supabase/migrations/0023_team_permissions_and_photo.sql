-- Phase: multi-user team access (granular per-section permissions, real
-- email invitations with an accept link) and business profile photo upload.
--
-- Same idempotent/non-destructive conventions as earlier migrations: safe
-- to re-run, never drops a table or deletes a row.

-- ---------- business_members: invitations + granular permissions ----------

alter table business_members add column if not exists invited_name text;
alter table business_members add column if not exists invited_by uuid references auth.users(id);
alter table business_members add column if not exists invited_at timestamptz not null default now();
alter table business_members add column if not exists invite_token text;
alter table business_members add column if not exists preset text not null default 'office';
-- Per-section access: calendar, calendar_connections, phone_numbers,
-- customers_calls, business_knowledge, automations, reports. Each value is
-- 'none' | 'view' | 'manage'. The owner's own row is kept at full access for
-- display purposes, but permission_level() below always treats an owner as
-- 'manage' regardless of what's stored here.
alter table business_members add column if not exists permissions jsonb not null default '{}'::jsonb;

create unique index if not exists business_members_invite_token_idx
  on business_members (invite_token) where invite_token is not null;

-- Backfill: give every pre-existing active row an explicit permission set
-- matching the access its role already implied, so nothing already-working
-- regresses once the RLS policies below start reading this column instead
-- of role alone.
update business_members
set permissions = case role
  when 'owner' then
    '{"calendar":"manage","calendar_connections":"manage","phone_numbers":"manage","customers_calls":"manage","business_knowledge":"manage","automations":"manage","reports":"manage"}'::jsonb
  when 'staff' then
    '{"calendar":"manage","calendar_connections":"manage","phone_numbers":"manage","customers_calls":"manage","business_knowledge":"view","automations":"view","reports":"view"}'::jsonb
  else
    '{"calendar":"view","calendar_connections":"none","phone_numbers":"none","customers_calls":"view","business_knowledge":"view","automations":"none","reports":"none"}'::jsonb
  end,
  preset = case role when 'owner' then 'owner' when 'staff' then 'office' else 'technician' end
where permissions = '{}'::jsonb;

-- ---------- businesses: profile photo ----------

alter table businesses add column if not exists photo_path text;

-- ---------- Permission helpers (SECURITY DEFINER to avoid RLS recursion) ----------

-- The access level ('none' | 'view' | 'manage') the current user has for a
-- named section of target_business_id. Owners always get 'manage'. Anyone
-- without an active membership row gets 'none'.
create or replace function permission_level(target_business_id uuid, section text)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select case
    when is_business_owner(target_business_id) then 'manage'
    else coalesce(
      (
        select permissions ->> section
        from business_members
        where business_id = target_business_id
          and user_id = auth.uid()
          and status = 'active'
        limit 1
      ),
      'none'
    )
  end;
$$;

-- True when the current user's level for `section` is at least `min_level`.
create or replace function has_section_access(target_business_id uuid, section text, min_level text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select case permission_level(target_business_id, section)
    when 'manage' then true
    when 'view' then min_level in ('view', 'none')
    else min_level = 'none'
  end;
$$;

revoke execute on function permission_level from public;
grant execute on function permission_level to authenticated;
revoke execute on function has_section_access from public;
grant execute on function has_section_access to authenticated;

-- Invite creation, resend and acceptance are done directly on
-- business_members from server actions (owner-write via RLS below, or the
-- service-role client for pre-auth acceptance) — no RPC needed for those.

-- ---------- business_members RLS: tighten + allow self-read ----------

drop policy if exists "members can read their membership rows" on business_members;
drop policy if exists "members can read their own membership row" on business_members;
create policy "members can read their own membership row"
  on business_members for select
  using (user_id = auth.uid());

drop policy if exists "owners can read all membership rows" on business_members;
create policy "owners can read all membership rows"
  on business_members for select
  using (is_business_owner(business_id));

-- ---------- Section RLS: calendar ----------

drop policy if exists "members can read appointments" on appointments;
create policy "members can read appointments"
  on appointments for select
  using (has_section_access(business_id, 'calendar', 'view'));

drop policy if exists "staff and owners can manage appointments" on appointments;
create policy "staff and owners can manage appointments"
  on appointments for insert
  with check (has_section_access(business_id, 'calendar', 'manage'));

drop policy if exists "staff and owners can update appointments" on appointments;
create policy "staff and owners can update appointments"
  on appointments for update
  using (has_section_access(business_id, 'calendar', 'manage'));

drop policy if exists "staff and owners can delete appointments" on appointments;
create policy "staff and owners can delete appointments"
  on appointments for delete
  using (has_section_access(business_id, 'calendar', 'manage'));

drop policy if exists "members can read busy periods" on busy_periods;
create policy "members can read busy periods"
  on busy_periods for select
  using (has_section_access(business_id, 'calendar', 'view'));

drop policy if exists "staff and owners can create busy periods" on busy_periods;
create policy "staff and owners can create busy periods"
  on busy_periods for insert
  with check (has_section_access(business_id, 'calendar', 'manage'));

drop policy if exists "staff and owners can delete busy periods" on busy_periods;
create policy "staff and owners can delete busy periods"
  on busy_periods for delete
  using (has_section_access(business_id, 'calendar', 'manage'));

-- ---------- Section RLS: calendar_connections ----------

drop policy if exists "members can read calendar connections" on calendar_connections;
create policy "members can read calendar connections"
  on calendar_connections for select
  using (has_section_access(business_id, 'calendar_connections', 'view'));

drop policy if exists "owners can manage calendar connections" on calendar_connections;
create policy "members can manage calendar connections"
  on calendar_connections for all
  using (has_section_access(business_id, 'calendar_connections', 'manage'))
  with check (has_section_access(business_id, 'calendar_connections', 'manage'));

-- ---------- Section RLS: phone_numbers ----------

drop policy if exists "members can read phone connections" on phone_connections;
create policy "members can read phone connections"
  on phone_connections for select
  using (has_section_access(business_id, 'phone_numbers', 'view'));

drop policy if exists "owners can manage phone connections" on phone_connections;
create policy "members can manage phone connections"
  on phone_connections for all
  using (has_section_access(business_id, 'phone_numbers', 'manage'))
  with check (has_section_access(business_id, 'phone_numbers', 'manage'));

drop policy if exists "members can read retell agents" on retell_agents;
create policy "members can read retell agents"
  on retell_agents for select
  using (has_section_access(business_id, 'phone_numbers', 'view'));

drop policy if exists "owners can manage retell agents" on retell_agents;
create policy "members can manage retell agents"
  on retell_agents for all
  using (has_section_access(business_id, 'phone_numbers', 'manage'))
  with check (has_section_access(business_id, 'phone_numbers', 'manage'));

drop policy if exists "members can read toll free verifications" on toll_free_verifications;
create policy "members can read toll free verifications"
  on toll_free_verifications for select
  using (has_section_access(business_id, 'phone_numbers', 'view'));

drop policy if exists "owners can manage toll free verifications" on toll_free_verifications;
create policy "members can manage toll free verifications"
  on toll_free_verifications for all
  using (has_section_access(business_id, 'phone_numbers', 'manage'))
  with check (has_section_access(business_id, 'phone_numbers', 'manage'));

drop policy if exists "members can read sms consents" on sms_consents;
create policy "members can read sms consents"
  on sms_consents for select
  using (has_section_access(business_id, 'phone_numbers', 'view'));

drop policy if exists "staff and owners can record sms consent" on sms_consents;
create policy "members can record sms consent"
  on sms_consents for insert
  with check (has_section_access(business_id, 'phone_numbers', 'manage'));

-- ---------- Section RLS: customers_calls ----------

drop policy if exists "members can read customers" on customers;
create policy "members can read customers"
  on customers for select
  using (has_section_access(business_id, 'customers_calls', 'view'));

drop policy if exists "staff and owners can manage customers" on customers;
create policy "members can manage customers"
  on customers for insert
  with check (has_section_access(business_id, 'customers_calls', 'manage'));

drop policy if exists "staff and owners can update customers" on customers;
create policy "members can update customers"
  on customers for update
  using (has_section_access(business_id, 'customers_calls', 'manage'));

drop policy if exists "staff and owners can delete customers" on customers;
create policy "members can delete customers"
  on customers for delete
  using (has_section_access(business_id, 'customers_calls', 'manage'));

drop policy if exists "members can read calls" on calls;
create policy "members can read calls"
  on calls for select
  using (has_section_access(business_id, 'customers_calls', 'view'));

-- ---------- Section RLS: business_knowledge ----------

drop policy if exists "members can read business knowledge" on business_knowledge;
create policy "members can read business knowledge"
  on business_knowledge for select
  using (has_section_access(business_id, 'business_knowledge', 'view'));

drop policy if exists "owners can manage business knowledge" on business_knowledge;
create policy "members can manage business knowledge"
  on business_knowledge for insert
  with check (has_section_access(business_id, 'business_knowledge', 'manage'));

drop policy if exists "owners can update business knowledge" on business_knowledge;
create policy "members can update business knowledge"
  on business_knowledge for update
  using (has_section_access(business_id, 'business_knowledge', 'manage'));

drop policy if exists "members can read knowledge entries" on knowledge_entries;
create policy "members can read knowledge entries"
  on knowledge_entries for select
  using (has_section_access(business_id, 'business_knowledge', 'view'));

drop policy if exists "owners can manage knowledge entries" on knowledge_entries;
create policy "members can manage knowledge entries"
  on knowledge_entries for all
  using (has_section_access(business_id, 'business_knowledge', 'manage'))
  with check (has_section_access(business_id, 'business_knowledge', 'manage'));

-- ---------- Section RLS: automations ----------

drop policy if exists "members can read automations" on automations;
create policy "members can read automations"
  on automations for select
  using (has_section_access(business_id, 'automations', 'view'));

drop policy if exists "owners can manage automations" on automations;
create policy "members can manage automations"
  on automations for all
  using (has_section_access(business_id, 'automations', 'manage'))
  with check (has_section_access(business_id, 'automations', 'manage'));

drop policy if exists "members can read automation runs" on automation_runs;
create policy "members can read automation runs"
  on automation_runs for select
  using (has_section_access(business_id, 'automations', 'view'));

drop policy if exists "members can read urgent alerts" on urgent_alerts;
create policy "members can read urgent alerts"
  on urgent_alerts for select
  using (has_section_access(business_id, 'automations', 'view'));

drop policy if exists "staff and owners can update urgent alerts" on urgent_alerts;
create policy "members can update urgent alerts"
  on urgent_alerts for update
  using (has_section_access(business_id, 'automations', 'manage'));

-- ---------- Storage: business profile photos ----------

insert into storage.buckets (id, name, public)
values ('business-photos', 'business-photos', true)
on conflict (id) do nothing;

-- Objects are stored as "<business_id>/<file>" — the leading path segment
-- is the business id, checked against ownership below.
drop policy if exists "business photos are publicly readable" on storage.objects;
create policy "business photos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'business-photos');

drop policy if exists "owners can upload their business photo" on storage.objects;
create policy "owners can upload their business photo"
  on storage.objects for insert
  with check (
    bucket_id = 'business-photos'
    and is_business_owner(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "owners can replace their business photo" on storage.objects;
create policy "owners can replace their business photo"
  on storage.objects for update
  using (
    bucket_id = 'business-photos'
    and is_business_owner(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "owners can remove their business photo" on storage.objects;
create policy "owners can remove their business photo"
  on storage.objects for delete
  using (
    bucket_id = 'business-photos'
    and is_business_owner(((storage.foldername(name))[1])::uuid)
  );
