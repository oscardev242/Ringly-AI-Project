-- Defense-in-depth against a double-purchase: two near-simultaneous
-- requests for the same business buying the same number (e.g. a double
-- click, or two browser tabs) should not both succeed. The app already
-- checks for an existing row before purchasing (lib/actions/phone.ts,
-- claimNumber), but that's a check-then-act race — two requests can both
-- pass the check before either one's insert lands. A unique index makes the
-- second insert fail atomically at the database instead, regardless of
-- timing.
--
-- Partial (not a plain unique constraint) because phone_number is nullable
-- — multiple rows with no number yet (shouldn't normally happen, but
-- nothing should assume it can't) must stay allowed.
create unique index if not exists phone_connections_business_number_idx
  on phone_connections (business_id, phone_number)
  where phone_number is not null;
