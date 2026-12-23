import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidTwilioSignature } from "@/lib/twilio";
import { registerPhoneCall } from "@/lib/retell";
import { formatNowInTimeZone } from "@/lib/timezone";
import { findOrCreateCustomer } from "@/lib/customers";
import { hasReachedMonthlyCallCap, getBusinessPlanId } from "@/lib/plan-limits";
import { getAutomation, isAutomationAllowedForPlan } from "@/lib/automations";

function twiml(xml: string) {
  return new NextResponse(`<?xml version="1.0" encoding="UTF-8"?>${xml}`, {
    headers: { "Content-Type": "text/xml" },
  });
}

function sayAndHangup(message: string) {
  return twiml(`<Response><Say voice="Polly.Joanna">${message}</Say><Hangup/></Response>`);
}

// Twilio's "A call comes in" webhook for a business's number. This is the
// only place in the codebase that triggers a real Retell call — everything
// upstream of this (agent creation, number search) is config; this is the
// live inbound-call path, matched to the Dial-to-SIP integration documented
// at docs.retellai.com/deploy/custom-telephony for a number we host
// ourselves rather than one bought through Retell.
export async function POST(request: Request) {
  const formData = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") params[key] = value;
  }

  const signature = request.headers.get("x-twilio-signature");
  const path = new URL(request.url).pathname;
  // Built from the configured app URL, not request.url directly — behind a
  // proxy (Vercel, ngrok) the scheme/host Twilio actually signed against can
  // differ from what this process sees, and signature validation must match
  // byte-for-byte or every real webhook call fails closed.
  const fullUrl = `${process.env.NEXT_PUBLIC_APP_URL}${path}`;

  if (!isValidTwilioSignature(signature, fullUrl, params)) {
    console.error("[webhooks/twilio/voice] invalid signature");
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const toNumber = params.To;
  const fromNumber = params.From;
  const callSid = params.CallSid;
  // Only present when Twilio is calling this same URL back as the <Dial
  // action> callback below — i.e. this is the second hit for this call,
  // reporting how ringing the business's own phone went.
  const dialCallStatus = params.DialCallStatus;

  const supabase = createAdminClient();

  // Twilio can call this webhook more than once for the same CallSid (its
  // own docs warn of this — timeouts/retries). Without this check, a retry
  // would call registerPhoneCall a second time for a call that's already
  // registered and dialed — wasteful, and confusing in Retell's call log —
  // even though the later `calls` insert already fails safely on
  // calls_twilio_call_sid_idx's unique constraint.
  const { data: existingCall } = await supabase
    .from("calls")
    .select("retell_call_id")
    .eq("twilio_call_sid", callSid)
    .maybeSingle();
  if (existingCall?.retell_call_id) {
    return twiml(`<Response><Dial><Sip>sip:${existingCall.retell_call_id}@sip.retellai.com</Sip></Dial></Response>`);
  }

  const { data: phoneConnection } = await supabase
    .from("phone_connections")
    .select("id, business_id, status, retell_agent_id")
    .eq("phone_number", toNumber)
    .maybeSingle();

  if (!phoneConnection || phoneConnection.status !== "connected") {
    console.error("[webhooks/twilio/voice] no connected phone_connections row for", toNumber);
    return sayAndHangup("Sorry, this number isn't set up yet. Goodbye.");
  }

  // A number can now be explicitly assigned to one of a business's several
  // agents (phone_connections.retell_agent_id, from the agent-library
  // migration). Fall back to the business's most-recently-assigned agent —
  // the "default" one — for numbers that predate that assignment (preserves
  // jamieplumbing's existing routing unchanged).
  let agentQuery = supabase.from("retell_agents").select("id, retell_agent_id, status");
  agentQuery = phoneConnection.retell_agent_id
    ? agentQuery.eq("id", phoneConnection.retell_agent_id)
    : agentQuery.eq("business_id", phoneConnection.business_id).order("assigned_at", { ascending: false }).limit(1);
  const { data: agent } = await agentQuery.maybeSingle();

  if (!agent || agent.status !== "active" || !agent.retell_agent_id) {
    console.error(
      "[webhooks/twilio/voice] no active retell_agents row for business",
      phoneConnection.business_id,
    );
    return sayAndHangup("Sorry, the AI receptionist isn't connected yet. Goodbye.");
  }

  const { data: business } = await supabase
    .from("businesses")
    .select("timezone, phone")
    .eq("id", phoneConnection.business_id)
    .maybeSingle();
  const timeZone = business?.timezone || "UTC";

  // Ring the business's own phone first, before the AI gets involved —
  // only on the call's first hit (dialCallStatus is only set once Twilio
  // calls this same URL back to report how that dial went, below). A
  // business with no phone saved skips straight to the AI, unchanged from
  // before this existed.
  if (business?.phone && dialCallStatus === undefined) {
    return twiml(
      `<Response><Dial timeout="20" action="${fullUrl}" method="POST" callerId="${fromNumber}"><Number>${business.phone}</Number></Dial></Response>`,
    );
  }

  // The business answered directly — the call already happened and ended
  // on that leg, nothing left for the AI to do.
  if (dialCallStatus === "completed") {
    return twiml("<Response><Hangup/></Response>");
  }

  // Free's 20-calls-a-month cap is enforced here, not just shown on the
  // billing page — this is the one place a real inbound call actually gets
  // connected to the AI receptionist.
  if (await hasReachedMonthlyCallCap(supabase, phoneConnection.business_id)) {
    return sayAndHangup(
      "Sorry, this business has reached its call limit for this month on the Free plan. Please try again next month or contact them directly. Goodbye.",
    );
  }

  // Every caller is a Customer Base entry, same promise the Customers page
  // already makes ("they'll show up here the first time Ringly takes a
  // call") — this is what actually fulfills it. Resolved before registering
  // the call (not after, as before) so a returning caller's history can be
  // handed to the agent as dynamic variables, and so the `calls` row below
  // can link straight to the matched customer.
  let customerId: string | null = null;
  let returningCustomerVars: Record<string, string> = {};
  if (fromNumber) {
    const customerResult = await findOrCreateCustomer(supabase, {
      businessId: phoneConnection.business_id,
      phone: fromNumber,
    });
    if ("error" in customerResult) {
      console.error("[webhooks/twilio/voice] findOrCreateCustomer failed:", customerResult.error);
    } else {
      customerId = customerResult.customerId;
      if (customerResult.existed) {
        const planId = await getBusinessPlanId(supabase, phoneConnection.business_id);
        const repeatCustomerAutomation = await getAutomation(
          supabase,
          phoneConnection.business_id,
          "repeat_customer_id",
        );
        if (repeatCustomerAutomation.enabled && isAutomationAllowedForPlan(planId, "repeat_customer_id")) {
          const [{ data: customer }, { data: lastAppointment }] = await Promise.all([
            supabase.from("customers").select("name").eq("id", customerId).maybeSingle(),
            supabase
              .from("appointments")
              .select("service, starts_at")
              .eq("customer_id", customerId)
              .order("starts_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);
          returningCustomerVars = {
            returning_customer: "true",
            customer_name: customer?.name ?? "",
            last_visit_summary: lastAppointment
              ? `Previous job: ${lastAppointment.service ?? "an appointment"} on ${new Date(lastAppointment.starts_at).toLocaleDateString("en-US", { timeZone })}.`
              : "A returning caller, but no prior appointment on record.",
          };
        }
      }
    }
  }

  let registered;
  try {
    registered = await registerPhoneCall({
      agentId: agent.retell_agent_id,
      fromNumber,
      toNumber,
      direction: "inbound",
      retellLlmDynamicVariables: {
        current_datetime: formatNowInTimeZone(timeZone),
        business_timezone: timeZone,
        ...returningCustomerVars,
      },
    });
  } catch (err) {
    console.error("[webhooks/twilio/voice] registerPhoneCall failed:", err);
    return sayAndHangup("Sorry, we couldn't connect your call right now. Goodbye.");
  }

  // Confirms, per call, which actual Retell agent config this inbound call
  // picked up — not just that registration succeeded.
  console.log(
    "[webhooks/twilio/voice] registered",
    JSON.stringify({
      businessId: phoneConnection.business_id,
      retellAgentRowId: agent.id,
      retellAgentId: agent.retell_agent_id,
      agentVersion: registered.agent_version,
      callId: registered.call_id,
      callStatus: registered.call_status,
    }),
  );

  const { error } = await supabase.from("calls").insert({
    business_id: phoneConnection.business_id,
    phone_connection_id: phoneConnection.id,
    retell_agent_id: agent.id,
    customer_id: customerId,
    twilio_call_sid: callSid,
    retell_call_id: registered.call_id,
    direction: "inbound",
    from_number: fromNumber,
    to_number: toNumber,
    status: "registered",
    started_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[webhooks/twilio/voice] calls insert failed:", error);
    // Don't fail the call over a logging error — the caller still deserves
    // to reach the receptionist.
  }

  // A <Pause> as the very first verb delays Twilio picking up the call by
  // that many seconds (docs.twilio.com/docs/voice/twiml/pause) — the caller
  // hears normal ringback for that stretch, same as any phone that doesn't
  // answer instantly. ~30s ≈ 5 rings at the standard US ~6s ring cadence.
  // Skipped when the business's own phone already rang first above — that
  // already gave the caller a real ring period before falling back here.
  const alreadyRangBusinessPhone = Boolean(business?.phone) && dialCallStatus !== undefined;
  const ringPause = alreadyRangBusinessPhone ? "" : `<Pause length="30"/>`;

  return twiml(`<Response>${ringPause}<Dial><Sip>sip:${registered.call_id}@sip.retellai.com</Sip></Dial></Response>`);
}
