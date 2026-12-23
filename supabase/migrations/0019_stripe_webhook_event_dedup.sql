-- Phase 4 audit: the Stripe webhook handler had no event.id dedup — each
-- handler branch happened to be incidentally idempotent on its own, but
-- that was never guaranteed (e.g. handlePaymentLinkCheckout creates a brand
-- new Supabase Auth user + business on every call; Stripe's own docs say a
-- webhook consumer must handle a redelivered event, not just rely on
-- Stripe's retry-only-on-failure behavior). One row per processed event id,
-- used purely as a dedup ledger — no business_id, since some events (a
-- payment-link checkout) create the business rather than already knowing
-- it. Service-role (the webhook handler) only; no authenticated user has
-- any legitimate reason to read this table, so RLS is enabled with no
-- policies at all, same default-deny posture as every other internal table.
create table if not exists stripe_webhook_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

alter table stripe_webhook_events enable row level security;
