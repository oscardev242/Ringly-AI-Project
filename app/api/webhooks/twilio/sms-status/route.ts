import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidTwilioSignature } from "@/lib/twilio";

// Twilio's MessageStatus callback for an automation SMS send — updates the
// matching automation_runs row (matched by the message SID we stashed in
// `outcome` at send time: "sid:<MessageSid>") so delivery failures show up
// in the dashboard's activity history, not just in Twilio's own console.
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
    console.error("[webhooks/twilio/sms-status] invalid signature");
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const messageSid = params.MessageSid;
  const status = params.MessageStatus; // queued|sent|delivered|undelivered|failed
  if (!messageSid || !status) return new NextResponse(null, { status: 204 });

  const supabase = createAdminClient();

  const { data: run } = await supabase
    .from("automation_runs")
    .select("id, status")
    .eq("outcome", `sid:${messageSid}`)
    .maybeSingle();
  if (run) {
    if (status === "delivered") {
      await supabase.from("automation_runs").update({ outcome: "delivered" }).eq("id", run.id);
    } else if (status === "failed" || status === "undelivered") {
      await supabase
        .from("automation_runs")
        .update({ status: "failed", error: `Twilio: ${status}` })
        .eq("id", run.id);
    }
  }

  // Same callback URL is also used for Customer Base staff-sent texts
  // (see lib/actions/messages.ts) — a message SID only ever matches one of
  // these two tables, never both, so this is never a duplicate update.
  if (status === "delivered") {
    await supabase
      .from("customer_messages")
      .update({ status: "delivered" })
      .eq("provider_message_id", messageSid);
  } else if (status === "failed" || status === "undelivered") {
    await supabase
      .from("customer_messages")
      .update({ status: "failed", error: `Twilio: ${status}` })
      .eq("provider_message_id", messageSid);
  }

  return new NextResponse(null, { status: 204 });
}
