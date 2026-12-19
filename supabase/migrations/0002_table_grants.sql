-- Phase 1 follow-up: base table grants.
--
-- 0001_foundation.sql created the tables and RLS policies, but tables
-- created via raw SQL in Supabase's SQL Editor don't automatically get the
-- anon/authenticated/service_role grants Supabase's own Table Editor adds
-- for you. Without this, every role gets "permission denied for table ..."
-- before RLS is ever evaluated — RLS only narrows which rows a role can
-- touch once it already has a base grant to attempt the operation at all.
--
-- Every grant below matches an existing RLS policy from 0001 exactly: no
-- role is given a privilege its policies don't already allow it to use.
-- Granting is idempotent (safe to run more than once) and does not alter
-- RLS, which stays enabled on all four tables as set in 0001.

-- Schema-level lookup only — does not expose any table or its data by
-- itself. anon gets no table grants below, so it still cannot read or
-- write businesses/business_members/technicians/audit_log at all.
grant usage on schema public to anon, authenticated, service_role;

-- businesses: matches "members can read their business" (select) and
-- "owners can update their business" (update). No insert/delete policy
-- exists, so none is granted here either.
grant select, update on public.businesses to authenticated;

-- business_members: matches the select (any active member), insert/update/
-- delete (owners only) policies. The grant is to the single `authenticated`
-- Postgres role for all four operations; RLS is what actually distinguishes
-- an owner from staff/technician for insert/update/delete.
grant select, insert, update, delete on public.business_members to authenticated;

-- technicians: matches select (any active member) and insert/update/delete
-- (staff or owner, via is_staff_or_owner from 0001's later revision).
grant select, insert, update, delete on public.technicians to authenticated;

-- audit_log: matches "owners can read the audit log" (select only). No
-- write policy exists for authenticated, so no write grant either — it
-- stays writable only by service_role, which bypasses RLS entirely.
grant select on public.audit_log to authenticated;

-- service_role already bypasses RLS (Supabase configures it with the
-- BYPASSRLS role attribute by default); it still needs the base object
-- grants below to touch these tables at all.
grant all on public.businesses, public.business_members, public.technicians, public.audit_log
  to service_role;
