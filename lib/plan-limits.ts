import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlan, isPlanId, type PlanId } from "@/lib/plans";

// Server-side plan enforcement — the pricing page and billing dashboard only
// display these numbers, this is what actually holds the line. Every check
// here reads plan_id straight from the businesses row (never trusts a
// client-submitted plan) and counts real rows, not cached/displayed totals.

function monthStartIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

export async function getBusinessPlanId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<PlanId> {
  const { data } = await supabase
    .from("businesses")
    .select("plan_id")
    .eq("id", businessId)
    .maybeSingle();
  const raw = data?.plan_id as string | undefined;
  return raw && isPlanId(raw) ? raw : "free";
}

// Free's hard 45-minutes-a-month cap (requirement: "the Free tier cannot
// exceed 45 minutes of calls per billing month"). Free has no Stripe
// subscription, so "billing month" here is the calendar month — the same
// fallback getBillingOverview uses when there's no Stripe period to anchor
// to. Measured by summed call duration, not call count, so a handful of
// long calls hits the cap the same as many short ones.
export async function hasReachedMonthlyMinutesCap(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<boolean> {
  const planId = await getBusinessPlanId(supabase, businessId);
  const cap = getPlan(planId).minutesCap;
  if (cap === null) return false;

  const { data, error } = await supabase
    .from("calls")
    .select("duration_seconds")
    .eq("business_id", businessId)
    .eq("is_demo", false)
    .gte("created_at", monthStartIso());
  if (error) {
    console.error("[hasReachedMonthlyMinutesCap] calls query failed:", error);
    return false; // fail open — never block a caller over our own query error
  }
  const totalSeconds = (data ?? []).reduce((sum, c) => sum + (c.duration_seconds ?? 0), 0);
  return totalSeconds >= cap * 60;
}

export async function hasReachedCalendarLimit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<{ limited: true; limit: number } | { limited: false }> {
  const planId = await getBusinessPlanId(supabase, businessId);
  const limit = getPlan(planId).calendarLimit;
  if (limit === null) return { limited: false };

  const { count, error } = await supabase
    .from("calendar_connections")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .neq("status", "disconnected");
  if (error) {
    console.error("[hasReachedCalendarLimit] count failed:", error);
    return { limited: false };
  }
  return (count ?? 0) >= limit ? { limited: true, limit } : { limited: false };
}

export async function hasReachedPhoneLimit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<{ limited: true; limit: number } | { limited: false }> {
  const planId = await getBusinessPlanId(supabase, businessId);
  const limit = getPlan(planId).phoneLimit;
  if (limit === null) return { limited: false };

  const { count, error } = await supabase
    .from("phone_connections")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .in("status", ["connecting", "connected"]);
  if (error) {
    console.error("[hasReachedPhoneLimit] count failed:", error);
    return { limited: false };
  }
  return (count ?? 0) >= limit ? { limited: true, limit } : { limited: false };
}
