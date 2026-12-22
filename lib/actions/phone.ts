"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentMembership } from "@/lib/current-business";
import {
  createRetellLlm,
  updateRetellLlm,
  createAgent,
  updateAgent,
  getAgent,
  deleteAgent,
  deleteRetellLlm,
  listVoices,
  createWebCall,
  transferCallTool,
  bookAppointmentTool,
  saveCallerDetailsTool,
  RetellApiError,
  type TransferCallTool,
  type CustomTool,
  type RetellVoice,
} from "@/lib/retell";
import { formatNowInTimeZone } from "@/lib/timezone";
import {
  searchAvailableUsNumbers,
  purchasePhoneNumber,
  getUsNumberPricing,
  type AvailableNumber,
  type UsNumberPricing,
  type UsNumberType,
} from "@/lib/twilio";
import { buildAgentPrompt, type PromptBusinessRow } from "@/lib/retell-prompt";
import { CALL_ANALYSIS_FIELDS } from "@/lib/retell-analysis-fields";
import { hasReachedPhoneLimit, getBusinessPlanId } from "@/lib/plan-limits";
import { getPlan, type PlanId } from "@/lib/plans";

const PLAN_ORDER: PlanId[] = ["free", "growth", "pro", "enterprise", "custom"];
function minimumPlanForMorePhoneNumbers(currentPlanId: PlanId): PlanId {
  const currentLimit = getPlan(currentPlanId).phoneLimit;
  for (const planId of PLAN_ORDER) {
    const limit = getPlan(planId).phoneLimit;
    if (limit === null || (currentLimit !== null && limit > currentLimit)) return planId;
  }
  return "custom";
}
import { buildKnowledgeFaqsText } from "@/lib/knowledge-text";
import type { ServiceDraft, FaqDraft, KnowledgeDraft } from "@/lib/actions/knowledge-assistant";

export type ActionState = { error: string } | undefined;

type BusinessRow = PromptBusinessRow;

// Best-effort US formatting → E.164. Business `phone` is free-text entered
// at signup, not validated as a phone number — some test businesses in this
// database hold non-US numbers (Australian mobile format), so this checks
// NANP shape (area code starting 2-9) rather than just digit count, and
// returns null rather than silently producing an undialable +1 number.
function toE164UsNumber(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  const tenDigit =
    digits.length === 10 ? digits : digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : null;
  if (!tenDigit || !/^[2-9]/.test(tenDigit)) return null;
  return `+1${tenDigit}`;
}

export type PhoneStatus = {
  phoneNumber: string | null;
  phoneConnectionStatus: string;
  agentStatus: string | null;
  agentId: string | null;
  lastError: string | null;
};

export async function getPhoneStatus(): Promise<PhoneStatus | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  // Both tables can now hold more than one row per business (agent-library
  // migration dropped the one-per-business constraints) — this panel still
  // shows just one of each, so pick deterministically: the longest-standing
  // number, and the most-recently-assigned agent.
  const supabase = await createClient();
  const [{ data: phone }, { data: agent }] = await Promise.all([
    supabase
      .from("phone_connections")
      .select("phone_number, status, last_error")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("retell_agents")
      .select("retell_agent_id, status, last_error")
      .eq("business_id", membership.businessId)
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    phoneNumber: phone?.phone_number ?? null,
    phoneConnectionStatus: phone?.status ?? "pending",
    agentStatus: agent?.status ?? null,
    agentId: agent?.retell_agent_id ?? null,
    lastError: phone?.last_error ?? agent?.last_error ?? null,
  };
}

// Creates (or recreates) the business's Retell receptionist agent from its
// current profile data. Owner-only, same sensitivity as calendar connect —
// this is a real, persistent object in the Retell account, not a dry run.
export async function provisionRetellAgent(): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can set up the AI receptionist." };
  }

  const supabase = await createClient();
  const [{ data: business }, { data: technicians }, { data: knowledge }] = await Promise.all([
    supabase
      .from("businesses")
      .select("name, business_type, timezone, phone, website, call_mode, open_days, opens_at, closes_at")
      .eq("id", membership.businessId)
      .maybeSingle(),
    supabase
      .from("technicians")
      .select("name, service_area, skills")
      .eq("business_id", membership.businessId),
    supabase
      .from("business_knowledge")
      .select(
        "what_you_do, address, suburb, how_to_find, areas, services, booking_policy, payment_policy, new_customers_policy, refunds_policy, faqs",
      )
      .eq("business_id", membership.businessId)
      .maybeSingle(),
  ]);

  if (!business) return { error: "Couldn't load this business's profile." };

  const transferNumber = toE164UsNumber((business as BusinessRow).phone);
  const bookingWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/book-appointment`;
  const callerDetailsWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/save-caller-details`;
  const generalTools: (TransferCallTool | CustomTool)[] = [
    ...(transferNumber ? [transferCallTool(transferNumber)] : []),
    bookAppointmentTool(bookingWebhookUrl),
    saveCallerDetailsTool(callerDetailsWebhookUrl),
  ];
  const knowledgeDraft: KnowledgeDraft = {
    businessType: (business as BusinessRow).business_type,
    whatYouDo: knowledge?.what_you_do ?? "",
    address: knowledge?.address ?? "",
    suburb: knowledge?.suburb ?? "",
    howToFind: knowledge?.how_to_find ?? "",
    areas: knowledge?.areas ?? "",
    services: (knowledge?.services as ServiceDraft[]) ?? [],
    policies: {
      booking: knowledge?.booking_policy ?? "",
      payment: knowledge?.payment_policy ?? "",
      newCustomers: knowledge?.new_customers_policy ?? "",
      refunds: knowledge?.refunds_policy ?? "",
    },
    faqs: (knowledge?.faqs as FaqDraft[]) ?? [],
  };
  const knowledgeFaqs = await buildKnowledgeFaqsText(supabase, membership.businessId, knowledgeDraft);
  const prompt = buildAgentPrompt(business as BusinessRow, technicians ?? [], Boolean(transferNumber), knowledgeFaqs);
  const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell`;

  const { data: existing } = await supabase
    .from("retell_agents")
    .select("id, retell_agent_id, retell_llm_id")
    .eq("business_id", membership.businessId)
    .order("assigned_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  try {
    if (existing?.retell_llm_id && existing.retell_agent_id) {
      // Already provisioned — just push the latest prompt (hours, call
      // mode, or team may have changed since it was first created).
      await updateRetellLlm(existing.retell_llm_id, {
        generalPrompt: prompt,
        beginMessage: `Thanks for calling ${business.name}, how can I help you today?`,
        generalTools,
      });
      await updateAgent(existing.retell_agent_id, { postCallAnalysisData: CALL_ANALYSIS_FIELDS });
      await supabase
        .from("retell_agents")
        .update({
          status: "active",
          last_error: null,
          name: `${business.name} receptionist`,
          config: { prompt, hasTransferTool: Boolean(transferNumber) },
        })
        .eq("id", existing.id);
      revalidatePath("/integrations");
      return undefined;
    }

    const voices = await listVoices();
    const americanVoice =
      voices.find((v) => v.accent?.toLowerCase().includes("american")) ?? voices[0];
    if (!americanVoice) {
      return { error: "Retell has no voices available to assign. Check your Retell account." };
    }

    const llm = await createRetellLlm({
      generalPrompt: prompt,
      beginMessage: `Thanks for calling ${business.name}, how can I help you today?`,
      generalTools,
    });
    const agent = await createAgent({
      agentName: `${business.name} receptionist`,
      llmId: llm.llm_id,
      voiceId: americanVoice.voice_id,
      webhookUrl,
      postCallAnalysisData: CALL_ANALYSIS_FIELDS,
    });

    // Plain insert, not upsert-by-business_id: a business can now own more
    // than one retell_agents row (the agent-library migration dropped the
    // old one-agent-per-business unique constraint), so there's no longer a
    // single conflict target to upsert against. This whole function creates
    // a business's first/default agent only — `existing` above already
    // guarantees we only reach here when none exists yet.
    const { error } = await supabase.from("retell_agents").insert({
      business_id: membership.businessId,
      retell_agent_id: agent.agent_id,
      retell_llm_id: llm.llm_id,
      voice_id: americanVoice.voice_id,
      name: `${business.name} receptionist`,
      status: "active",
      last_error: null,
      assigned_at: new Date().toISOString(),
      config: {
        prompt,
        voiceName: americanVoice.voice_name,
        hasTransferTool: Boolean(transferNumber),
      },
    });
    if (error) {
      console.error("[provisionRetellAgent] retell_agents insert failed:", error);
      return {
        error: "Created the receptionist agent, but saving it here failed. Check Retell directly.",
      };
    }
  } catch (err) {
    console.error("[provisionRetellAgent] Retell API call failed:", err);
    if (existing?.id) {
      await supabase
        .from("retell_agents")
        .update({ status: "error", last_error: err instanceof Error ? err.message : "Unknown error" })
        .eq("id", existing.id);
    } else {
      await supabase.from("retell_agents").insert({
        business_id: membership.businessId,
        status: "error",
        last_error: err instanceof Error ? err.message : "Unknown error",
      });
    }
    return { error: "Couldn't set up the AI receptionist with Retell. Try again." };
  }

  revalidatePath("/integrations");
  return undefined;
}

export async function disconnectRetellAgent(): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can disconnect the AI receptionist." };
  }

  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("retell_agents")
    .select("id, retell_agent_id, retell_llm_id")
    .eq("business_id", membership.businessId)
    .order("assigned_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!agent) return { error: "No AI receptionist is set up." };

  try {
    if (agent.retell_agent_id) await deleteAgent(agent.retell_agent_id);
    if (agent.retell_llm_id) await deleteRetellLlm(agent.retell_llm_id);
  } catch (err) {
    console.error("[disconnectRetellAgent] Retell delete failed:", err);
    // Same reasoning as disconnectCalendar: don't let an unreachable remote
    // resource trap the user with a connection they can't remove.
  }

  const { error } = await supabase.from("retell_agents").delete().eq("id", agent.id);
  if (error) {
    console.error("[disconnectRetellAgent] retell_agents delete failed:", error);
    return { error: "Couldn't remove the AI receptionist. Try again." };
  }

  revalidatePath("/integrations");
  return undefined;
}

export async function searchNumbers(
  areaCode: string,
  numberType: UsNumberType = "local",
): Promise<AvailableNumber[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can look for a phone number." };
  }
  // Toll-free numbers aren't searched by area code — only validate the code
  // when actually searching local numbers.
  if (numberType === "local" && !/^\d{3}$/.test(areaCode)) {
    return { error: "Enter a 3-digit US area code." };
  }
  try {
    return await searchAvailableUsNumbers({ areaCode, numberType });
  } catch (err) {
    console.error("[searchNumbers] Twilio search failed:", err);
    return { error: "Couldn't search Twilio for numbers right now." };
  }
}

// Free, read-only — real current Twilio pricing to show on a purchase
// confirmation screen before the user commits to anything.
export async function getNumberPurchaseQuote(
  numberType: UsNumberType = "local",
): Promise<UsNumberPricing | { error: string }> {
  try {
    return await getUsNumberPricing(numberType);
  } catch (err) {
    console.error("[getNumberPurchaseQuote] Twilio pricing lookup failed:", err);
    return { error: "Couldn't reach Twilio for current pricing." };
  }
}

// Matches what searchAvailableUsNumbers actually returns and what Twilio's
// US local-number purchase endpoint accepts — E.164, NANP area code (2-9 for
// the first digit, same as the business-phone formatter above). Rejecting
// anything else here (not just trusting whatever string the client sends)
// is what "verify the number server-side" means in practice.
const US_E164 = /^\+1[2-9]\d{9}$/;

// The real purchase — spends real money the moment it's called. Safeguards,
// in order: (1) owner-only; (2) the number must look like a real US E.164
// number, not whatever a caller passes; (3) refuses outright while
// NEXT_PUBLIC_APP_URL still points at localhost — Twilio's network can't
// reach a local dev server, so a number purchased right now would be real
// money for a line that can't ring through (true on a paid account, not
// just a Trial restriction); (4) the caller must pass back the exact
// monthly price it showed the user on the confirmation screen, re-verified
// here against a fresh live Twilio quote — this is both the "explicit
// confirmation" gate (only the confirmation screen has this number to pass)
// and the "verify price server-side" requirement, in one check: a stale or
// tampered confirmation fails rather than silently charging a different
// amount than what was shown; (5) an atomic DB-level lock row (relying on
// migration 0007's unique index on (business_id, phone_number)) closes the
// double-click/two-tab race that a plain check-then-act "does a row already
// exist" query can't.
export type ClaimNumberState = { error: string; planLimit?: { currentPlanId: PlanId; minPlanId: PlanId } } | undefined;

export async function claimNumber(
  phoneNumber: string,
  confirmedMonthlyRental: number,
  numberType: UsNumberType = "local",
): Promise<ClaimNumberState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can purchase a phone number." };
  }

  if (!US_E164.test(phoneNumber)) {
    return { error: "That doesn't look like a valid US phone number." };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!appUrl || /localhost|127\.0\.0\.1/.test(appUrl)) {
    return {
      error:
        "Can't purchase a working number yet — Ringly's webhook URL is still localhost, which Twilio can't reach. Deploy Ringly to a public URL first, then this will work. No charge has been made.",
    };
  }

  let livePricing;
  try {
    livePricing = await getUsNumberPricing(numberType);
  } catch (err) {
    console.error("[claimNumber] pricing re-check failed:", err);
    return { error: "Couldn't confirm current pricing with Twilio. No charge has been made — try again." };
  }
  // Twilio's own published price is effectively static, but this still
  // catches a stale confirmation screen (price fetched long ago) or a
  // tampered client value, rather than trusting the number blindly.
  if (Math.abs(livePricing.monthlyRental - confirmedMonthlyRental) > 0.001) {
    return {
      error: `The price has changed (now $${livePricing.monthlyRental.toFixed(2)}/month) — search again to see the current price before purchasing.`,
    };
  }

  const supabase = await createClient();
  const phoneLimit = await hasReachedPhoneLimit(supabase, membership.businessId);
  if (phoneLimit.limited) {
    const currentPlanId = await getBusinessPlanId(supabase, membership.businessId);
    return {
      error: `Your plan allows ${phoneLimit.limit} phone number connection${phoneLimit.limit === 1 ? "" : "s"}. Upgrade your plan to connect another. No charge has been made.`,
      planLimit: { currentPlanId, minPlanId: minimumPlanForMorePhoneNumbers(currentPlanId) },
    };
  }

  // The lock: insert the connecting row before calling Twilio at all, so a
  // concurrent duplicate request for the same number fails on the unique
  // index instead of racing past a separate existence check. If this
  // business already has *any* row for this number (any status), this
  // insert fails and nothing has been charged yet.
  const { data: lockRow, error: lockError } = await supabase
    .from("phone_connections")
    .insert({
      business_id: membership.businessId,
      phone_number: phoneNumber,
      status: "connecting",
      number_type: numberType,
    })
    .select("id")
    .single();

  if (lockError) {
    if (lockError.code === "23505") {
      return { error: "This number is already connected or a purchase for it is already in progress." };
    }
    console.error("[claimNumber] lock row insert failed:", lockError);
    return { error: "Couldn't start the purchase. No charge has been made — try again." };
  }

  let purchased;
  try {
    purchased = await purchasePhoneNumber(phoneNumber, {
      voiceWebhookUrl: `${appUrl}/api/webhooks/twilio/voice`,
      statusCallbackUrl: `${appUrl}/api/webhooks/twilio/status`,
      smsWebhookUrl: `${appUrl}/api/webhooks/twilio/sms`,
    });
  } catch (err) {
    console.error("[claimNumber] Twilio purchase failed:", err);
    // Free to undo: nothing was ever charged for this row, so releasing the
    // lock (not just leaving it as 'error') lets the owner retry the same
    // number immediately instead of looking permanently taken.
    await supabase.from("phone_connections").delete().eq("id", lockRow.id);
    return { error: "Twilio couldn't complete the purchase. No charge should have been made — check your Twilio console to confirm." };
  }

  const { error } = await supabase
    .from("phone_connections")
    .update({
      twilio_phone_number_sid: purchased.sid,
      phone_number: purchased.phoneNumber,
      status: "connected",
    })
    .eq("id", lockRow.id);
  if (error) {
    console.error("[claimNumber] phone_connections update failed:", error);
    return {
      error:
        "Bought the number from Twilio, but saving it here failed — it's real and billing, but not yet visible in Ringly. Check Twilio console (SID " +
        purchased.sid +
        ") and contact support rather than buying another.",
    };
  }

  revalidatePath("/integrations");
  return undefined;
}

export type CallHistoryItem = {
  id: string;
  direction: "inbound" | "outbound";
  fromNumber: string | null;
  toNumber: string | null;
  status: string;
  outcome: string;
  summary: string | null;
  transcript: string | null;
  recordingUrl: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
};

export async function getCallHistory(
  limit = 50,
): Promise<CallHistoryItem[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calls")
    .select(
      "id, direction, from_number, to_number, status, outcome, summary, transcript, recording_url, started_at, ended_at, duration_seconds",
    )
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[getCallHistory] query failed:", error);
    return { error: "Couldn't load call history." };
  }

  return (data ?? []).map((c) => ({
    id: c.id,
    direction: c.direction,
    fromNumber: c.from_number,
    toNumber: c.to_number,
    status: c.status,
    outcome: c.outcome,
    summary: c.summary,
    transcript: c.transcript,
    recordingUrl: c.recording_url,
    startedAt: c.started_at,
    endedAt: c.ended_at,
    durationSeconds: c.duration_seconds,
  }));
}

// Starts a real Retell conversation in the browser — no Twilio, no phone
// number, no cost beyond Retell's own per-minute usage. This is the one way
// to actually hear the configured agent (greeting, knowledge, escalation
// wording) while Twilio stays on Trial; transfer_call has no effect on a web
// call (Retell: phone calls only), so that specific behavior still can't be
// exercised here.
//
// A Supabase row existing in retell_agents never proves the Retell agent
// itself still exists — it could have been deleted directly in Retell, or
// never finished being created. getAgent() below is a live check against
// Retell itself, not just a read of our own copy, before we ever hand the
// browser an access token.
//
// The inserted `calls` row (is_demo: true) is what every tool webhook
// (book-appointment, save-caller-details) and the call_analyzed webhook use
// to recognize this as a test call and skip real external side effects —
// see lib/retell-call.ts, app/api/webhooks/retell/route.ts.
export async function startWebCallTest(): Promise<
  { error: string } | { callId: string; accessToken: string }
> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data: agent }, { data: business }] = await Promise.all([
    supabase
      .from("retell_agents")
      .select("id, retell_agent_id, status")
      .eq("business_id", membership.businessId)
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("businesses").select("timezone").eq("id", membership.businessId).maybeSingle(),
  ]);

  if (!agent || agent.status !== "active" || !agent.retell_agent_id) {
    return { error: "Set up the AI receptionist first." };
  }

  try {
    await getAgent(agent.retell_agent_id);
  } catch (err) {
    console.error("[startWebCallTest] getAgent failed:", err);
    if (err instanceof RetellApiError && err.status === 404) {
      return { error: "Your receptionist's agent needs to be re-saved — open your voice settings and save or use it again." };
    }
    return { error: "Couldn't reach Retell to verify your receptionist. Try again." };
  }

  const timeZone = business?.timezone || "UTC";

  try {
    const call = await createWebCall(agent.retell_agent_id, {
      current_datetime: formatNowInTimeZone(timeZone),
      business_timezone: timeZone,
    });

    const { error: insertError } = await createAdminClient().from("calls").insert({
      business_id: membership.businessId,
      retell_agent_id: agent.id,
      retell_call_id: call.call_id,
      direction: "inbound",
      status: "registered",
      is_demo: true,
    });
    if (insertError) {
      // Not fatal to the test call itself, but it means this call won't be
      // recognized as a demo call by the tool webhooks — log loudly so a
      // real gap in the safety net doesn't go unnoticed.
      console.error("[startWebCallTest] failed to insert demo calls row:", insertError);
    }

    return { callId: call.call_id, accessToken: call.access_token };
  } catch (err) {
    console.error("[startWebCallTest] createWebCall failed:", err);
    return { error: "Couldn't start a test call with Retell. Try again." };
  }
}

// Real Retell voices (confirmed live: 356 in this account), not the fake
// browser-speechSynthesis list the AI Receptionist page used to show.
// Defaults to American-accent voices to match the "natural, professional
// American English" requirement already used in provisionRetellAgent — the
// full list is huge (hundreds of accents/providers) and nothing in the
// current UI needs the rest yet.
export async function getAvailableVoices(): Promise<RetellVoice[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  try {
    const voices = await listVoices();
    return voices.filter((v) => v.accent === "American");
  } catch (err) {
    console.error("[getAvailableVoices] listVoices failed:", err);
    return { error: "Couldn't load voices from Retell." };
  }
}

export type PremiumVoiceOption = {
  name: string;
  voiceId: string;
  gender: "male" | "female";
  accent: "American" | "Australian" | "British";
  descriptor: string;
  previewAudioUrl: string | null;
};

// Pro Voice Studio's curated voice grid — cross-references the fixed
// PREMIUM_VOICES alias list against the live Retell catalog so every tile
// carries real, current preview audio rather than a baked-in URL. Readable
// on every plan (browsing is free — only saving a profile is plan-gated), so
// this is NOT behind canCreateCustomVoiceAgent.
export async function getPremiumVoiceCatalog(): Promise<PremiumVoiceOption[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  try {
    const { PREMIUM_VOICES } = await import("@/lib/premium-voices");
    const voices = await listVoices();
    const byId = new Map(voices.map((v) => [v.voice_id, v]));
    return PREMIUM_VOICES.map((p) => ({
      name: p.name,
      voiceId: p.voiceId,
      gender: p.gender,
      accent: p.accent,
      descriptor: p.descriptor,
      previewAudioUrl: byId.get(p.voiceId)?.preview_audio_url ?? null,
    }));
  } catch (err) {
    console.error("[getPremiumVoiceCatalog] listVoices failed:", err);
    return { error: "Couldn't load voices from Retell." };
  }
}
