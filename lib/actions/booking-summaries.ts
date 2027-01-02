"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getAutomation } from "@/lib/automations";

export type BookingStatus = "confirmed" | "cancelled" | "completed";

export type BookingListItem = {
  id: string;
  customerName: string | null;
  service: string | null;
  location: string | null;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  // True only when this appointment's time was genuinely changed after it
  // was first booked (lib/booking.ts's rescheduleAppointmentCore sets
  // rescheduled_at) — never guessed from the data looking unusual.
  wasRescheduled: boolean;
  // Retell's own post-call summary for the call that booked this, when one
  // exists (joined from the calls table by retell_call_id) — null for an
  // older booking made before this was tracked, or one whose call_analyzed
  // event hasn't arrived yet. Never a placeholder description.
  callSummary: string | null;
};

export type OverviewBookingSummary = {
  timeZone: string;
  bookedToday: number;
  bookedThisWeek: number;
  comingUpCount: number;
  // The 3 soonest upcoming confirmed bookings — "Next up" on the Overview
  // card. comingUpCount can be larger; "View all bookings" is how the rest
  // are reached.
  nextUp: BookingListItem[];
};

export type AllBookingsResult = {
  timeZone: string;
  upcoming: BookingListItem[];
  past: BookingListItem[];
};

export type BookingDetail = {
  id: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  service: string | null;
  location: string | null;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  createdAt: string;
  timeZone: string;
  businessType: string;
  // null = couldn't be determined (no customer record linked to this
  // booking at all) — shown as "wasn't given", never guessed either way.
  isNewCustomer: boolean | null;
  // Only set when this booking's Retell call_id resolved to a real calls
  // row with a recording — never a placeholder/sample URL.
  recordingUrl: string | null;
  // Retell's own post-call summary, same source as BookingListItem's
  // callSummary — null when no call is linked or it has none yet.
  callSummary: string | null;
  // Only set when the business has job_reminders enabled and this booking
  // is still ahead of the nearest configured interval — a real computed
  // time, not an assumption that a reminder exists.
  reminderAt: string | null;
  // Reschedule requires a calendar event to move (apiroc_event_id) and a
  // still-future confirmed booking.
  canReschedule: boolean;
};

type AppointmentRow = {
  id: string;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  customer_id: string | null;
  service: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  created_at: string;
  rescheduled_at: string | null;
  apiroc_event_id?: string | null;
  retell_call_id?: string | null;
};

function toListItem(a: AppointmentRow, callSummaries: Map<string, string>): BookingListItem {
  return {
    id: a.id,
    customerName: a.customer_name,
    service: a.service,
    location: a.location,
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    status: a.status,
    wasRescheduled: a.rescheduled_at != null,
    callSummary: a.retell_call_id ? (callSummaries.get(a.retell_call_id) ?? null) : null,
  };
}

// Batches one `calls` lookup for every retell_call_id across a page of
// bookings, instead of one query per row — same shape join
// getBookingDetail does individually for a single booking.
async function fetchCallSummaries(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
  rows: AppointmentRow[],
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.retell_call_id).filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  const { data } = await supabase
    .from("calls")
    .select("retell_call_id, summary")
    .eq("business_id", businessId)
    .in("retell_call_id", ids);
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    if (row.summary) map.set(row.retell_call_id, row.summary);
  }
  return map;
}

const LIST_COLUMNS =
  "id, customer_name, customer_phone, customer_email, customer_id, service, location, starts_at, ends_at, status, created_at, rescheduled_at, apiroc_event_id, retell_call_id";

// A "booking" is read straight off the `appointments` table (booked_by =
// 'ringly'), not a separate copied-over table — see the migration note in
// supabase/migrations/0010_booking_summaries.sql for why. RLS on
// `appointments` (members can read; see 0003_calendar_integration.sql) is
// what actually enforces that a business only ever sees its own rows here.
export async function getOverviewBookingSummary(): Promise<OverviewBookingSummary | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const now = new Date();
  // Matches the "today" boundary lib/actions/overview.ts already uses for
  // its other stat tiles on the same page — kept consistent rather than
  // switching this one tile to a business-timezone boundary the rest of
  // the page doesn't use.
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 86400000);
  const weekStart = new Date(todayStart.getTime() - 6 * 86400000);

  const [{ data: business }, { count: bookedToday }, { count: bookedThisWeek }, { count: comingUpCount }, { data: nextUpRows, error }] =
    await Promise.all([
      supabase.from("businesses").select("timezone").eq("id", membership.businessId).maybeSingle(),
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .gte("created_at", todayStart.toISOString())
        .lt("created_at", todayEnd.toISOString()),
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .gte("created_at", weekStart.toISOString())
        .lt("created_at", todayEnd.toISOString()),
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .eq("status", "confirmed")
        .gte("starts_at", now.toISOString()),
      supabase
        .from("appointments")
        .select(LIST_COLUMNS)
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .eq("status", "confirmed")
        .gte("starts_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(3),
    ]);

  if (error) {
    console.error("[getOverviewBookingSummary] query failed:", error);
    return { error: "Couldn't load booking summaries." };
  }

  const callSummaries = await fetchCallSummaries(supabase, membership.businessId, nextUpRows ?? []);

  return {
    timeZone: business?.timezone || "UTC",
    bookedToday: bookedToday ?? 0,
    bookedThisWeek: bookedThisWeek ?? 0,
    comingUpCount: comingUpCount ?? 0,
    nextUp: (nextUpRows ?? []).map((row) => toListItem(row, callSummaries)),
  };
}

export async function getAllBookings(): Promise<AllBookingsResult | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const now = new Date().toISOString();

  const [{ data: business }, { data: upcomingRows, error: upcomingError }, { data: pastRows, error: pastError }] =
    await Promise.all([
      supabase.from("businesses").select("timezone").eq("id", membership.businessId).maybeSingle(),
      supabase
        .from("appointments")
        .select(LIST_COLUMNS)
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .eq("status", "confirmed")
        .gte("starts_at", now)
        .order("starts_at", { ascending: true })
        .limit(200),
      supabase
        .from("appointments")
        .select(LIST_COLUMNS)
        .eq("business_id", membership.businessId)
        .eq("booked_by", "ringly")
        .or(`starts_at.lt.${now},status.neq.confirmed`)
        .order("starts_at", { ascending: false })
        .limit(200),
    ]);

  if (upcomingError || pastError) {
    console.error("[getAllBookings] query failed:", upcomingError ?? pastError);
    return { error: "Couldn't load bookings." };
  }

  const callSummaries = await fetchCallSummaries(
    supabase,
    membership.businessId,
    [...(upcomingRows ?? []), ...(pastRows ?? [])],
  );

  return {
    timeZone: business?.timezone || "UTC",
    upcoming: (upcomingRows ?? []).map((row) => toListItem(row, callSummaries)),
    past: (pastRows ?? []).map((row) => toListItem(row, callSummaries)),
  };
}

export async function getBookingDetail(id: string): Promise<BookingDetail | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data: business }, { data: appointment, error }] = await Promise.all([
    supabase.from("businesses").select("timezone, business_type").eq("id", membership.businessId).maybeSingle(),
    supabase
      .from("appointments")
      .select(LIST_COLUMNS)
      .eq("id", id)
      .eq("business_id", membership.businessId)
      .maybeSingle(),
  ]);

  if (error) {
    console.error("[getBookingDetail] query failed:", error);
    return { error: "Couldn't load this booking." };
  }
  if (!appointment) return { error: "Booking not found." };

  const timeZone = business?.timezone || "UTC";
  const row = appointment as AppointmentRow;

  // "New customer" is a real count of this customer's OTHER appointments
  // for this business, not a guess — null (shown as "wasn't given") only
  // when there's no linked customer record to count against at all.
  let isNewCustomer: boolean | null = null;
  if (row.customer_id) {
    const { count } = await supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", row.customer_id)
      .neq("id", row.id);
    isNewCustomer = (count ?? 0) === 0;
  }

  let recordingUrl: string | null = null;
  let callSummary: string | null = null;
  if (row.retell_call_id) {
    const { data: call } = await supabase
      .from("calls")
      .select("recording_url, summary")
      .eq("business_id", membership.businessId)
      .eq("retell_call_id", row.retell_call_id)
      .maybeSingle();
    recordingUrl = call?.recording_url ?? null;
    callSummary = call?.summary ?? null;
  }

  let reminderAt: string | null = null;
  if (row.status === "confirmed" && new Date(row.starts_at).getTime() > Date.now()) {
    const reminderConfig = await getAutomation(supabase, membership.businessId, "job_reminders");
    if (reminderConfig?.enabled && reminderConfig.config.intervalsMinutes.length > 0) {
      const soonestIntervalMinutes = Math.min(...reminderConfig.config.intervalsMinutes);
      reminderAt = new Date(new Date(row.starts_at).getTime() - soonestIntervalMinutes * 60000).toISOString();
    }
  }

  return {
    id: row.id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    service: row.service,
    location: row.location,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    createdAt: (appointment as { created_at: string }).created_at,
    timeZone,
    businessType: business?.business_type ?? "other",
    isNewCustomer,
    recordingUrl,
    callSummary,
    reminderAt,
    canReschedule:
      row.status === "confirmed" && !!row.apiroc_event_id && new Date(row.starts_at).getTime() > Date.now(),
  };
}
