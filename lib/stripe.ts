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

const PRICE_ENV: Record<PaidPlanId, string> = {
  growth: "STRIPE_PRICE_GROWTH",
  pro: "STRIPE_PRICE_PRO",
  enterprise: "STRIPE_PRICE_ENTERPRISE",
};

// Looks up the Stripe Price id for a plan from env — never trust a
// client-submitted price or amount. Throws loudly if the Price hasn't been
// created yet, rather than silently falling back to anything. Enterprise
// has no Price — it's arranged by sales, never passed here.
export function getPriceId(planId: PaidPlanId): string {
  const envVar = PRICE_ENV[planId];
  const value = process.env[envVar];
  if (!value) {
    throw new Error(
      `Missing ${envVar} — create a Stripe Price for the ${planId} plan and set ${envVar} in .env.local.`,
    );
  }
  return value;
}

// Inverse of getPriceId — used to keep businesses.plan_id in sync with
// whatever price a subscription actually has, no matter which path changed
// it (our own upgrade/downgrade action, the Stripe Customer Portal, or a
// change made directly in the Stripe Dashboard).
export function planIdForPrice(priceId: string): PaidPlanId | null {
  for (const planId of Object.keys(PRICE_ENV) as PaidPlanId[]) {
    if (process.env[PRICE_ENV[planId]] === priceId) return planId;
  }
  return null;
}
