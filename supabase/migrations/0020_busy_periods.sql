-- Lets a business block out time on its own schedule (e.g. lunch, a
-- personal appointment, a public holiday) so neither staff nor the AI
-- receptionist can book a job into that window. Same idempotent/
-- non-destructive conventions as every prior migration.

create table if not exists busy_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  label text,
  created_at timestamptz not null default now(),
  constraint busy_periods_valid_range check (ends_at > starts_at)
);

create index if not exists busy_periods_business_id_idx on busy_periods (business_id);

-- No two busy periods for the same business may overlap — same btree_gist
-- approach as 0018's appointment overlap guard. Re-declared here (harmless
-- if already present) rather than assumed, since btree_gist is what gives
-- a plain-equality type like uuid a gist operator class at all.
create extension if not exists btree_gist;

do $$ begin
  alter table busy_periods
    add constraint busy_periods_no_overlap
    exclude using gist (
      business_id with =,
      tstzrange(starts_at, ends_at) with &&
    );
exception when duplicate_object then null;
end $$;

alter table busy_periods enable row level security;

-- Same read/write split as appointments: any member reads, staff or owner
-- manage blocks.
drop policy if exists "members can read busy periods" on busy_periods;
create policy "members can read busy periods"
  on busy_periods for select
  using (is_business_member(business_id));

drop policy if exists "staff and owners can create busy periods" on busy_periods;
create policy "staff and owners can create busy periods"
  on busy_periods for insert
  with check (is_staff_or_owner(business_id));

drop policy if exists "staff and owners can delete busy periods" on busy_periods;
create policy "staff and owners can delete busy periods"
  on busy_periods for delete
  using (is_staff_or_owner(business_id));

grant select, insert, delete on public.busy_periods to authenticated;
grant all on public.busy_periods to service_role;
