import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CustomerValueConfig } from "@/lib/automations";

export type ValueTier = "high" | "standard" | "low" | "unknown";

export type ValueSignals = {
  completedJobs: number;
  totalCalls: number;
  daysSinceLastInteraction: number | null; // null = no interaction on record
};

// Pure classification — no protected personal characteristics, no spend
// figure (none exists anywhere in this app: no job price is ever recorded,
// so this never fabricates one). Inputs are exactly: how many jobs this
// customer has actually completed, how many times they've called, and how
// long it's been since they last interacted. "High value" is a track record
// of real completed business, not a one-off big spender guess.
export function classifyCustomerValue(
  signals: ValueSignals,
  config: CustomerValueConfig,
): { tier: ValueTier; reason: string } {
  if (signals.completedJobs === 0 && signals.totalCalls === 0 && signals.daysSinceLastInteraction === null) {
    return { tier: "unknown", reason: "No calls or jobs on record yet." };
  }
  if (signals.completedJobs >= config.highMinCompletedJobs) {
    return {
      tier: "high",
      reason: `${signals.completedJobs} completed jobs on record (threshold: ${config.highMinCompletedJobs}).`,
    };
  }
  const stale =
    signals.daysSinceLastInteraction === null || signals.daysSinceLastInteraction >= config.lowMaxAgeDays;
  if (signals.totalCalls <= config.lowMaxCalls && stale) {
    return {
      tier: "low",
      reason:
        signals.daysSinceLastInteraction === null
          ? `${signals.totalCalls} call(s) on record, no booked job yet.`
          : `${signals.totalCalls} call(s) on record, last heard from ${signals.daysSinceLastInteraction} days ago.`,
    };
  }
  return {
    tier: "standard",
    reason: `${signals.completedJobs} completed job(s), ${signals.totalCalls} call(s) on record.`,
  };
}

// Reads the real signals for one customer and updates their stored tier —
// skipped entirely if staff have manually overridden it. Called after an
// appointment is completed/cancelled or a new call lands for this customer.
export async function recomputeCustomerValueTier(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  customerId: string,
  config: CustomerValueConfig,
): Promise<void> {
  const { data: customer } = await supabase
    .from("customers")
    .select("value_tier_override")
    .eq("id", customerId)
    .maybeSingle();
  if (!customer || customer.value_tier_override) return;

  const [{ count: completedJobs }, { count: totalCalls }, { data: lastCall }, { data: lastAppointment }] =
    await Promise.all([
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .eq("status", "completed"),
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .eq("customer_id", customerId),
      supabase
        .from("calls")
        .select("created_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("appointments")
        .select("starts_at")
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("starts_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const lastDates = [lastCall?.created_at, lastAppointment?.starts_at].filter(Boolean) as string[];
  const mostRecent = lastDates.length
    ? lastDates.reduce((a, b) => (new Date(a) > new Date(b) ? a : b))
    : null;
  const daysSinceLastInteraction = mostRecent
    ? Math.floor((Date.now() - new Date(mostRecent).getTime()) / 86_400_000)
    : null;

  const { tier, reason } = classifyCustomerValue(
    { completedJobs: completedJobs ?? 0, totalCalls: totalCalls ?? 0, daysSinceLastInteraction },
    config,
  );

  const { error } = await supabase
    .from("customers")
    .update({ value_tier: tier, value_tier_reason: reason, updated_at: new Date().toISOString() })
    .eq("id", customerId);
  if (error) console.error("[recomputeCustomerValueTier] update failed:", error);
}
