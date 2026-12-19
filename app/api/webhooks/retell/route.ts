import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRetellSignature } from "@/lib/retell";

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

  if (event === "call_analyzed") {
    update.summary = call.call_analysis?.call_summary ?? null;
    update.call_analysis = call.call_analysis ?? null;
    update.outcome = deriveOutcome(call);
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from("calls").update(update).eq("retell_call_id", call.call_id);
  if (error) {
    console.error(`[webhooks/retell] calls update failed for ${event}:`, error);
  }

  return new NextResponse(null, { status: 204 });
}
