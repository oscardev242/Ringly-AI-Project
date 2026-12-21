import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createEvent, listCalendars, listEvents, type CreateEventInput } from "@/lib/apiroc";
import { findOrCreateCustomer } from "@/lib/customers";

export type ConfirmBookingInput = {
  businessId: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  service?: string | null;
  location?: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  notes?: string | null;
  // "ringly" = the AI receptionist confirmed this live on a call; "staff" =
  // someone on the dashboard added it. Only "ringly" bookings raise a
  // notification (see below) — a staff member booking it themselves already
  // knows about it — and only "ringly" bookings show up as a booking
  // summary (lib/actions/booking-summaries.ts reads appointments straight
  // back out, filtered to booked_by = 'ringly').
  bookedBy: "ringly" | "staff";
};

export type ConfirmBookingResult = { appointmentId: string } | { error: string };

// The one place that actually confirms a booking: creates the calendar
// event via Apiroc, saves the appointments row, and (for an AI-confirmed
// booking) raises an in-app notification. Shared by the dashboard's "Add
// appointment" dialog (lib/actions/calendar.ts, session-scoped Supabase
// client, bookedBy "staff") and the live AI-booking webhook
// (app/api/webhooks/retell/book-appointment/route.ts, admin Supabase
// client — a webhook has no user session to scope a client to — bookedBy
// "ringly") so neither path can drift from the other.
//
// Notified directly via a plain insert, not lib/actions/notifications.ts's
// createNotification() — that action calls getCurrentMembership(), which
// needs a signed-in user's cookies and would always fail for the webhook
// caller. RLS still applies when `supabase` is the session client (its
// "staff and owners can create notifications" policy); the admin client
// bypasses RLS by design (service_role), same as every other webhook
// handler in this codebase.
export async function confirmBooking(
  supabase: SupabaseClient,
  input: ConfirmBookingInput,
): Promise<ConfirmBookingResult> {
  const { data: connection } = await supabase
    .from("calendar_connections")
    .select("id, apiroc_end_user_account_id, status")
    .eq("business_id", input.businessId)
    .eq("status", "connected")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!connection) {
    return { error: "Calendar isn't connected." };
  }

  let apirocCalendarId: string;
  try {
    const calendars = await listCalendars(connection.apiroc_end_user_account_id);
    const primary = calendars.find((c) => c.isPrimary) ?? calendars[0];
    if (!primary) return { error: "No calendar found to book on." };
    apirocCalendarId = primary.id;
  } catch (err) {
    console.error("[confirmBooking] listCalendars failed:", err);
    return { error: "Couldn't reach the calendar provider. Try again." };
  }

  const eventInput: CreateEventInput = {
    title: input.customerName,
    description: input.notes ?? undefined,
    start: { dateTime: input.startsAt, timeZone: input.timeZone },
    end: { dateTime: input.endsAt, timeZone: input.timeZone },
  };

  let event;
  try {
    event = await createEvent(connection.apiroc_end_user_account_id, apirocCalendarId, eventInput);
  } catch (err) {
    console.error("[confirmBooking] Apiroc createEvent failed:", err);
    return { error: "Couldn't create the appointment on the calendar. Try again." };
  }

  const { data, error } = await supabase
    .from("appointments")
    .insert({
      business_id: input.businessId,
      calendar_connection_id: connection.id,
      apiroc_event_id: event.id,
      apiroc_calendar_id: apirocCalendarId,
      customer_name: input.customerName,
      customer_phone: input.customerPhone ?? null,
      customer_email: input.customerEmail ?? null,
      service: input.service ?? null,
      location: input.location ?? null,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      booked_by: input.bookedBy,
      notes: input.notes ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[confirmBooking] appointments insert failed:", error);
    // The calendar event was already created — leave it rather than risk a
    // partial-rollback bug; surface the mismatch instead of hiding it.
    return {
      error:
        "Appointment was created on the calendar, but saving it here failed. Check your calendar directly.",
    };
  }

  // A confirmed job is a real customer relationship, regardless of who
  // booked it (staff or the AI) — find or create their Customer Base
  // record so this booking shows up under their profile. Best-effort: a
  // failure here shouldn't undo an appointment that already exists on the
  // business's real calendar.
  const customerResult = await findOrCreateCustomer(supabase, {
    businessId: input.businessId,
    phone: input.customerPhone,
    email: input.customerEmail,
    name: input.customerName,
    markActive: true,
  });
  if ("error" in customerResult) {
    console.error("[confirmBooking] findOrCreateCustomer failed:", customerResult.error);
  }

  if (input.bookedBy === "ringly") {
    const whenLocal = new Date(input.startsAt).toLocaleString("en-US", {
      timeZone: input.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const { error: notifyError } = await supabase.from("notifications").insert({
      business_id: input.businessId,
      type: "appointment_change",
      title: `New job booked: ${input.customerName}`,
      body: [input.service, `${whenLocal} (business time)`, input.location].filter(Boolean).join(" · "),
    });
    if (notifyError) {
      console.error("[confirmBooking] notification insert failed:", notifyError);
    }
  }

  return { appointmentId: data.id };
}

// Checks Apiroc's live calendar for anything already booked that overlaps
// [startsAt, endsAt) — the AI must never double-book a slot it hasn't
// actually confirmed is free. Returns true if the slot is clear.
export async function isSlotFree(
  apirocEndUserAccountId: string,
  apirocCalendarId: string,
  startsAt: string,
  endsAt: string,
  timeZone: string,
): Promise<boolean> {
  const events = await listEvents(apirocEndUserAccountId, apirocCalendarId, {
    startDateTime: startsAt,
    endDateTime: endsAt,
    timeZone,
  });
  return !events.some((e) => !e.isCancelled);
}
