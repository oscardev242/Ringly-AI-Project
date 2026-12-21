-- Each calendar connection should show the real calendar's own name (e.g.
-- "Oscar's Calendar", "Work"), not just the provider and account email —
-- the only identifying info the UI could show before this. Apiroc already
-- returns this per-calendar via listCalendars(); we just weren't storing it.
alter table calendar_connections add column if not exists calendar_name text;
