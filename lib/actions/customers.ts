"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { recordSmsConsent, buildConsentText } from "@/lib/sms-consent";

export type ActionState = { error: string } | { success: true } | undefined;

export type CustomerRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  status: "lead" | "active" | "past";
  notes: string | null;
  lastHeardFrom: string | null;
  messageCount: number;
  bookingCount: number;
  isReturning: boolean;
  valueTier: "high" | "standard" | "low" | "unknown";
  valueTierReason: string | null;
  valueTierOverride: boolean;
};

export type CustomerCallRow = {
  id: string;
  direction: "inbound" | "outbound";
  status: string;
  outcome: string;
  summary: string | null;
  startedAt: string | null;
  createdAt: string;
  durationSeconds: number | null;
};

export type CustomerBookingRow = {
  id: string;
  service: string | null;
  location: string | null;
  startsAt: string;
  status: "confirmed" | "cancelled";
  bookedBy: "ringly" | "staff";
};

// Call stats are computed from the `calls` table at read time, matched by
// phone number, rather than duplicated onto the customer row — a customer's
// "last heard from"/"messages" can never drift out of sync with the calls it
// comes from this way.
async function callStatsByPhone(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
): Promise<Map<string, { lastHeardFrom: string; messageCount: number }>> {
  const { data } = await supabase
    .from("calls")
    .select("from_number, created_at")
    .eq("business_id", businessId)
    .not("from_number", "is", null);

  const stats = new Map<string, { lastHeardFrom: string; messageCount: number }>();
  for (const row of data ?? []) {
    const existing = stats.get(row.from_number!);
    if (!existing) {
      stats.set(row.from_number!, { lastHeardFrom: row.created_at, messageCount: 1 });
    } else {
      existing.messageCount += 1;
      if (new Date(row.created_at).getTime() > new Date(existing.lastHeardFrom).getTime()) {
        existing.lastHeardFrom = row.created_at;
      }
    }
  }
  return stats;
}

// Same "compute at read time from the real table, don't duplicate a count
// onto the customer row" approach as callStatsByPhone, extended to match
// on email too since a booking (unlike a call) often only has an email. A
// booking can match a customer by phone, by email, or both — the Set here
// is what stops a phone+email match from double-counting the same booking.
async function bookingCountsByCustomer(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
  customers: { id: string; phone: string | null; email: string | null }[],
): Promise<Map<string, number>> {
  const { data } = await supabase
    .from("appointments")
    .select("id, customer_phone, customer_email")
    .eq("business_id", businessId);

  const appointments = data ?? [];
  const counts = new Map<string, number>();
  for (const c of customers) {
    if (!c.phone && !c.email) continue;
    const matched = new Set<string>();
    for (const a of appointments) {
      if (c.phone && a.customer_phone === c.phone) matched.add(a.id);
      else if (c.email && a.customer_email && a.customer_email.toLowerCase() === c.email.toLowerCase()) {
        matched.add(a.id);
      }
    }
    if (matched.size > 0) counts.set(c.id, matched.size);
  }
  return counts;
}

export async function listCustomers(
  search?: string,
): Promise<CustomerRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select("id, name, phone, email, status, notes, value_tier, value_tier_reason, value_tier_override")
    .eq("business_id", membership.businessId)
    .order("updated_at", { ascending: false });

  const trimmed = search?.trim();
  if (trimmed) {
    const escaped = trimmed.replace(/[%_]/g, (c) => `\\${c}`);
    query = query.or(
      `name.ilike.%${escaped}%,phone.ilike.%${escaped}%,email.ilike.%${escaped}%`,
    );
  }

  const [{ data, error }, stats] = await Promise.all([
    query,
    callStatsByPhone(supabase, membership.businessId),
  ]);

  if (error) {
    console.error("[listCustomers] query failed:", error);
    return { error: "Couldn't load customers." };
  }

  const bookingCounts = await bookingCountsByCustomer(supabase, membership.businessId, data ?? []);

  return (data ?? []).map((c) => {
    const s = c.phone ? stats.get(c.phone) : undefined;
    const messageCount = s?.messageCount ?? 0;
    const bookingCount = bookingCounts.get(c.id) ?? 0;
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      status: c.status,
      notes: c.notes,
      lastHeardFrom: s?.lastHeardFrom ?? null,
      messageCount,
      bookingCount,
      isReturning: messageCount > 1 || bookingCount > 0,
      valueTier: c.value_tier,
      valueTierReason: c.value_tier_reason,
      valueTierOverride: c.value_tier_override,
    };
  });
}

// Lets staff correct an automatic classification — "manually override" per
// the customer-value automation's spec. Setting value_tier_override marks
// it sticky: recomputeCustomerValueTier (lib/customer-value.ts) skips any
// customer with this flag set, so the override survives future calls/jobs.
export async function setCustomerValueTier(
  customerId: string,
  tier: "high" | "standard" | "low",
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireStaffOrOwner(membership.role)) {
    return { error: "Only staff or the owner can change a customer's value tier." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({
      value_tier: tier,
      value_tier_override: true,
      value_tier_reason: "Manually set by staff.",
      updated_at: new Date().toISOString(),
    })
    .eq("id", customerId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[setCustomerValueTier] update failed:", error);
    return { error: "Couldn't save this change." };
  }

  revalidatePath("/customers");
  return { success: true };
}

export async function getCustomerBookings(
  customerId: string,
): Promise<CustomerBookingRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("phone, email")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!customer || (!customer.phone && !customer.email)) return [];

  let query = supabase
    .from("appointments")
    .select("id, service, location, starts_at, status, booked_by, customer_phone, customer_email")
    .eq("business_id", membership.businessId)
    .order("starts_at", { ascending: false });

  const orParts: string[] = [];
  if (customer.phone) orParts.push(`customer_phone.eq.${customer.phone}`);
  if (customer.email) orParts.push(`customer_email.ilike.${customer.email}`);
  query = query.or(orParts.join(","));

  const { data, error } = await query;

  if (error) {
    console.error("[getCustomerBookings] query failed:", error);
    return { error: "Couldn't load this customer's bookings." };
  }

  return (data ?? []).map((a) => ({
    id: a.id,
    service: a.service,
    location: a.location,
    startsAt: a.starts_at,
    status: a.status,
    bookedBy: a.booked_by,
  }));
}

export async function getCustomerCallHistory(
  customerId: string,
): Promise<CustomerCallRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("phone")
    .eq("id", customerId)
    .eq("business_id", membership.businessId)
    .maybeSingle();

  if (!customer?.phone) return [];

  const { data, error } = await supabase
    .from("calls")
    .select("id, direction, status, outcome, summary, started_at, created_at, duration_seconds")
    .eq("business_id", membership.businessId)
    .eq("from_number", customer.phone)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[getCustomerCallHistory] query failed:", error);
    return { error: "Couldn't load this customer's call history." };
  }

  return (data ?? []).map((c) => ({
    id: c.id,
    direction: c.direction,
    status: c.status,
    outcome: c.outcome,
    summary: c.summary,
    startedAt: c.started_at,
    createdAt: c.created_at,
    durationSeconds: c.duration_seconds,
  }));
}

export type CustomerInput = {
  name: string;
  phone?: string;
  email?: string;
  status: "lead" | "active" | "past";
  notes?: string;
  // Both default to (and must start as) unchecked in every form — never
  // pass true here because a phone number was merely supplied. Each is
  // recorded as its own, independent consent grant (see lib/sms-consent.ts)
  // only when explicitly checked.
  smsConsentTransactional?: boolean;
  smsConsentMarketing?: boolean;
};

function requireStaffOrOwner(role: string | undefined) {
  return role === "owner" || role === "staff";
}

async function recordConsentFromForm(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: { businessId: string; businessName: string; customerId: string; phone: string | null; input: CustomerInput },
) {
  if (!opts.phone) return;
  if (opts.input.smsConsentTransactional) {
    const result = await recordSmsConsent(supabase, {
      businessId: opts.businessId,
      customerId: opts.customerId,
      phone: opts.phone,
      consentType: "transactional",
      consentText: buildConsentText(opts.businessName, "transactional"),
      source: "staff_customer_form",
    });
    if ("error" in result) console.error("[recordConsentFromForm] transactional failed:", result.error);
  }
  if (opts.input.smsConsentMarketing) {
    const result = await recordSmsConsent(supabase, {
      businessId: opts.businessId,
      customerId: opts.customerId,
      phone: opts.phone,
      consentType: "marketing",
      consentText: buildConsentText(opts.businessName, "marketing"),
      source: "staff_customer_form",
    });
    if ("error" in result) console.error("[recordConsentFromForm] marketing failed:", result.error);
  }
}

export async function createCustomer(input: CustomerInput): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireStaffOrOwner(membership.role)) {
    return { error: "Only staff or the owner can add customers." };
  }
  if (!input.name.trim()) return { error: "Enter a name." };

  const supabase = await createClient();
  const phone = input.phone?.trim() || null;
  const { data, error } = await supabase
    .from("customers")
    .insert({
      business_id: membership.businessId,
      name: input.name.trim(),
      phone,
      email: input.email?.trim() || null,
      status: input.status,
      notes: input.notes?.trim() || null,
    })
    .select("id")
    .single();

  if (error) {
    console.error("[createCustomer] insert failed:", error);
    if (error.code === "23505") {
      return { error: "A customer with this phone number already exists." };
    }
    return { error: "Couldn't add this customer. Try again." };
  }

  if (data) {
    await recordConsentFromForm(supabase, {
      businessId: membership.businessId,
      businessName: membership.businessName,
      customerId: data.id,
      phone,
      input,
    });
  }

  revalidatePath("/customers");
  return { success: true };
}

export async function updateCustomer(
  customerId: string,
  input: CustomerInput,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireStaffOrOwner(membership.role)) {
    return { error: "Only staff or the owner can edit customers." };
  }
  if (!input.name.trim()) return { error: "Enter a name." };

  const supabase = await createClient();
  const phone = input.phone?.trim() || null;
  const { error } = await supabase
    .from("customers")
    .update({
      name: input.name.trim(),
      phone,
      email: input.email?.trim() || null,
      status: input.status,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", customerId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[updateCustomer] update failed:", error);
    if (error.code === "23505") {
      return { error: "A customer with this phone number already exists." };
    }
    return { error: "Couldn't save those changes. Try again." };
  }

  await recordConsentFromForm(supabase, {
    businessId: membership.businessId,
    businessName: membership.businessName,
    customerId,
    phone,
    input,
  });

  revalidatePath("/customers");
  return { success: true };
}

export async function deleteCustomer(customerId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (!requireStaffOrOwner(membership.role)) {
    return { error: "Only staff or the owner can remove customers." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", customerId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[deleteCustomer] delete failed:", error);
    return { error: "Couldn't remove this customer. Try again." };
  }

  revalidatePath("/customers");
  return { success: true };
}
