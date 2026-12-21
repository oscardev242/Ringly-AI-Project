-- Phase: Job booking summaries.
--
-- No new table — a "booking summary" is just the existing `appointments`
-- row, shown with two extra fields (service/location) that weren't needed
-- before this feature. Deriving summaries straight from `appointments`
-- (filtered to booked_by = 'ringly') instead of copying them into a second
-- table means there's no second place for the same booking to drift out of
-- sync or get duplicated.
--
-- Same idempotent/non-destructive conventions as 0001-0009: safe to re-run,
-- never drops a table or deletes a row.

alter table appointments add column if not exists service text;
alter table appointments add column if not exists location text;

-- Speeds up "this business's AI-booked, newest-first" reads (the
-- Notifications -> Booking Summaries list and its notification trigger).
create index if not exists appointments_business_booked_by_created_idx
  on appointments (business_id, booked_by, created_at desc);
