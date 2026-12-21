-- Phase: Customer Base restructure — auto-associating calls/bookings with
-- customer records needs a hard guarantee that two "new customer" writes
-- for the same email can't race into two rows, the same way the existing
-- `customers_business_phone_idx` already guarantees it for phone.
--
-- Case-insensitive (lower(email)) since callers/bookers don't reliably
-- match case, and lib/customers.ts already lowercases before writing.
--
-- Same idempotent/non-destructive conventions as 0001-0010: safe to re-run,
-- never drops anything or touches existing rows' data.

create unique index if not exists customers_business_email_idx
  on customers (business_id, lower(email))
  where email is not null;
