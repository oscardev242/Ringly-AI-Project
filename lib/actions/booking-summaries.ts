"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

export type BookingSummary = {
  id: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  service: string | null;
  location: string | null;
  startsAt: string;
  status: "confirmed" | "cancelled";
  createdAt: string;
};

export type BookingSummariesResult = {
  summaries: BookingSummary[];
  // IANA timezone name — the business's own, not the viewer's browser —
  // so the dashboard can render startsAt in the business's local time
  // regardless of where the person looking at it happens to be.
  timeZone: string;
};

// A "booking summary" is read straight off the `appointments` table
// (booked_by = 'ringly'), not a separate copied-over table — see the
// migration note in supabase/migrations/0010_booking_summaries.sql for why.
// RLS on `appointments` (members can read; see 0003_calendar_integration.sql)
// is what actually enforces that a business only ever sees its own rows
// here — this query doesn't additionally need its own policy.
export async function getBookingSummaries(
  limit = 50,
): Promise<BookingSummariesResult | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data: business }, { data, error }] = await Promise.all([
    supabase
      .from("businesses")
      .select("timezone")
      .eq("id", membership.businessId)
      .maybeSingle(),
    supabase
      .from("appointments")
      .select(
        "id, customer_name, customer_phone, customer_email, service, location, starts_at, status, created_at",
      )
      .eq("business_id", membership.businessId)
      .eq("booked_by", "ringly")
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);

  if (error) {
    console.error("[getBookingSummaries] query failed:", error);
    return { error: "Couldn't load booking summaries." };
  }

  return {
    timeZone: business?.timezone || "UTC",
    summaries: (data ?? []).map((a) => ({
      id: a.id,
      customerName: a.customer_name,
      customerPhone: a.customer_phone,
      customerEmail: a.customer_email,
      service: a.service,
      location: a.location,
      startsAt: a.starts_at,
      status: a.status,
      createdAt: a.created_at,
    })),
  };
}
