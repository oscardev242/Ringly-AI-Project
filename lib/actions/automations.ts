"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getBusinessPlanId } from "@/lib/plan-limits";
import {
  AUTOMATION_META,
  getAllAutomations,
  setAutomation,
  isAutomationAllowedForPlan,
  type AutomationType,
  type AutomationConfigMap,
} from "@/lib/automations";
import { minimumPlanForAutomation } from "@/lib/entitlements";
import type { PlanId } from "@/lib/plans";

export type ActionState = { error: string } | { success: true } | undefined;

export type AutomationRunSummary = {
  id: string;
  automationType: AutomationType;
  status: string;
  outcome: string | null;
  error: string | null;
  createdAt: string;
  executedAt: string | null;
};

export type AutomationCardData = {
  type: AutomationType;
  label: string;
  description: string;
  enabled: boolean;
  allowed: boolean;
  currentPlanId: PlanId;
  minPlanId: PlanId;
  config: AutomationConfigMap[AutomationType];
  updatedAt: string | null;
  recentRuns: AutomationRunSummary[];
};

export type UrgentAlertRow = {
  id: string;
  customerName: string | null;
  customerPhone: string | null;
  address: string | null;
  jobType: string | null;
  reason: string | null;
  status: "open" | "escalated" | "resolved";
  alertedAt: string;
  escalatedAt: string | null;
  resolvedAt: string | null;
};

export async function listAutomationCards(): Promise<AutomationCardData[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [planId, automations, { data: runs }] = await Promise.all([
    getBusinessPlanId(supabase, membership.businessId),
    getAllAutomations(supabase, membership.businessId),
    supabase
      .from("automation_runs")
      .select("id, automation_type, status, outcome, error, created_at, executed_at")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const runsByType = new Map<AutomationType, AutomationRunSummary[]>();
  for (const r of runs ?? []) {
    const list = runsByType.get(r.automation_type as AutomationType) ?? [];
    if (list.length < 5) {
      list.push({
        id: r.id,
        automationType: r.automation_type,
        status: r.status,
        outcome: r.outcome,
        error: r.error,
        createdAt: r.created_at,
        executedAt: r.executed_at,
      });
    }
    runsByType.set(r.automation_type as AutomationType, list);
  }

  return automations.map((a) => ({
    type: a.type,
    label: AUTOMATION_META[a.type].label,
    description: AUTOMATION_META[a.type].description,
    enabled: a.enabled,
    allowed: isAutomationAllowedForPlan(planId, a.type),
    currentPlanId: planId,
    minPlanId: minimumPlanForAutomation(a.type),
    config: a.config,
    updatedAt: a.updatedAt,
    recentRuns: runsByType.get(a.type) ?? [],
  }));
}

function requireOwner(role: string | undefined): string | null {
  if (role !== "owner") return "Only the business owner can change automation settings.";
  return null;
}

export async function setAutomationEnabled(type: AutomationType, enabled: boolean): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  const roleError = requireOwner(membership.role);
  if (roleError) return { error: roleError };

  const supabase = await createClient();
  const planId = await getBusinessPlanId(supabase, membership.businessId);
  if (enabled && !isAutomationAllowedForPlan(planId, type)) {
    return { error: "This automation isn't included on your current plan." };
  }

  const result = await setAutomation(supabase, membership.businessId, type, { enabled });
  if ("error" in result) return result;

  revalidatePath("/automations");
  return { success: true };
}

export async function saveAutomationConfig(
  type: AutomationType,
  config: Partial<AutomationConfigMap[AutomationType]>,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  const roleError = requireOwner(membership.role);
  if (roleError) return { error: roleError };

  const supabase = await createClient();
  const result = await setAutomation(supabase, membership.businessId, type, { config });
  if ("error" in result) return result;

  revalidatePath("/automations");
  return { success: true };
}

export async function listUrgentAlerts(): Promise<UrgentAlertRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("urgent_alerts")
    .select("id, customer_name, customer_phone, address, job_type, reason, status, alerted_at, escalated_at, resolved_at")
    .eq("business_id", membership.businessId)
    .order("alerted_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("[listUrgentAlerts] query failed:", error);
    return { error: "Couldn't load urgent alerts." };
  }

  return (data ?? []).map((a) => ({
    id: a.id,
    customerName: a.customer_name,
    customerPhone: a.customer_phone,
    address: a.address,
    jobType: a.job_type,
    reason: a.reason,
    status: a.status,
    alertedAt: a.alerted_at,
    escalatedAt: a.escalated_at,
    resolvedAt: a.resolved_at,
  }));
}

export async function resolveUrgentAlert(alertId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner" && membership.role !== "staff") {
    return { error: "Only staff or the owner can resolve alerts." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("urgent_alerts")
    .update({ status: "resolved", resolved_at: new Date().toISOString() })
    .eq("id", alertId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[resolveUrgentAlert] update failed:", error);
    return { error: "Couldn't resolve this alert." };
  }

  revalidatePath("/automations");
  return { success: true };
}
