import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type FindOrCreateCustomerInput = {
  businessId: string;
  phone?: string | null;
  email?: string | null;
  name?: string | null;
  // True when this association comes from a real, confirmed job (a
  // booking) rather than just an inbound call with no other context yet —
  // bumps a "lead" customer to "active" the moment they actually book
  // something, without overwriting a status someone set deliberately
  // (e.g. "past").
  markActive?: boolean;
};

export type FindOrCreateCustomerResult = { customerId: string; existed: boolean } | { error: string };

// The one place a customer record gets created or matched from a real
// event (a call coming in, a booking being confirmed) — shared by
// app/api/webhooks/twilio/voice/route.ts and lib/booking.ts so there's one
// definition of "the same customer" (match by phone, then by email) and one
// place dedupe happens, not two that could drift. Matches customers.ts's
// existing manual-CRUD dedupe (the unique indexes on (business_id, phone)
// and (business_id, lower(email))) rather than replacing it — this just
// means those same guarantees now also apply to customers created
// automatically, not only ones a staff member typed in by hand.
export async function findOrCreateCustomer(
  supabase: SupabaseClient,
  input: FindOrCreateCustomerInput,
): Promise<FindOrCreateCustomerResult> {
  const phone = input.phone?.trim() || null;
  const email = input.email?.trim().toLowerCase() || null;
  const name = input.name?.trim() || null;

  if (!phone && !email) {
    return { error: "Need a phone number or email to identify a customer." };
  }

  const findExisting = () => {
    const orParts: string[] = [];
    if (phone) orParts.push(`phone.eq.${phone}`);
    if (email) orParts.push(`email.ilike.${email}`);
    return supabase
      .from("customers")
      .select("id, name, phone, email, status")
      .eq("business_id", input.businessId)
      .or(orParts.join(","))
      .limit(1)
      .maybeSingle();
  };

  const { data: existing } = await findExisting();

  if (existing) {
    const patch: Record<string, unknown> = {};
    if (!existing.name && name) patch.name = name;
    if (!existing.phone && phone) patch.phone = phone;
    if (!existing.email && email) patch.email = email;
    if (input.markActive && existing.status === "lead") patch.status = "active";
    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString();
      const { error } = await supabase.from("customers").update(patch).eq("id", existing.id);
      if (error) console.error("[findOrCreateCustomer] backfill update failed:", error);
    }
    return { customerId: existing.id, existed: true };
  }

  const { data: created, error } = await supabase
    .from("customers")
    .insert({
      business_id: input.businessId,
      name,
      phone,
      email,
      status: input.markActive ? "active" : "lead",
    })
    .select("id")
    .single();

  if (error || !created) {
    // A concurrent request for the same phone/email can race past the
    // find-then-insert above — the unique indexes this relies on
    // (customers_business_phone_idx, customers_business_email_idx) turn
    // that into a 23505 here rather than a duplicate row. Re-fetch instead
    // of surfacing an error for what is, from the caller's point of view,
    // a successful match.
    if (error?.code === "23505") {
      const { data: retried } = await findExisting();
      if (retried) return { customerId: retried.id, existed: true };
    }
    console.error("[findOrCreateCustomer] insert failed:", error);
    return { error: "Couldn't save this customer." };
  }

  return { customerId: created.id, existed: false };
}
