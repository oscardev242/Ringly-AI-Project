// Canonical plan/price list — the single source of truth for both the
// marketing pricing section and the signup flow. Placeholder prices only
// (real pricing still pending from the business owner); swap the numbers
// here and nothing else needs to change to pick it up.
//
// Enterprise has no self-serve Stripe price — it's custom pricing arranged
// by the sales team (see lib/email.ts's sendEnterpriseLeadEmail), so it's
// excluded from PaidPlanId and never passed to Stripe checkout.
export type PlanId = "solo" | "pro" | "premier" | "enterprise";
export type PaidPlanId = "solo" | "pro" | "premier";

export type Plan = {
  id: PlanId;
  name: string;
  monthlyPrice: number | null; // null = custom/contact sales
  blurb: string;
  features: string[];
  best: boolean;
  // Included call-minutes per billing period. A "message" in the marketing
  // copy is one call-minute, text, or email (see features[]); minutes are
  // the only one of those we actually meter today (see getBillingOverview).
  // null = custom/no fixed cap (Enterprise only).
  includedMinutes: number | null;
};

export const TRIAL_DAYS = 7;

export const PLANS: Plan[] = [
  {
    id: "solo",
    name: "Solo",
    monthlyPrice: 128,
    blurb: "One calendar and missed-call text-back.",
    features: ["500 messages a month", "One calendar", "Missed-call text-back"],
    best: false,
    includedMinutes: 500,
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPrice: 258,
    blurb: "The whole team, emergencies put through, review requests.",
    features: [
      "2,000 messages a month",
      "Calendars for the whole team",
      "Emergency calls put through",
      "Email and text inbox",
      "Reminders and review requests",
    ],
    best: true,
    includedMinutes: 2000,
  },
  {
    id: "premier",
    name: "Premier",
    monthlyPrice: 581,
    blurb: "Several locations, set up with you.",
    features: [
      "6,000 messages a month",
      "A number for each location",
      "Priority support",
      "We set it up with you",
    ],
    best: false,
    includedMinutes: 6000,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyPrice: null,
    blurb: "Custom volume and terms for larger, multi-location operations.",
    features: [
      "Custom message volume",
      "Dedicated onboarding",
      "Custom contract and billing",
    ],
    best: false,
    includedMinutes: null,
  },
];

export function isPlanId(value: string): value is PlanId {
  return PLANS.some((p) => p.id === value);
}

export function isPaidPlanId(id: PlanId): id is PaidPlanId {
  return id !== "enterprise";
}

export function getPlan(id: PlanId): Plan {
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) throw new Error(`Unknown plan id: ${id}`);
  return plan;
}
