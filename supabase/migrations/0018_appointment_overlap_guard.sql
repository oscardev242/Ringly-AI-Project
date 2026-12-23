-- Phase 4 audit: confirmBooking checks isSlotFree before inserting, but
-- nothing stopped two concurrent bookings for the same calendar connection
-- from both passing that check and landing on an overlapping slot (a classic
-- check-then-act race). This adds a real DB-level guard so a double-booking
-- is rejected outright, not just discouraged by an application-level check
-- that can lose a race.
--
-- btree_gist lets an exclusion constraint compare a plain uuid column with
-- `=` alongside the range comparison below.
create extension if not exists btree_gist;

-- Only confirmed appointments on a calendar connection we actually know
-- (not null) can conflict — a cancelled appointment or one whose connection
-- was disconnected (calendar_connection_id set null) never blocks a new
-- booking. Postgres exclusion constraints treat distinct NULL values as
-- non-equal, so rows with a null calendar_connection_id are correctly never
-- compared against each other here.
do $$ begin
  alter table appointments
    add constraint appointments_no_overlapping_confirmed
    exclude using gist (
      calendar_connection_id with =,
      tstzrange(starts_at, ends_at) with &&
    )
    where (status = 'confirmed' and calendar_connection_id is not null);
exception when duplicate_object then null;
end $$;
