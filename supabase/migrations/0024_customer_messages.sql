-- Phase: Customer Base texting/email — a real, persisted conversation
-- thread per customer, separate from the automation-only SMS flows in
-- 0012/0016/0017 (job reminders, follow-ups, STOP/START) and from `calls`.
-- Same idempotent/non-destructive conventions as earlier migrations.

do $$ begin
  create type message_channel as enum ('sms', 'email');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type message_direction as enum ('inbound', 'outbound');
exception when duplicate_object then null;
end $$;

do $$ begin
  -- queued/sent/delivered/failed only ever apply to outbound; received is
  -- inbound-only (a customer's own text/email always lands as "received").
  create type message_status as enum ('queued', 'sent', 'delivered', 'failed', 'received');
exception when duplicate_object then null;
end $$;

create table if not exists customer_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  channel message_channel not null,
  direction message_direction not null,
  subject text,
  body text not null,
  status message_status not null default 'queued',
  provider_message_id text,
  error text,
  sent_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists customer_messages_customer_id_idx
  on customer_messages (customer_id, created_at);
create index if not exists customer_messages_business_id_idx
  on customer_messages (business_id, created_at);
-- Status callbacks (Twilio) look a sent message back up by provider id —
-- only ever set on outbound rows, so nothing here forces it unique for the
-- (also provider-assigned, but never looked up this way) inbound case.
create index if not exists customer_messages_provider_message_id_idx
  on customer_messages (provider_message_id) where provider_message_id is not null;

alter table customer_messages enable row level security;

drop policy if exists "members can read customer messages" on customer_messages;
create policy "members can read customer messages"
  on customer_messages for select
  using (has_section_access(business_id, 'customers_calls', 'view'));

-- Staff/owners can only ever insert their own outbound sends through the
-- app — an inbound ("received") row only ever comes from the Twilio
-- webhook via the service-role client, which bypasses RLS entirely, so
-- there's no policy here that would let a client fabricate one.
drop policy if exists "members can send customer messages" on customer_messages;
create policy "members can send customer messages"
  on customer_messages for insert
  with check (
    has_section_access(business_id, 'customers_calls', 'manage')
    and direction = 'outbound'
    and sent_by = auth.uid()
  );

-- The server action that inserts a "queued" row also updates it to
-- sent/failed right after the Twilio/Resend call returns, using the same
-- RLS-respecting client (not the admin client) — this is what lets that
-- second step through. Delivery-status updates from the Twilio status
-- webhook go through the service-role client and so don't need this policy.
drop policy if exists "members can update their own sent messages" on customer_messages;
create policy "members can update their own sent messages"
  on customer_messages for update
  using (direction = 'outbound' and sent_by = auth.uid())
  with check (direction = 'outbound' and sent_by = auth.uid());

grant select, insert, update on public.customer_messages to authenticated;
grant all on public.customer_messages to service_role;
