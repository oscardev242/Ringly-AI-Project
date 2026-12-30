import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidTwilioSignature, sendSms } from "@/lib/twilio";
import {
  getAutomation,
  logAutomationRun,
  updateAutomationRun,
  renderTemplate,
  smsStatusCallbackUrl,
} from "@/lib/automations";
import { revokeAllConsent, restoreTransactionalConsentFromStart, hasActiveConsent } from "@/lib/sms-consent";

function twiml(message?: string) {
  const body = message
    ? `<Response><Message>${message.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</Message></Response>`
    : "<Response></Response>";
  return new NextResponse(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
    headers: { "Content-Type": "text/xml" },
  });
}

// Carrier-mandated opt-out/opt-in keywords — these always win over whatever
// automation a customer might be replying to (never repurpose "CANCEL" or
// "STOP" for appointment logic, even though that's tempting for job
// reminders — see the "C" shorthand used there instead).
const STOP_WORDS = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"]);
const START_WORDS = new Set(["START", "UNSTOP"]);
const HELP_WORDS = new Set(["HELP", "INFO"]);

// Twilio's inbound-SMS webhook — the other half of the SMS automations
// (A: follow-up, B: job reminders, C: post-service follow-up all send a
// text that may expect a reply). This is the one place those replies are
// interpreted, plus carrier-required STOP/START handling for every
// business's number, not just automation sends.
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
    console.error("[webhooks/twilio/sms] invalid signature");
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const from = params.From;
  const to = params.To;
  const body = (params.Body ?? "").trim();
  const upper = body.toUpperCase();

  const supabase = createAdminClient();

  const { data: phoneConnection } = await supabase
    .from("phone_connections")
    .select("business_id")
    .eq("phone_number", to)
    .maybeSingle();
  if (!phoneConnection) return twiml();

  const { data: business } = await supabase
    .from("businesses")
    .select("name, phone")
    .eq("id", phoneConnection.business_id)
    .maybeSingle();
  const businessName = business?.name ?? "the business";

  let { data: customer } = await supabase
    .from("customers")
    .select("id, sms_opt_out")
    .eq("business_id", phoneConnection.business_id)
    .eq("phone", from)
    .maybeSingle();

  // The empty Customer Base list promises "they'll show up here the first
  // time Ringly takes a call, text or email" — a text from a number with no
  // existing customer record creates a bare lead row rather than dropping
  // the message or logging it nowhere a human can see it.
  if (!customer && body) {
    const { data: created } = await supabase
      .from("customers")
      .insert({ business_id: phoneConnection.business_id, phone: from, status: "lead" })
      .select("id, sms_opt_out")
      .maybeSingle();
    customer = created;
  }

  // Every inbound text that reaches a real (or newly-created) customer
  // record is logged to customer_messages before anything else below reads
  // or interprets it — a compliance opt-out reply still belongs in the
  // conversation history, not just the opt-out flag.
  if (customer && body) {
    await supabase.from("customer_messages").insert({
      business_id: phoneConnection.business_id,
      customer_id: customer.id,
      channel: "sms",
      direction: "inbound",
      body,
      status: "received",
    });
  }

  // STOP/START/HELP always win, even over a pending automation reply — this
  // is a compliance requirement, not just a convenience. Revoking/restoring
  // sms_consents (not just the customers.sms_opt_out flag) here is what
  // keeps the consent audit trail accurate — see lib/sms-consent.ts.
  if (STOP_WORDS.has(upper)) {
    if (customer) {
      await supabase.from("customers").update({ sms_opt_out: true }).eq("id", customer.id);
    }
    await revokeAllConsent(supabase, {
      businessId: phoneConnection.business_id,
      phone: from,
      reason: `Customer replied ${upper}`,
    });
    return twiml(`You've been unsubscribed from texts from ${businessName}. Reply START to resubscribe.`);
  }
  if (START_WORDS.has(upper)) {
    if (customer) {
      await supabase.from("customers").update({ sms_opt_out: false }).eq("id", customer.id);
    }
    await restoreTransactionalConsentFromStart(supabase, {
      businessId: phoneConnection.business_id,
      phone: from,
      customerId: customer?.id ?? null,
      businessName,
    });
    return twiml(
      `${businessName}: You're opted in to appointment and service texts. Msg frequency varies, msg&data rates may apply. Reply STOP to cancel, HELP for help.`,
    );
  }
  if (HELP_WORDS.has(upper)) {
    const contact = business?.phone ? ` Call ${business.phone} for help.` : "";
    return twiml(
      `${businessName}: msg&data rates may apply, msg frequency varies. Reply STOP to unsubscribe.${contact}`,
    );
  }

  if (!customer) return twiml();

  const { data: pending } = await supabase
    .from("automation_runs")
    .select("id, automation_type, trigger_ref")
    .eq("business_id", phoneConnection.business_id)
    .eq("customer_id", customer.id)
    .eq("status", "awaiting_reply")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!pending) {
    // Nothing is awaiting a reply from this customer — don't auto-text back
    // (that would be unsolicited), but don't drop a real customer message
    // silently either.
    await supabase.from("notifications").insert({
      business_id: phoneConnection.business_id,
      type: "new_lead",
      title: "New text message",
      body: body.slice(0, 200),
    });
    return twiml();
  }

  if (pending.automation_type === "job_reminders" && pending.trigger_ref) {
    if (upper === "C" || upper === "CANCEL APPOINTMENT") {
      // A customer's reply never cancels the booking directly — it stays on
      // the calendar until staff removes it themselves in the dashboard.
      // This just flags the request so a human decides.
      await supabase.from("notifications").insert({
        business_id: phoneConnection.business_id,
        type: "appointment_change",
        title: "Customer asked to cancel",
        body: `Reply to job reminder: "${body}".`,
      });
      await updateAutomationRun(supabase, pending.id, { status: "resolved", outcome: "cancel_requested" });
      return twiml("We've let the team know — they'll call you to confirm the cancellation.");
    }
    if (upper.includes("RESCHED")) {
      await supabase.from("notifications").insert({
        business_id: phoneConnection.business_id,
        type: "appointment_change",
        title: "Customer asked to reschedule",
        body: body.slice(0, 200),
      });
      await updateAutomationRun(supabase, pending.id, { status: "resolved", outcome: "reschedule_requested" });
      return twiml("Got it — we'll call you to find a new time.");
    }
    return twiml("Reply C to cancel this appointment, or RESCHEDULE and we'll call you to find a new time.");
  }

  if (pending.automation_type === "post_service_follow_up" && pending.trigger_ref) {
    if (upper.startsWith("Y")) {
      await updateAutomationRun(supabase, pending.id, { status: "resolved", outcome: "satisfied" });
      const automation = await getAutomation(supabase, phoneConnection.business_id, "post_service_follow_up");
      if (automation.config.reviewLink) {
        const reviewMessage = renderTemplate(automation.config.reviewTemplate, {
          business_name: businessName,
          review_link: automation.config.reviewLink,
        });
        const logResult = await logAutomationRun(supabase, {
          businessId: phoneConnection.business_id,
          type: "post_service_follow_up",
          triggerRef: pending.trigger_ref,
          runKey: "review",
          customerId: customer.id,
          status: "sent",
        });
        if (!logResult.duplicate && (await hasActiveConsent(supabase, {
          businessId: phoneConnection.business_id,
          phone: from,
          consentType: "transactional",
        }))) {
          try {
            const sent = await sendSms({
              from: to,
              to: from,
              body: reviewMessage,
              statusCallback: smsStatusCallbackUrl(),
            });
            await updateAutomationRun(supabase, logResult.id, { outcome: `sid:${sent.sid}` });
          } catch (err) {
            console.error("[webhooks/twilio/sms] review sms send failed:", err);
            await updateAutomationRun(supabase, logResult.id, { status: "failed", error: String(err) });
          }
        }
        return twiml();
      }
      return twiml("Great to hear — thanks for choosing us!");
    }
    if (upper.startsWith("N")) {
      await updateAutomationRun(supabase, pending.id, { status: "resolved", outcome: "dissatisfied" });
      await supabase.from("notifications").insert({
        business_id: phoneConnection.business_id,
        type: "negative_feedback",
        title: "Customer wasn't happy with a job",
        body: body.slice(0, 200),
      });
      return twiml(`Sorry to hear that — someone from ${businessName} will reach out.`);
    }
    return twiml("Reply YES or NO — were you happy with the job?");
  }

  return twiml();
}
