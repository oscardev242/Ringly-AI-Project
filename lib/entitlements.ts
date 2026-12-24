import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlan, type PlanId } from "@/lib/plans";
import { allowedAutomationsForPlan, type AutomationType } from "@/lib/automations";
import { getBusinessPlanId } from "@/lib/plan-limits";

// Single source of truth for "what does this plan unlock" — every other
// entitlement check (plan-limits.ts's connection counters, automations.ts's
// per-workflow gating, and the feature flags below) is read through here so
// there is exactly one place that encodes the plan structure from the
// subscription-tiers spec. This shape has no secrets in it — it's safe to
// send straight to the client for rendering (locked badges, the billing
// page, the upgrade popup's copy).
export type PlanEntitlements = {
  planId: PlanId;
  planName: string;
  monthlyPrice: number | null;
  minutesIncluded: number | null;
  minutesCap: number | null;
  calendarLimit: number | null;
  phoneLimit: number | null;
  automations: AutomationType[];
  customVoiceAgents: boolean;
  prioritySupport: boolean;
  customAnalytics: boolean;
  customPortal: boolean;
};

// Custom voice-agent creation and priority support: Pro, Enterprise and
// Custom only (spec: Free/Growth both say "Cannot create custom voice
// agents" / "No custom voice-agent creation"; priority support first
// appears at Pro). Custom analytics/custom portal: Enterprise and Custom
// only (spec: "Custom-built metrics and analytics" / "Custom-designed
// business portal" are not listed for Pro).
function computeEntitlements(planId: PlanId): PlanEntitlements {
  const plan = getPlan(planId);
  const tier3Plus = planId === "pro" || planId === "enterprise" || planId === "custom";
  const tier4Plus = planId === "enterprise" || planId === "custom";
  return {
    planId,
    planName: plan.name,
    monthlyPrice: plan.monthlyPrice,
    minutesIncluded: plan.includedMinutes,
    minutesCap: plan.minutesCap,
    calendarLimit: plan.calendarLimit,
    phoneLimit: plan.phoneLimit,
    automations: allowedAutomationsForPlan(planId),
    customVoiceAgents: tier3Plus,
    prioritySupport: tier3Plus,
    customAnalytics: tier4Plus,
    customPortal: tier4Plus,
  };
}

export function getEntitlementsForPlan(planId: PlanId): PlanEntitlements {
  return computeEntitlements(planId);
}

// Reads the business's actual plan straight from its `businesses` row via
// getBusinessPlanId (never a client-submitted value, falls back to "free"
// for a missing/unknown/expired plan_id) and returns its entitlements.
export async function getEntitlementsForBusiness(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<PlanEntitlements> {
  const planId = await getBusinessPlanId(supabase, businessId);
  return computeEntitlements(planId);
}

export function canCreateCustomVoiceAgent(planId: PlanId): boolean {
  return computeEntitlements(planId).customVoiceAgents;
}

export function canAccessCustomAnalytics(planId: PlanId): boolean {
  return computeEntitlements(planId).customAnalytics;
}

// The minimum plan that unlocks a given feature — drives the upgrade
// popup's "Upgrade to X" copy without hand-maintaining a second map.
const PLAN_ORDER: PlanId[] = ["free", "growth", "pro", "enterprise", "custom"];

export function minimumPlanFor(feature: "customVoiceAgents" | "customAnalytics" | "customPortal" | "prioritySupport"): PlanId {
  for (const planId of PLAN_ORDER) {
    if (computeEntitlements(planId)[feature]) return planId;
  }
  return "custom";
}

export function minimumPlanForAutomation(type: AutomationType): PlanId {
  for (const planId of PLAN_ORDER) {
    if (allowedAutomationsForPlan(planId).includes(type)) return planId;
  }
  return "custom";
}
