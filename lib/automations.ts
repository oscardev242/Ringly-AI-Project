import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanId } from "@/lib/plans";

// Shared types, defaults, plan gating and the activity-log helpers for all
// 7 automations. Each automation's `config` is untyped jsonb in the
// `automations` table — the shapes below are what this codebase treats as
// the contract; `getAutomation` always merges saved config over these
// defaults, so a partially-saved or pre-migration row still works.

export type AutomationType =
  | "sms_follow_up"
  | "job_reminders"
  | "post_service_follow_up"
  | "urgent_escalation"
  | "custom_knowledge"
  | "repeat_customer_id"
  | "customer_value"
  | "auto_quoting";

export type SmsFollowUpConfig = {
  delayMinutes: number;
  // Which call outcomes trigger a follow-up text. Defaults to calls that
  // ended without a confirmed booking — a true "we missed you" case.
  triggerOutcomes: string[];
  template: string;
};

export type JobReminderConfig = {
  intervalsMinutes: number[]; // e.g. [1440] = 24h before; a business can add more, not seasonal/maintenance reminders
  template: string;
};

export type PostServiceFollowUpConfig = {
  delayMinutes: number;
  satisfactionTemplate: string;
  reviewLink: string;
  reviewTemplate: string;
};

export type UrgentEscalationConfig = {
  smsEnabled: boolean;
  emailEnabled: boolean;
  contactPhone: string;
  contactEmail: string;
  escalationMinutes: number;
  altContactPhone: string;
  altContactEmail: string;
  keywords: string[];
};

export type CustomKnowledgeConfig = Record<string, never>;
export type RepeatCustomerIdConfig = Record<string, never>;
// No config needed — a quote is always captured as 'needs_review' or
// 'ready' and always sent by an explicit dashboard action (see
// lib/actions/quotes.ts's sendQuote), never auto-texted the moment it's
// generated. The only control this automation has is enabled/disabled.
export type AutoQuotingConfig = Record<string, never>;

export type CustomerValueConfig = {
  highMinCompletedJobs: number;
  lowMaxCalls: number;
  lowMaxAgeDays: number;
};

export type AutomationConfigMap = {
  sms_follow_up: SmsFollowUpConfig;
  job_reminders: JobReminderConfig;
  post_service_follow_up: PostServiceFollowUpConfig;
  urgent_escalation: UrgentEscalationConfig;
  custom_knowledge: CustomKnowledgeConfig;
  repeat_customer_id: RepeatCustomerIdConfig;
  customer_value: CustomerValueConfig;
  auto_quoting: AutoQuotingConfig;
};

export const AUTOMATION_DEFAULTS: AutomationConfigMap = {
  sms_follow_up: {
    delayMinutes: 30,
    triggerOutcomes: ["no_action", "message_taken", "unknown"],
    template:
      "Hi, this is {business_name} — sorry we missed your call. Call us back any time, or reply here and we'll get back to you.",
  },
  job_reminders: {
    intervalsMinutes: [1440],
    template: "Reminder from {business_name}: your appointment is {appointment_time} on {appointment_date}.",
  },
  post_service_follow_up: {
    delayMinutes: 120,
    satisfactionTemplate:
      "Hi, this is {business_name} — thanks for the job today. Were you happy with the work? Reply YES or NO.",
    reviewLink: "",
    reviewTemplate: "Great to hear! If you have a minute, a review helps a lot: {review_link}",
  },
  urgent_escalation: {
    smsEnabled: true,
    emailEnabled: true,
    contactPhone: "",
    contactEmail: "",
    escalationMinutes: 15,
    altContactPhone: "",
    altContactEmail: "",
    keywords: [],
  },
  custom_knowledge: {},
  repeat_customer_id: {},
  auto_quoting: {},
  customer_value: {
    highMinCompletedJobs: 3,
    lowMaxCalls: 1,
    lowMaxAgeDays: 365,
  },
};

export const AUTOMATION_META: Record<AutomationType, { label: string; description: string }> = {
  sms_follow_up: {
    label: "SMS follow-up",
    description: "Texts a caller after a missed call or unresolved enquiry, after a configurable delay.",
  },
  job_reminders: {
    label: "Job reminders",
    description: "Texts customers 24 hours before their booked appointment. Add more reminder times if you want.",
  },
  post_service_follow_up: {
    label: "Post-service follow-up",
    description: "Checks in after a job is marked complete, and asks for a review if the customer was happy.",
  },
  urgent_escalation: {
    label: "Urgent job escalation + alerts",
    description: "Flags emergencies the receptionist hears about and alerts you immediately by SMS/email.",
  },
  custom_knowledge: {
    label: "Custom business knowledge",
    description: "Extra instructions, policies and FAQs the receptionist can draw on when answering calls.",
  },
  repeat_customer_id: {
    label: "Repeat customer identification",
    description: "Recognises returning callers by phone number and gives the receptionist their history.",
  },
  auto_quoting: {
    label: "Automatic quoting",
    description:
      "Lets the receptionist price a job live on the call using the service prices you've set in Business Knowledge, then shows it in your dashboard to review and send.",
  },
  customer_value: {
    label: "Customer value classification",
    description: "Classifies customers as High value, Standard or Lower value based on their real history with you.",
  },
};

// Plan gating per the subscription-tiers spec: Free and Growth both get
// only the two named default workflows (SMS follow-up, job reminders —
// "Default receptionist abilities" in plans.ts, kept in sync with this
// list). Pro, Enterprise and Custom get all 7 ("All receptionist
// abilities/features").
const FREE_AUTOMATIONS: AutomationType[] = ["sms_follow_up", "job_reminders"];
const GROWTH_AUTOMATIONS: AutomationType[] = ["sms_follow_up", "job_reminders"];

export function isAutomationAllowedForPlan(planId: PlanId, type: AutomationType): boolean {
  if (planId === "free") return FREE_AUTOMATIONS.includes(type);
  if (planId === "growth") return GROWTH_AUTOMATIONS.includes(type);
  return true; // pro, enterprise, custom
}

export function allowedAutomationsForPlan(planId: PlanId): AutomationType[] {
  return (Object.keys(AUTOMATION_META) as AutomationType[]).filter((t) =>
    isAutomationAllowedForPlan(planId, t),
  );
}

export type AutomationRow<T extends AutomationType = AutomationType> = {
  type: T;
  enabled: boolean;
  config: AutomationConfigMap[T];
  updatedAt: string | null;
};

export async function getAutomation<T extends AutomationType>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  type: T,
): Promise<AutomationRow<T>> {
  const { data } = await supabase
    .from("automations")
    .select("enabled, config, updated_at")
    .eq("business_id", businessId)
    .eq("automation_type", type)
    .maybeSingle();

  return {
    type,
    enabled: data?.enabled ?? false,
    config: { ...AUTOMATION_DEFAULTS[type], ...(data?.config ?? {}) } as AutomationConfigMap[T],
    updatedAt: data?.updated_at ?? null,
  };
}

export async function getAllAutomations(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
): Promise<AutomationRow[]> {
  const { data } = await supabase
    .from("automations")
    .select("automation_type, enabled, config, updated_at")
    .eq("business_id", businessId);

  const byType = new Map((data ?? []).map((r) => [r.automation_type as AutomationType, r]));
  return (Object.keys(AUTOMATION_META) as AutomationType[]).map((type) => {
    const row = byType.get(type);
    return {
      type,
      enabled: row?.enabled ?? false,
      config: { ...AUTOMATION_DEFAULTS[type], ...(row?.config ?? {}) },
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export async function setAutomation<T extends AutomationType>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  type: T,
  patch: { enabled?: boolean; config?: Partial<AutomationConfigMap[T]> },
): Promise<{ error: string } | { ok: true }> {
  const current = await getAutomation(supabase, businessId, type);
  const nextConfig = { ...current.config, ...(patch.config ?? {}) };
  const { error } = await supabase.from("automations").upsert(
    {
      business_id: businessId,
      automation_type: type,
      enabled: patch.enabled ?? current.enabled,
      config: nextConfig,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "business_id,automation_type" },
  );
  if (error) {
    console.error(`[setAutomation] upsert failed for ${type}:`, error);
    return { error: "Couldn't save this automation's settings." };
  }
  return { ok: true };
}

export type LogRunInput = {
  businessId: string;
  type: AutomationType;
  triggerRef?: string | null;
  runKey?: string;
  customerId?: string | null;
  status: "scheduled" | "sent" | "failed" | "skipped" | "awaiting_reply" | "resolved";
  outcome?: string | null;
  error?: string | null;
  scheduledFor?: string | null;
};

export type LogRunResult = { id: string; duplicate: false } | { duplicate: true };

// The single place every automation writes its activity log AND gets
// duplicate-send protection for free — `automation_runs_dedupe_idx` (one row
// per business+type+trigger_ref+run_key) turns a second attempt into a
// 23505 unique violation instead of a second send, so callers can always
// just call this and check `duplicate`.
export async function logAutomationRun(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  input: LogRunInput,
): Promise<LogRunResult> {
  const { data, error } = await supabase
    .from("automation_runs")
    .insert({
      business_id: input.businessId,
      automation_type: input.type,
      trigger_ref: input.triggerRef ?? null,
      run_key: input.runKey ?? "default",
      customer_id: input.customerId ?? null,
      status: input.status,
      outcome: input.outcome ?? null,
      error: input.error ?? null,
      scheduled_for: input.scheduledFor ?? null,
      executed_at: input.status === "scheduled" || input.status === "awaiting_reply" ? null : new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") return { duplicate: true };
    console.error(`[logAutomationRun] insert failed for ${input.type}:`, error);
    return { duplicate: true }; // fail safe — never let a logging error cause a duplicate send
  }
  return { id: data.id, duplicate: false };
}

// Called when an appointment is cancelled or rescheduled — a reminder row
// still `scheduled`/`awaiting_reply` for it is stale (wrong time, or
// shouldn't send at all anymore), and a `failed` one (e.g. a transient
// provider outage) would otherwise permanently block a retry: the dedupe
// index (business, type, trigger_ref, run_key) is keyed by existence alone,
// not status, so any of these three left behind suppresses that interval
// for this appointment forever, reschedule or not. `resolved` rows (a reply
// already handled) are intentionally left alone — that's real history, not
// something a reschedule should erase.
export async function clearPendingRunsForTrigger(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  type: AutomationType,
  triggerRef: string,
  excludeRunId?: string,
): Promise<void> {
  let query = supabase
    .from("automation_runs")
    .delete()
    .eq("business_id", businessId)
    .eq("automation_type", type)
    .eq("trigger_ref", triggerRef)
    .in("status", ["scheduled", "awaiting_reply", "failed"]);
  // Lets a caller that's about to resolve one specific run itself (e.g. the
  // SMS reply handler marking "cancelled_by_customer") exclude that run from
  // this sweep, so its own resolution isn't wiped out immediately after by
  // the cleanup this function does for every *other* pending run on the same
  // trigger. Omitted by callers with no specific run to preserve (e.g. a
  // staff-initiated cancel from the dashboard).
  if (excludeRunId) query = query.neq("id", excludeRunId);
  const { error } = await query;
  if (error) console.error(`[clearPendingRunsForTrigger] delete failed for ${type}:`, error);
}

export async function updateAutomationRun(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  runId: string,
  patch: { status?: LogRunInput["status"]; outcome?: string | null; error?: string | null },
): Promise<void> {
  const update: Record<string, unknown> = { ...patch };
  if (patch.status && patch.status !== "scheduled" && patch.status !== "awaiting_reply") {
    update.executed_at = new Date().toISOString();
  }
  const { error } = await supabase.from("automation_runs").update(update).eq("id", runId);
  if (error) console.error("[updateAutomationRun] update failed:", error);
}

// Merge-field rendering shared by every template above — plain
// {token} substitution, no templating engine needed for this small a set.
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);
}

// Every automation SMS send points its delivery-status callback here, so
// `app/api/webhooks/twilio/sms-status/route.ts` can mark the matching
// automation_runs row delivered/failed.
export function smsStatusCallbackUrl(): string {
  return `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/twilio/sms-status`;
}
