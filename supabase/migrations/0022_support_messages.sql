-- The Help and support page's "Ask our team" form. Every submission is
-- emailed to the team immediately (lib/email.ts's sendHelpRequestEmail) —
-- this table is the record of it, so "Your messages to us" on the same
-- page can show what was actually sent instead of static sample copy.
create table if not exists support_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  sent_by uuid references auth.users(id) on delete set null,
  category text not null check (category in ('problem', 'question', 'billing', 'idea')),
  message text not null,
  included_status boolean not null default false,
  related_call_id uuid references calls(id) on delete set null,
  status text not null default 'sent' check (status in ('sent', 'read', 'replied')),
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists support_messages_business_id_created_at_idx
  on support_messages (business_id, created_at desc);

alter table support_messages enable row level security;

drop policy if exists "members can read support messages" on support_messages;
create policy "members can read support messages"
  on support_messages for select
  using (is_business_member(business_id));

drop policy if exists "members can send support messages" on support_messages;
create policy "members can send support messages"
  on support_messages for insert
  with check (is_business_member(business_id));

grant select, insert on public.support_messages to authenticated;
grant all on public.support_messages to service_role;
