// Canonical plan/price list — the single source of truth for the marketing
// pricing section, the signup flow, the billing dashboard, and server-side
// enforcement (see lib/plan-limits.ts). No free-trial on any paid plan —
// Free is its own permanent, standalone tier, not a trial.
//
// Custom has no self-serve Stripe price — it's arranged by the sales team
// (see lib/email.ts's sendCustomPlanLeadEmail), so it's excluded from
// PaidPlanId and never passed to Stripe checkout. Free also has no Stripe
// price — it's provisioned directly with no payment step at all.
export type PlanId = "free" | "growth" | "pro" | "enterprise" | "custom";
export type PaidPlanId = "growth" | "pro" | "enterprise";

// The currency every monthlyPrice below is denominated in — one constant so
// display code can label prices unambiguously instead of a bare "$", which
// reads as USD or AUD depending who's looking. Stripe checkout itself is
// switched to AUD separately in lib/stripe.ts.
export const PLAN_CURRENCY = "AUD";

export type Plan = {
  id: PlanId;
  name: string;
  monthlyPrice: number | null; // null = custom/contact sales
  blurb: string;
  features: string[];
  best: boolean;
  // Included call-minutes per billing period. null = custom/no fixed cap.
  includedMinutes: number | null;
  // Hard monthly call-minutes cap enforced server-side (see
  // lib/plan-limits.ts). Only Free has one today — null means no cap is
  // enforced.
  minutesCap: number | null;
  // Connection caps enforced server-side at connect/purchase time. null
  // means unlimited (Custom only — everything else has a stated number,
  // even if effectively open-ended like Enterprise's calendars).
  calendarLimit: number | null;
  phoneLimit: number | null;
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthlyPrice: 0,
    blurb: "Try Ringly with a real receptionist, no card required.",
    features: [
      "45 minutes",
      "24/7 AI answering",
      "1 calendar connection",
      "1 phone connection",
      "Default voice agents",
      "Default work flows",
    ],
    best: false,
    includedMinutes: null,
    minutesCap: 45,
    calendarLimit: 1,
    phoneLimit: 1,
  },
  {
    id: "growth",
    name: "Growth",
    monthlyPrice: 249,
    blurb: "24/7 AI answering for a single number and calendar.",
    features: [
      "300 minutes",
      "24/7 AI answering",
      "Default receptionist abilities",
      "3 calendar connections",
      "Default voice agents",
      "1 phone number connection",
    ],
    best: false,
    includedMinutes: 300,
    minutesCap: null,
    calendarLimit: 3,
    phoneLimit: 1,
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPrice: 429,
    blurb: "Custom voice agents and priority support for growing teams.",
    features: [
      "750 minutes",
      "Pro receptionist abilities",
      "Custom voice agents",
      "Priority customer support",
      "10 calendar connections",
      "All receptionist features and personalities",
    ],
    best: true,
    includedMinutes: 750,
    minutesCap: null,
    calendarLimit: 10,
    phoneLimit: 1,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyPrice: 799,
    blurb: "Multi-location coverage with custom analytics and priority support.",
    features: [
      "1,300 minutes",
      "Unlimited calendar connections",
      "5 business phone number connections",
      "Priority support",
      "Pro receptionist abilities",
      "Custom-built metrics and analytics",
      "All receptionist features and personalities + custom",
    ],
    best: false,
    includedMinutes: 1300,
    minutesCap: null,
    calendarLimit: null,
    phoneLimit: 5,
  },
  {
    id: "custom",
    name: "Custom",
    monthlyPrice: null,
    blurb: "Custom volume, terms and a dedicated business portal — arranged with our team.",
    features: [
      "Custom minutes",
      "Custom calendar connections",
      "Custom phone number connections",
      "Custom-built metrics and analytics",
      "All receptionist features and abilities",
      "Custom-designed business portal",
    ],
    best: false,
    includedMinutes: null,
    minutesCap: null,
    calendarLimit: null,
    phoneLimit: null,
  },
];

export function isPlanId(value: string): value is PlanId {
  return PLANS.some((p) => p.id === value);
}

export function isPaidPlanId(id: PlanId): id is PaidPlanId {
  return id === "growth" || id === "pro" || id === "enterprise";
}

export function isFreePlanId(id: PlanId): id is "free" {
  return id === "free";
}

export function getPlan(id: PlanId): Plan {
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) throw new Error(`Unknown plan id: ${id}`);
  return plan;
}
