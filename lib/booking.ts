import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createEvent, listCalendars, listEvents, deleteEvent, updateEvent, type CreateEventInput } from "@/lib/apiroc";
import { findOrCreateCustomer } from "@/lib/customers";
import { clearPendingRunsForTrigger } from "@/lib/automations";
import { markConnectionErrorIfExpired } from "@/lib/calendar-connection-health";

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
  // Retell's own call_id for the call that booked this, if any — lets the
  // booking detail page offer a real "Listen to the call" link (joined
  // against the calls table) instead of a fabricated one.
  retellCallId?: string | null;
  // "ringly" = the AI receptionist confirmed this live on a call; "staff" =
  // someone on the dashboard added it. Only "ringly" bookings raise a
  // notification (see below) — a staff member booking it themselves already
  // knows about it — and only "ringly" bookings show up as a booking
  // summary (lib/actions/booking-summaries.ts reads appointments straight
  // back out, filtered to booked_by = 'ringly').
  bookedBy: "ringly" | "staff";
};

export type ConfirmBookingResult =
  | { appointmentId: string; customerId: string | null }
  | { error: string };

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

  // A busy period (lib/actions/calendar.ts's createBusyPeriod) blocks a
  // window on the schedule from both the AI and staff's own "Add
  // appointment" dialog — checked here, in the one place both paths funnel
  // through, so neither can drift from the other. Overlap means the new
  // appointment starts before an existing block ends and ends after it
  // starts — a plain range intersection.
  const { data: blockingPeriod } = await supabase
    .from("busy_periods")
    .select("id")
    .eq("business_id", input.businessId)
    .lt("starts_at", input.endsAt)
    .gt("ends_at", input.startsAt)
    .limit(1)
    .maybeSingle();
  if (blockingPeriod) {
    return { error: "That time is blocked off on the schedule. Pick another time." };
  }

  let apirocCalendarId: string;
  try {
    const calendars = await listCalendars(connection.apiroc_end_user_account_id);
    const primary = calendars.find((c) => c.isPrimary) ?? calendars[0];
    if (!primary) return { error: "No calendar found to book on." };
    apirocCalendarId = primary.id;
  } catch (err) {
    console.error("[confirmBooking] listCalendars failed:", err);
    await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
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
    await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
    return { error: "Couldn't create the appointment on the calendar. Try again." };
  }

  // A confirmed job is a real customer relationship, regardless of who
  // booked it (staff or the AI) — find or create their Customer Base
  // record first so the appointment can be linked to it directly (used by
  // job-reminder/post-service automations rather than re-matching by phone
  // every time). Best-effort: a failure here shouldn't block an appointment
  // that's about to exist on the business's real calendar.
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

  const { data, error } = await supabase
    .from("appointments")
    .insert({
      business_id: input.businessId,
      calendar_connection_id: connection.id,
      apiroc_event_id: event.id,
      apiroc_calendar_id: apirocCalendarId,
      customer_id: "customerId" in customerResult ? customerResult.customerId : null,
      customer_name: input.customerName,
      customer_phone: input.customerPhone ?? null,
      customer_email: input.customerEmail ?? null,
      service: input.service ?? null,
      location: input.location ?? null,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      booked_by: input.bookedBy,
      notes: input.notes ?? null,
      retell_call_id: input.retellCallId ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[confirmBooking] appointments insert failed:", error);
    // 23P01 = exclusion_violation — appointments_no_overlapping_confirmed
    // (migration 0018) caught a real double-booking that isSlotFree's
    // check-then-act race let through. Unlike every other insert failure
    // here, the calendar event we just created is actually wrong, not just
    // unsynced — best-effort delete it rather than leave a duplicate on the
    // business's real calendar for a slot that was never actually free.
    if (error?.code === "23P01") {
      try {
        await deleteEvent(connection.apiroc_end_user_account_id, apirocCalendarId, event.id);
      } catch (deleteErr) {
        console.error("[confirmBooking] cleanup deleteEvent after overlap conflict failed:", deleteErr);
      }
      return { error: "That slot was just booked by someone else. Pick another time." };
    }
    // The calendar event was already created — leave it rather than risk a
    // partial-rollback bug; surface the mismatch instead of hiding it.
    return {
      error:
        "Appointment was created on the calendar, but saving it here failed. Check your calendar directly.",
    };
  }

  if (input.bookedBy === "ringly") {
    const whenLocal = new Date(input.startsAt).toLocaleString("en-AU", {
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

  return {
    appointmentId: data.id,
    customerId: "customerId" in customerResult ? customerResult.customerId : null,
  };
}

export type AppointmentMutationResult = { ok: true } | { error: string };

// The core of "cancel this appointment" — deletes the calendar event, then
// marks the row cancelled. Shared by the authenticated dashboard action
// (lib/actions/calendar.ts's cancelAppointment, session-scoped client) and
// the inbound-SMS reply handler (admin client, no session to scope to) so
// neither path can drift from the other, same reasoning as confirmBooking.
export async function cancelAppointmentCore(
  supabase: SupabaseClient,
  appointmentId: string,
  excludeRunId?: string,
): Promise<AppointmentMutationResult> {
  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, business_id, apiroc_event_id, apiroc_calendar_id, calendar_connections(id, apiroc_end_user_account_id)")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment) return { error: "Appointment not found." };

  const connection = Array.isArray(appointment.calendar_connections)
    ? appointment.calendar_connections[0]
    : appointment.calendar_connections;

  if (appointment.apiroc_event_id && appointment.apiroc_calendar_id && connection) {
    try {
      await deleteEvent(
        connection.apiroc_end_user_account_id,
        appointment.apiroc_calendar_id,
        appointment.apiroc_event_id,
      );
    } catch (err) {
      console.error("[cancelAppointmentCore] Apiroc deleteEvent failed:", err);
      await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
      return { error: "Couldn't cancel the appointment on the calendar. Try again." };
    }
  }

  const { error } = await supabase.from("appointments").update({ status: "cancelled" }).eq("id", appointmentId);
  if (error) {
    console.error("[cancelAppointmentCore] appointments update failed:", error);
    return { error: "Cancelled on the calendar, but updating it here failed." };
  }
  // A cancelled appointment should never still get a reminder that was
  // mid-flight, and a cancel is the one case where it must not come back at
  // all (unlike reschedule, nothing will re-trigger this trigger_ref again).
  await clearPendingRunsForTrigger(supabase, appointment.business_id, "job_reminders", appointmentId, excludeRunId);
  return { ok: true };
}

// The core of "move this appointment" — same share-with-the-SMS-webhook
// reasoning as cancelAppointmentCore above.
export async function rescheduleAppointmentCore(
  supabase: SupabaseClient,
  appointmentId: string,
  input: { startsAt: string; endsAt: string; timeZone: string },
): Promise<AppointmentMutationResult> {
  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, business_id, apiroc_event_id, apiroc_calendar_id, calendar_connections(id, apiroc_end_user_account_id)")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment || !appointment.apiroc_event_id || !appointment.apiroc_calendar_id) {
    return { error: "Appointment not found." };
  }

  const connection = Array.isArray(appointment.calendar_connections)
    ? appointment.calendar_connections[0]
    : appointment.calendar_connections;
  if (!connection) return { error: "Calendar connection not found." };

  try {
    await updateEvent(connection.apiroc_end_user_account_id, appointment.apiroc_calendar_id, appointment.apiroc_event_id, {
      start: { dateTime: input.startsAt, timeZone: input.timeZone },
      end: { dateTime: input.endsAt, timeZone: input.timeZone },
    });
  } catch (err) {
    console.error("[rescheduleAppointmentCore] Apiroc updateEvent failed:", err);
    await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
    return { error: "Couldn't move the appointment on the calendar. Try again." };
  }

  const { error } = await supabase
    .from("appointments")
    .update({ starts_at: input.startsAt, ends_at: input.endsAt, rescheduled_at: new Date().toISOString() })
    .eq("id", appointmentId);
  if (error) {
    console.error("[rescheduleAppointmentCore] appointments update failed:", error);
    return { error: "Moved on the calendar, but updating it here failed." };
  }
  // The new time needs its own reminders — a reminder interval already sent
  // or awaiting a reply for the old time must not permanently block that
  // same interval from firing again for the new time.
  await clearPendingRunsForTrigger(supabase, appointment.business_id, "job_reminders", appointmentId);
  return { ok: true };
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
