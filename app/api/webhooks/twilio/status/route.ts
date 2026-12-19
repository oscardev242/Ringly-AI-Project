import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidTwilioSignature } from "@/lib/twilio";

const STATUS_MAP: Record<string, string> = {
  ringing: "ringing",
  "in-progress": "in_progress",
  completed: "completed",
  failed: "failed",
  busy: "busy",
  "no-answer": "no_answer",
  canceled: "canceled",
};

// Twilio's StatusCallback — fires on ringing/answered/completed/etc. We
// already created the `calls` row from the voice webhook (matched by
// CallSid), so this only ever updates it.
export async function POST(request: Request) {
  const formData = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") params[key] = value;
  }

  const signature = request.headers.get("x-twilio-signature");
  const path = new URL(request.url).pathname;
  const fullUrl = `${process.env.NEXT_PUBLIC_APP_URL}${path}`;

  if (!isValidTwilioSignature(signature, fullUrl, params)) {
    console.error("[webhooks/twilio/status] invalid signature");
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const callSid = params.CallSid;
  const status = STATUS_MAP[params.CallStatus] ?? null;
  if (!callSid || !status) return new NextResponse(null, { status: 204 });

  const update: Record<string, unknown> = { status };
  if (status === "completed" || status === "failed" || status === "busy" || status === "no_answer" || status === "canceled") {
    update.ended_at = new Date().toISOString();
    if (params.CallDuration) update.duration_seconds = Number(params.CallDuration);
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from("calls").update(update).eq("twilio_call_sid", callSid);
  if (error) {
    console.error("[webhooks/twilio/status] calls update failed:", error);
  }

  return new NextResponse(null, { status: 204 });
}
