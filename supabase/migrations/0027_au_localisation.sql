-- Australia localisation: schema follow-ups identified by the AU
-- localisation audit.
--
-- 1. phone_connections.number_type gains 'mobile' — Twilio splits AU (and
--    most non-NANP countries') inventory into separate local/mobile pools,
--    unlike the US where one "local" pool covers both. Existing rows are
--    unaffected; this only widens what future rows may hold.
alter table phone_connections drop constraint if exists phone_connections_number_type_check;
alter table phone_connections add constraint phone_connections_number_type_check
  check (number_type in ('local', 'mobile', 'tollfree'));

-- 2. toll_free_verifications.business_country defaulted to 'US' — this
-- table backs a US-only Twilio compliance program (no AU equivalent) that
-- the product no longer surfaces in the UI, but the column default should
-- still reflect Ringly's actual market rather than a stale US assumption,
-- in case this flow is ever revisited for US expansion.
alter table toll_free_verifications alter column business_country set default 'AU';
