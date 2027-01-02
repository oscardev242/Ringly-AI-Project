import "server-only";
import Stripe from "stripe";
import type { PaidPlanId } from "@/lib/plans";

// Prefers the test-mode secret when set, so local/dev work never touches
// the live Stripe account unless the _TEST vars are cleared.
const secretKey = process.env.STRIPE_SECRET_KEY_TEST || process.env.STRIPE_SECRET_KEY;
if (!secretKey) {
  throw new Error("Missing STRIPE_SECRET_KEY (or STRIPE_SECRET_KEY_TEST) in .env.local.");
}

export const stripe = new Stripe(secretKey, {
  apiVersion: "2026-12-16.endive",
});

export function isTestMode(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY_TEST);
}

// The webhook route needs this directly (constructEvent takes the raw
// secret, not the Stripe client).
export function webhookSecret(): string {
  const value = process.env.STRIPE_WEBHOOK_SECRET_TEST || process.env.STRIPE_WEBHOOK_SECRET;
  if (!value) {
    throw new Error("Missing STRIPE_WEBHOOK_SECRET (or STRIPE_WEBHOOK_SECRET_TEST) in .env.local.");
  }
  return value;
}

// AUD is the currency for every new checkout — Ringly's live Stripe prices
// predate the AU localisation and are USD, which the legacy env vars below
// still point at for any subscriber already on one. These AUD env vars are
// not yet set in this environment — the AUD Price objects need to be
// created in the Stripe dashboard first (see the AU localisation report);
// getPriceId throws until then, same as it always has for a missing Price.
const PRICE_ENV: Record<PaidPlanId, string> = {
  growth: "STRIPE_PRICE_GROWTH_AUD",
  pro: "STRIPE_PRICE_PRO_AUD",
  enterprise: "STRIPE_PRICE_ENTERPRISE_AUD",
};

// The original USD Price ids — kept so planIdForPrice still recognizes a
// subscription any pre-AUD customer is already on. Never deleted, never
// written to by new checkouts.
const LEGACY_USD_PRICE_ENV: Record<PaidPlanId, string> = {
  growth: "STRIPE_PRICE_GROWTH",
  pro: "STRIPE_PRICE_PRO",
  enterprise: "STRIPE_PRICE_ENTERPRISE",
};

// Looks up the Stripe Price id for a plan from env — never trust a
// client-submitted price or amount. Prefers the AUD Price; while the AUD
// env vars are still unset (they are, as of this change — the AUD Price
// objects don't exist in Stripe yet), falls back to the legacy USD Price so
// checkout keeps working rather than breaking the moment this shipped.
// Throws only if neither exists. Enterprise has no Price — it's arranged by
// sales, never passed here.
export function getPriceId(planId: PaidPlanId): string {
  const envVar = PRICE_ENV[planId];
  const value = process.env[envVar] || process.env[LEGACY_USD_PRICE_ENV[planId]];
  if (!value) {
    throw new Error(
      `Missing ${envVar} (or the legacy ${LEGACY_USD_PRICE_ENV[planId]}) — create a Stripe Price for the ${planId} plan and set it in .env.local.`,
    );
  }
  return value;
}

// Inverse of getPriceId — used to keep businesses.plan_id in sync with
// whatever price a subscription actually has, no matter which path changed
// it (our own upgrade/downgrade action, the Stripe Customer Portal, or a
// change made directly in the Stripe Dashboard). Checks both the new AUD
// Price ids and the legacy USD ones, so an existing USD subscriber's
// webhook events still resolve to the right plan.
export function planIdForPrice(priceId: string): PaidPlanId | null {
  for (const planId of Object.keys(PRICE_ENV) as PaidPlanId[]) {
    if (process.env[PRICE_ENV[planId]] === priceId) return planId;
    if (process.env[LEGACY_USD_PRICE_ENV[planId]] === priceId) return planId;
  }
  return null;
}
