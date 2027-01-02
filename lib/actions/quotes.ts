"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { sendCustomerText, sendCustomerEmail } from "@/lib/actions/messages";

export type ActionState = { error: string } | { success: true } | undefined;

export type QuoteStatus = "needs_review" | "ready" | "sent" | "delivered" | "accepted" | "declined";

export type QuoteRow = {
  id: string;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  service: string;
  matchedServiceName: string | null;
  jobDescription: string | null;
  location: string | null;
  priceLow: number | null;
  priceHigh: number | null;
  status: QuoteStatus;
  reviewReason: string | null;
  sentAt: string | null;
  respondedAt: string | null;
  createdAt: string;
};

function requireStaffOrOwner(role: string | undefined): string | null {
  if (role !== "owner" && role !== "staff") return "Only staff or the owner can manage quotes.";
  return null;
}

export async function listQuotes(): Promise<QuoteRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .select(
      "id, customer_id, customer_name, customer_phone, customer_email, service, matched_service_name, job_description, location, price_low, price_high, status, review_reason, sent_at, responded_at, created_at",
    )
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("[listQuotes] query failed:", error);
    return { error: "Couldn't load quotes." };
  }

  return (data ?? []).map((q) => ({
    id: q.id,
    customerId: q.customer_id,
    customerName: q.customer_name,
    customerPhone: q.customer_phone,
    customerEmail: q.customer_email,
    service: q.service,
    matchedServiceName: q.matched_service_name,
    jobDescription: q.job_description,
    location: q.location,
    priceLow: q.price_low === null ? null : Number(q.price_low),
    priceHigh: q.price_high === null ? null : Number(q.price_high),
    status: q.status,
    reviewReason: q.review_reason,
    sentAt: q.sent_at,
    respondedAt: q.responded_at,
    createdAt: q.created_at,
  }));
}

// A quote stuck in 'needs_review' (no configured price matched) gets a
// price set by hand here, which also moves it to 'ready' — the only way a
// quote reaches 'ready' without a configured-service match, since the
// webhook itself never guesses a price (see lib/quoting.ts).
export async function setQuotePrice(
  quoteId: string,
  priceLow: number,
  priceHigh: number,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  const roleError = requireStaffOrOwner(membership.role);
  if (roleError) return { error: roleError };

  if (!Number.isFinite(priceLow) || !Number.isFinite(priceHigh) || priceLow < 0 || priceHigh < priceLow) {
    return { error: "Enter a valid price range." };
  }

  const supabase = await createClient();
  // Scoped to needs_review so this can only fill in a missing price, never
  // silently overwrite a price that's already ready, sent or responded to.
  const { data, error } = await supabase
    .from("quotes")
    .update({ price_low: priceLow, price_high: priceHigh, status: "ready", review_reason: null, updated_at: new Date().toISOString() })
    .eq("id", quoteId)
    .eq("business_id", membership.businessId)
    .eq("status", "needs_review")
    .select("id");

  if (error) {
    console.error("[setQuotePrice] update failed:", error);
    return { error: "Couldn't save this price." };
  }
  if (!data || data.length === 0) {
    return { error: "This quote isn't awaiting a price anymore. Refresh to see its current status." };
  }

  revalidatePath("/automations");
  return { success: true };
}

function formatQuoteMessage(q: {
  service: string;
  jobDescription: string | null;
  priceLow: number | null;
  priceHigh: number | null;
  businessName: string;
}): string {
  const priceLine =
    q.priceLow !== null && q.priceHigh !== null
      ? q.priceLow === q.priceHigh
        ? `A$${q.priceLow}`
        : `A$${q.priceLow} to A$${q.priceHigh}`
      : "to be confirmed";
  return [
    `Quote from ${q.businessName}`,
    "",
    `Service: ${q.service}`,
    q.jobDescription ? `Job: ${q.jobDescription}` : null,
    `Estimated price: ${priceLine}`,
    "",
    "Reply YES to accept, or call us with any questions.",
  ]
    .filter(Boolean)
    .join("\n");
}

// Sending is always an explicit action here — never automatic the moment a
// quote is generated (see AutoQuotingConfig's comment in lib/automations.ts)
// — and only ever for a 'ready' quote, so an unpriced ('needs_review') one
// can never go out (spec: "Never send a quote if the pricing calculation is
// incomplete or unreliable"). Reuses sendCustomerText/sendCustomerEmail
// directly, so it gets their existing consent checks, phone-connection
// checks and customer_messages logging for free.
export async function sendQuote(quoteId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  const roleError = requireStaffOrOwner(membership.role);
  if (roleError) return { error: roleError };

  const supabase = await createClient();
  const { data: quote, error: fetchError } = await supabase
    .from("quotes")
    .select("id, customer_id, customer_phone, customer_email, service, job_description, price_low, price_high, status")
    .eq("id", quoteId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (fetchError || !quote) return { error: "Quote not found." };
  if (quote.status === "sent" || quote.status === "delivered" || quote.status === "accepted" || quote.status === "declined") {
    return { error: "This quote has already been sent." };
  }
  if (quote.status === "needs_review") {
    return { error: "Set a price for this quote before sending it." };
  }
  if (!quote.customer_id) {
    return { error: "No customer record to send this to — add a phone number or email to this quote first." };
  }
  if (!quote.customer_phone && !quote.customer_email) {
    return { error: "This quote has no phone number or email to send to." };
  }

  const message = formatQuoteMessage({
    service: quote.service,
    jobDescription: quote.job_description,
    priceLow: quote.price_low === null ? null : Number(quote.price_low),
    priceHigh: quote.price_high === null ? null : Number(quote.price_high),
    businessName: membership.businessName,
  });

  let sendError: string | null = null;
  if (quote.customer_phone) {
    const result = await sendCustomerText(quote.customer_id, message);
    if ("error" in result) sendError = result.error;
  } else if (quote.customer_email) {
    const result = await sendCustomerEmail(quote.customer_id, `Your quote from ${membership.businessName}`, message);
    if (result && "error" in result) sendError = result.error;
  }

  if (sendError) return { error: sendError };

  const { data, error } = await supabase
    .from("quotes")
    .update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", quoteId)
    .eq("business_id", membership.businessId)
    .select("id");

  if (error || !data || data.length === 0) {
    if (error) console.error("[sendQuote] status update failed:", error);
    return { error: "Sent the quote, but couldn't update its status here. Refresh to check." };
  }

  revalidatePath("/automations");
  return { success: true };
}

// Manual outcome tracking — nothing currently parses a customer's SMS reply
// into an automatic accept/decline (see the final report's "left for
// later" list), so a staff member records the outcome here instead.
export async function setQuoteResponse(quoteId: string, accepted: boolean): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  const roleError = requireStaffOrOwner(membership.role);
  if (roleError) return { error: roleError };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .update({
      status: accepted ? "accepted" : "declined",
      responded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", quoteId)
    .eq("business_id", membership.businessId)
    .in("status", ["sent", "delivered"])
    .select("id");

  if (error) {
    console.error("[setQuoteResponse] update failed:", error);
    return { error: "Couldn't update this quote." };
  }
  if (!data || data.length === 0) {
    return { error: "This quote isn't awaiting a response — it may have already been marked, or hasn't been sent yet." };
  }

  revalidatePath("/automations");
  return { success: true };
}
