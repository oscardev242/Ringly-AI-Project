import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRetellSignature } from "@/lib/retell";
import { sendSms } from "@/lib/twilio";
import { sendAlertEmail } from "@/lib/email";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { recomputeCustomerValueTier } from "@/lib/customer-value";
import { isAutomationAllowedForPlan, getAutomation, logAutomationRun, updateAutomationRun } from "@/lib/automations";

type RetellCallEvent = {
  event: "call_started" | "call_ended" | "call_analyzed";
  call: {
    call_id: string;
    call_status: string;
    start_timestamp?: number;
    end_timestamp?: number;
    transcript?: string;
    recording_url?: string;
    disconnection_reason?: string;
    call_analysis?: {
      call_summary?: string;
      call_successful?: boolean;
      custom_analysis_data?: Record<string, unknown>;
    };
  };
};

const STATUS_MAP: Record<string, string> = {
  registered: "registered",
  not_connected: "no_answer",
  ongoing: "in_progress",
  ended: "completed",
  error: "failed",
};

// Maps the agent's real post-call-analysis fields (see
// lib/retell-analysis-fields.ts — the only source of these field names) to
// the single `call_outcome` enum value the dashboard displays. Priority
// order matters when more than one field is true in the same call:
// spam/emergency/transfer are the most operationally important signal for
// a business to see, so they win over a routine booking or message.
//
// booking_intent alone is NEVER enough for 'booked' — appointment_booked
// must be true. A caller who asked to book but didn't get a confirmed time
// falls through to 'no_action' (something was asked for, nothing was
// actually resolved), same bucket as a call where analysis ran but nothing
// notable happened. That's a disclosed simplification of the 7-value enum,
// not a fabricated distinction.
function deriveOutcome(call: RetellCallEvent["call"]): string {
  const custom = call.call_analysis?.custom_analysis_data;
  if (custom) {
    if (custom.spam === true) return "spam";
    if (custom.emergency === true) return "emergency";
    if (custom.transfer_requested === true || custom.transfer_completed === true) return "transferred";
    if (custom.appointment_booked === true) return "booked";
    if (custom.message_taken === true) return "message_taken";
  }
  if (call.call_analysis?.call_successful === false) return "no_action";
  // Analysis ran (call_analysis exists) but nothing above matched — the
  // call was handled, just without a specific tracked outcome.
  if (call.call_analysis) return "no_action";
  return "unknown";
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-retell-signature");

  if (!isValidRetellSignature(signature, rawBody)) {
    console.error("[webhooks/retell] invalid signature");
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: RetellCallEvent;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }

  const { event, call } = payload;
  if (!call?.call_id) return new NextResponse(null, { status: 204 });

  const update: Record<string, unknown> = {
    status: STATUS_MAP[call.call_status] ?? "in_progress",
  };
  if (call.start_timestamp) update.started_at = new Date(call.start_timestamp).toISOString();
  if (call.end_timestamp) update.ended_at = new Date(call.end_timestamp).toISOString();
  if (call.start_timestamp && call.end_timestamp) {
    update.duration_seconds = Math.round((call.end_timestamp - call.start_timestamp) / 1000);
  }
  if (call.transcript) update.transcript = call.transcript;
  if (call.recording_url) update.recording_url = call.recording_url;

  const custom = call.call_analysis?.custom_analysis_data;
  let outcome: string | null = null;
  if (event === "call_analyzed") {
    outcome = deriveOutcome(call);
    update.summary = call.call_analysis?.call_summary ?? null;
    update.call_analysis = call.call_analysis ?? null;
    update.outcome = outcome;
  }

  const supabase = createAdminClient();
  const { data: callRow, error } = await supabase
    .from("calls")
    .update(update)
    .eq("retell_call_id", call.call_id)
    .select("id, business_id, customer_id, from_number, to_number, is_demo")
    .maybeSingle();
  if (error || !callRow) {
    if (error) console.error(`[webhooks/retell] calls update failed for ${event}:`, error);
    return new NextResponse(null, { status: 204 });
  }

  // Everything below only runs once analysis has actually completed —
  // scheduling a follow-up or raising an alert off a mid-call event would
  // be premature. A demo call ("Test your receptionist") gets its
  // transcript/outcome recorded above like any other call, but never
  // triggers real customer-facing automations (SMS, email alerts, value
  // recompute) — enforced here server-side, not by the frontend.
  if (event !== "call_analyzed" || !outcome || callRow.is_demo) return new NextResponse(null, { status: 204 });

  const planId = await getBusinessPlanId(supabase, callRow.business_id);

  // G — customer value: recompute after every analyzed call, since a new
  // call is itself new information about this customer's relationship with
  // the business.
  if (callRow.customer_id && isAutomationAllowedForPlan(planId, "customer_value")) {
    const valueAutomation = await getAutomation(supabase, callRow.business_id, "customer_value");
    if (valueAutomation.enabled) {
      await recomputeCustomerValueTier(supabase, callRow.business_id, callRow.customer_id, valueAutomation.config);
    }
  }

  // D — urgent escalation: fires immediately, not deferred to cron, since
  // this is time-critical. Reuses Retell's own LLM-judged `emergency` field
  // as the primary signal, plus a business-configurable keyword list
  // checked against the transcript as a secondary catch.
  if (isAutomationAllowedForPlan(planId, "urgent_escalation")) {
    const urgentAutomation = await getAutomation(supabase, callRow.business_id, "urgent_escalation");
    const keywordHit =
      urgentAutomation.config.keywords.length > 0 &&
      call.transcript &&
      urgentAutomation.config.keywords.some((kw) => call.transcript!.toLowerCase().includes(kw.toLowerCase()));
    if (urgentAutomation.enabled && (custom?.emergency === true || keywordHit)) {
      // logAutomationRun's dedupe index (business_id, type, trigger_ref,
      // run_key) means a retried/duplicate "call_analyzed" webhook for the
      // same call can never raise a second urgent_alerts row or send a
      // second SMS/email — checked before any insert or send, not after.
      const reserved = await logAutomationRun(supabase, {
        businessId: callRow.business_id,
        type: "urgent_escalation",
        triggerRef: callRow.id,
        runKey: "alert",
        status: "scheduled",
      });

      const { data: alert } = reserved.duplicate
        ? { data: null }
        : await supabase
            .from("urgent_alerts")
            .insert({
              business_id: callRow.business_id,
              call_id: callRow.id,
              customer_name: str(custom?.caller_name) || null,
              customer_phone: callRow.from_number,
              address: str(custom?.caller_address) || null,
              job_type: str(custom?.job_type) || null,
              reason: str(custom?.urgency_reason) || (keywordHit ? "Matched a configured urgent keyword." : null),
            })
            .select("id")
            .single();

      if (alert) {
        const { data: business } = await supabase.from("businesses").select("name").eq("id", callRow.business_id).maybeSingle();
        const summary = [
          `Urgent job alert for ${business?.name ?? "your business"}.`,
          custom?.caller_name ? `Customer: ${str(custom.caller_name)}` : null,
          callRow.from_number ? `Phone: ${callRow.from_number}` : null,
          custom?.caller_address ? `Address: ${str(custom.caller_address)}` : null,
          custom?.job_type ? `Job: ${str(custom.job_type)}` : null,
          custom?.urgency_reason ? `Reason: ${str(custom.urgency_reason)}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        let ok = true;
        const errors: string[] = [];
        if (urgentAutomation.config.smsEnabled && urgentAutomation.config.contactPhone) {
          try {
            await sendSms({
              from: callRow.to_number ?? "",
              to: urgentAutomation.config.contactPhone,
              body: summary,
            });
          } catch (err) {
            console.error("[webhooks/retell] urgent alert sms failed:", err);
            ok = false;
            errors.push(`sms: ${String(err)}`);
          }
        }
        if (urgentAutomation.config.emailEnabled && urgentAutomation.config.contactEmail) {
          const result = await sendAlertEmail({
            to: urgentAutomation.config.contactEmail,
            subject: "Urgent job alert",
            body: summary,
          });
          if ("error" in result) {
            ok = false;
            errors.push(`email: ${result.error}`);
          }
        }
        if (!reserved.duplicate) {
          await updateAutomationRun(supabase, reserved.id, {
            status: ok ? "sent" : "failed",
            error: errors.length ? errors.join("; ") : null,
          });
        }
      }
    }
  }

  // A — SMS follow-up: scheduled here (event-driven, by call outcome), sent
  // later by the cron sweep once the configured delay has elapsed.
  if (isAutomationAllowedForPlan(planId, "sms_follow_up")) {
    const followUpAutomation = await getAutomation(supabase, callRow.business_id, "sms_follow_up");
    if (followUpAutomation.enabled && followUpAutomation.config.triggerOutcomes.includes(outcome)) {
      // logAutomationRun's dedupe index means a retried webhook delivery
      // for the same call can never schedule a second follow-up.
      await logAutomationRun(supabase, {
        businessId: callRow.business_id,
        type: "sms_follow_up",
        triggerRef: callRow.id,
        customerId: callRow.customer_id,
        status: "scheduled",
        scheduledFor: new Date(Date.now() + followUpAutomation.config.delayMinutes * 60_000).toISOString(),
      });
    }
  }

  return new NextResponse(null, { status: 204 });
}

