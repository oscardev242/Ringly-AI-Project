import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRetellSignature } from "@/lib/retell";
import { resolveBusinessFromRetellCall } from "@/lib/retell-call";
import { findOrCreateCustomer } from "@/lib/customers";
import { getAutomation, isAutomationAllowedForPlan } from "@/lib/automations";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { matchServicePrice } from "@/lib/quoting";
import type { ServiceDraft } from "@/lib/actions/knowledge-assistant";

// The live endpoint behind the request_quote custom function
// (lib/retell.ts, requestQuoteTool) — Retell calls this mid-call, while the
// caller is still on the line. See book-appointment/route.ts for the
// request/response contract this mirrors.
type RetellFunctionCallBody = {
  name: string;
  call?: {
    call_id?: string;
    agent_id?: string;
  };
  args?: {
    customer_name?: string;
    customer_phone?: string;
    customer_email?: string;
    service?: string;
    job_description?: string;
    location?: string;
  };
};

// Always 200 — same reasoning as book-appointment/route.ts: a declined or
// needs-review quote is still a successful tool call that tells the agent
// what to say next, which only a 2xx response conveys.
function toolResult(body: Record<string, unknown>) {
  return NextResponse.json(body);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-retell-signature");

  if (!isValidRetellSignature(signature, rawBody)) {
    console.error("[webhooks/retell/request-quote] invalid signature");
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: RetellFunctionCallBody;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }

  const call = payload.call ?? {};
  const args = payload.args ?? {};
  const supabase = createAdminClient();

  const resolved = await resolveBusinessFromRetellCall(supabase, call);
  if (!resolved) {
    console.error("[webhooks/retell/request-quote] couldn't resolve a business for call", call.call_id, call.agent_id);
    return toolResult({ quoted: false, reason: "Couldn't identify this business. Take a message instead." });
  }
  const { businessId, callerPhoneFallback, isDemo } = resolved;

  const service = args.service?.trim();
  const jobDescription = args.job_description?.trim();
  if (!service || !jobDescription) {
    return toolResult({
      quoted: false,
      reason: "Missing the job type or a description of it. Ask the caller, then try again.",
    });
  }

  const planId = await getBusinessPlanId(supabase, businessId);
  if (!isAutomationAllowedForPlan(planId, "auto_quoting")) {
    return toolResult({
      quoted: false,
      reason: "Automatic quoting isn't available on this business's plan. Take a message with the job details instead.",
    });
  }
  const automation = await getAutomation(supabase, businessId, "auto_quoting");
  if (!automation.enabled) {
    return toolResult({
      quoted: false,
      reason: "Automatic quoting isn't turned on for this business. Take a message with the job details instead.",
    });
  }

  const customerName = args.customer_name?.trim() || undefined;
  const customerPhone = callerPhoneFallback || args.customer_phone?.trim() || undefined;
  const customerEmail = args.customer_email?.trim() || undefined;
  const location = args.location?.trim() || null;

  // Demo/test call ("Test your receptionist") — price it the same way a
  // real call would be (so the demo behaves like the real thing), but
  // never write a quotes row or a customer record for it.
  if (isDemo) {
    const services = await loadServices(supabase, businessId);
    const priced = matchServicePrice(services, service);
    return toolResult({
      quoted: true,
      demo: true,
      needs_review: priced.needsReview,
      price_low: priced.priceLow,
      price_high: priced.priceHigh,
      confirmation: priced.needsReview
        ? "I can't give you a firm price for that right now — someone will follow up with a quote. (This is a test call — nothing was saved.)"
        : `That typically runs $${priced.priceLow} to $${priced.priceHigh}. (This is a test call — nothing was saved.)`,
    });
  }

  const services = await loadServices(supabase, businessId);
  const priced = matchServicePrice(services, service);

  const customerResult = await findOrCreateCustomer(supabase, {
    businessId,
    name: customerName,
    phone: customerPhone,
    email: customerEmail,
  });
  const customerId = "error" in customerResult ? null : customerResult.customerId;
  const resolvedCallId = call.call_id ? await callRowId(supabase, call.call_id) : null;

  const { data: inserted, error } = await supabase
    .from("quotes")
    .insert({
      business_id: businessId,
      call_id: resolvedCallId,
      customer_id: customerId,
      customer_name: customerName ?? null,
      customer_phone: customerPhone ?? null,
      customer_email: customerEmail ?? null,
      service,
      matched_service_name: priced.matchedServiceName,
      job_description: jobDescription,
      location,
      price_low: priced.priceLow,
      price_high: priced.priceHigh,
      status: priced.needsReview ? "needs_review" : "ready",
      review_reason: priced.reviewReason,
    })
    .select("id")
    .single();

  if (error) {
    // 23505 = the unique dedupe index on (call_id) — Retell retried this
    // same tool call; don't create a second quote for one call.
    if (error.code === "23505") {
      return toolResult({
        quoted: true,
        already_requested: true,
        confirmation: "I've already got that priced up for you.",
      });
    }
    console.error("[webhooks/retell/request-quote] insert failed:", error);
    return toolResult({ quoted: false, reason: "Something went wrong working that out. Take a message instead." });
  }

  const { error: notificationError } = await supabase.from("notifications").insert({
    business_id: businessId,
    type: "quote_ready",
    title: priced.needsReview ? "A quote needs your review" : "A new quote is ready to send",
    body: `${customerName ?? "A caller"} asked about ${service}.`,
  });
  if (notificationError) {
    // Non-fatal — the quote itself is already saved and will show up in the
    // dashboard's Quotes list regardless. Log it so a broken notification
    // pipeline doesn't go unnoticed.
    console.error("[webhooks/retell/request-quote] notification insert failed:", notificationError);
  }

  return toolResult({
    quoted: true,
    quote_id: inserted.id,
    needs_review: priced.needsReview,
    price_low: priced.priceLow,
    price_high: priced.priceHigh,
    confirmation: priced.needsReview
      ? "I can't give you a firm price for that right now — someone will follow up with a quote shortly."
      : `That typically runs $${priced.priceLow} to $${priced.priceHigh}. We'll follow up to confirm.`,
  });
}

async function loadServices(
  supabase: ReturnType<typeof createAdminClient>,
  businessId: string,
): Promise<ServiceDraft[]> {
  const { data } = await supabase
    .from("business_knowledge")
    .select("services")
    .eq("business_id", businessId)
    .maybeSingle<{ services: ServiceDraft[] | null }>();
  return data?.services ?? [];
}

// quotes.call_id references `calls.id` (a Supabase uuid), not Retell's own
// call_id string — resolve one from the other the same way
// resolveBusinessFromRetellCall does, so the dedupe index above is keyed on
// the real row, not Retell's id.
async function callRowId(
  supabase: ReturnType<typeof createAdminClient>,
  retellCallId: string,
): Promise<string | null> {
  const { data } = await supabase.from("calls").select("id").eq("retell_call_id", retellCallId).maybeSingle();
  return data?.id ?? null;
}
