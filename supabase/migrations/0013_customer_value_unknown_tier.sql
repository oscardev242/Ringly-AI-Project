-- Customer value classification must not conflate "no data yet" with a real
-- "standard" classification (the audit spec requires a distinct
-- unknown/unclassified state) — add it as an allowed value and make it the
-- default for customers who've never been classified.

alter table customers alter column value_tier set default 'unknown';

do $$ begin
  alter table customers drop constraint if exists customers_value_tier_check;
  alter table customers add constraint customers_value_tier_check
    check (value_tier in ('high', 'standard', 'low', 'unknown'));
exception when duplicate_object then null;
end $$;

-- Existing rows that were only ever defaulted to 'standard' (never actually
-- computed by recomputeCustomerValueTier, i.e. no reason was ever recorded)
-- really mean "not yet classified" — reclassify them as unknown.
update customers set value_tier = 'unknown' where value_tier = 'standard' and value_tier_reason is null;
