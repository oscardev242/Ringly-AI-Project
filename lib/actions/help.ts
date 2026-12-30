"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getPhoneStatus } from "@/lib/actions/phone";
import { listCalendarConnections } from "@/lib/actions/calendar";
import { getBusinessKnowledge } from "@/lib/actions/business-knowledge";
import { getBillingOverview } from "@/lib/actions/billing";
import { sendHelpRequestEmail, type HelpRequest } from "@/lib/email";

export type ActionState = { error: string } | { success: true } | undefined;

export type SetupStatus = {
  calendarConnected: boolean;
  phoneConnected: boolean;
  phoneNumber: string | null;
  receptionistLive: boolean;
  textsReady: boolean;
  textsDetail: string;
  businessDetailsAdded: boolean;
  minutesUsed: number;
  minutesIncluded: number | null;
};

export type RecentCall = {
  id: string;
  callerLabel: string;
  outcomeLabel: string;
  createdAt: string;
};

export type SupportMessage = {
  id: string;
  category: "problem" | "question" | "billing" | "idea";
  message: string;
  status: "sent" | "read" | "replied";
  reply: string | null;
  createdAt: string;
};

export type HelpPageData = {
  businessName: string;
  status: SetupStatus;
  recentCalls: RecentCall[];
  messages: SupportMessage[];
};

const OUTCOME_LABEL: Record<string, string> = {
  booked: "booked an appointment",
  message_taken: "message taken",
  transferred: "put through to you",
  emergency: "flagged as an emergency",
  spam: "marked as spam",
  no_action: "no action needed",
  unknown: "unclear outcome",
};

// Shared by the page (render) and sendHelpRequest (the "include my setup
// status" checkbox) so the two never drift — one real read of the
// business's actual state, not two copies of the same logic.
async function readSetupStatus(businessId: string): Promise<SetupStatus> {
  const supabase = await createClient();

  const [calendarResult, phoneStatusResult, knowledgeResult, billingResult, { data: phoneConnection }] =
    await Promise.all([
      listCalendarConnections(),
      getPhoneStatus(),
      getBusinessKnowledge(),
      getBillingOverview(),
      supabase
        .from("phone_connections")
        .select("id, number_type")
        .eq("business_id", businessId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

  const calendarConnected =
    !("error" in calendarResult) && calendarResult.connections.some((c) => c.status === "connected");

  const phoneStatus =
    "error" in phoneStatusResult
      ? { phoneNumber: null, phoneConnectionStatus: "pending", agentStatus: null }
      : phoneStatusResult;
  const phoneConnected = phoneStatus.phoneConnectionStatus === "connected";
  const receptionistLive = phoneStatus.agentStatus === "active";

  let textsReady = false;
  let textsDetail = "Connect a phone number first";
  if (phoneConnected) {
    if (phoneConnection?.number_type === "tollfree") {
      const { data: verification } = await supabase
        .from("toll_free_verifications")
        .select("status")
        .eq("phone_connection_id", phoneConnection.id)
        .order("submitted_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      switch (verification?.status) {
        case "approved":
          textsReady = true;
          textsDetail = "Your number can send texts";
          break;
        case "pending":
          textsDetail = "Waiting on carrier verification";
          break;
        case "rejected":
          textsDetail = "Carrier verification was rejected — needs resubmitting";
          break;
        case "action_required":
          textsDetail = "Carrier verification needs more information";
          break;
        default:
          textsDetail = "Submit carrier verification before sending texts";
      }
    } else {
      textsReady = true;
      textsDetail = "Your number can send texts";
    }
  }

  const businessDetailsAdded =
    !("error" in knowledgeResult) &&
    knowledgeResult.whatYouDo.trim().length > 0 &&
    knowledgeResult.services.length > 0;

  const minutesUsed = "error" in billingResult ? 0 : billingResult.usageMinutes;
  const minutesIncluded = "error" in billingResult ? null : billingResult.entitlements.minutesIncluded;

  return {
    calendarConnected,
    phoneConnected,
    phoneNumber: phoneStatus.phoneNumber,
    receptionistLive,
    textsReady,
    textsDetail,
    businessDetailsAdded,
    minutesUsed,
    minutesIncluded,
  };
}

function statusSnapshotText(status: SetupStatus): string {
  return [
    `Calendar: ${status.calendarConnected ? "connected" : "not connected"}`,
    `Phone number: ${status.phoneConnected ? status.phoneNumber ?? "connected" : "not connected"}`,
    `AI receptionist: ${status.receptionistLive ? "live and answering" : "not live"}`,
    `Texts: ${status.textsDetail}`,
    `Business details: ${status.businessDetailsAdded ? "added" : "not added"}`,
    `Minutes used: ${status.minutesUsed}${status.minutesIncluded !== null ? ` of ${status.minutesIncluded}` : ""} this month`,
  ].join("\n");
}

export async function getHelpPageData(): Promise<HelpPageData | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();

  const [status, { data: calls }, { data: messages }] = await Promise.all([
    readSetupStatus(membership.businessId),
    supabase
      .from("calls")
      .select("id, from_number, outcome, created_at")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("support_messages")
      .select("id, category, message, status, reply, created_at")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const phones = (calls ?? []).map((c) => c.from_number).filter((p): p is string => Boolean(p));
  const { data: customers } =
    phones.length > 0
      ? await supabase
          .from("customers")
          .select("phone, name")
          .eq("business_id", membership.businessId)
          .in("phone", phones)
      : { data: [] };
  const nameByPhone = new Map((customers ?? []).map((c) => [c.phone, c.name]));

  const recentCalls: RecentCall[] = (calls ?? []).map((c) => ({
    id: c.id,
    callerLabel: (c.from_number && nameByPhone.get(c.from_number)) || c.from_number || "Unknown number",
    outcomeLabel: OUTCOME_LABEL[c.outcome] ?? c.outcome,
    createdAt: c.created_at,
  }));

  return {
    businessName: membership.businessName,
    status,
    recentCalls,
    messages: (messages ?? []).map((m) => ({
      id: m.id,
      category: m.category as SupportMessage["category"],
      message: m.message,
      status: m.status as SupportMessage["status"],
      reply: m.reply,
      createdAt: m.created_at,
    })),
  };
}

export async function sendHelpRequest(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const category = String(formData.get("category") ?? "");
  const message = String(formData.get("message") ?? "").trim();
  const includeStatus = formData.get("includeStatus") === "on";
  const relatedCallId = formData.get("relatedCallId") ? String(formData.get("relatedCallId")) : null;

  if (!["problem", "question", "billing", "idea"].includes(category)) {
    return { error: "Choose what this is about." };
  }
  if (!message) {
    return { error: "Write what's going on before sending." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const senderName =
    [user.user_metadata?.first_name, user.user_metadata?.last_name].filter(Boolean).join(" ") ||
    membership.firstName ||
    user.email ||
    "A Ringly customer";

  let statusSnapshot: string | null = null;
  let relatedCall: HelpRequest["relatedCall"] = null;

  const [status, relatedCallRow] = await Promise.all([
    includeStatus ? readSetupStatus(membership.businessId) : Promise.resolve(null),
    relatedCallId
      ? supabase
          .from("calls")
          .select("from_number, created_at")
          .eq("id", relatedCallId)
          .eq("business_id", membership.businessId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (status) statusSnapshot = statusSnapshotText(status);
  if (relatedCallRow.data) {
    relatedCall = {
      caller: relatedCallRow.data.from_number ?? "Unknown number",
      createdAt: relatedCallRow.data.created_at,
    };
  }

  const emailResult = await sendHelpRequestEmail({
    businessName: membership.businessName,
    senderName,
    senderEmail: user.email ?? "",
    category: category as HelpRequest["category"],
    message,
    statusSnapshot,
    relatedCall,
  });

  if ("error" in emailResult) return emailResult;

  const { error: insertError } = await supabase.from("support_messages").insert({
    business_id: membership.businessId,
    sent_by: user.id,
    category,
    message,
    included_status: includeStatus,
    related_call_id: relatedCallId,
  });
  if (insertError) {
    console.error("[sendHelpRequest] insert failed:", insertError);
    // The email already went out — the team got the message even though
    // the thread history row failed to save, so don't tell the sender it
    // failed outright.
  }

  revalidatePath("/help");
  return { success: true };
}
