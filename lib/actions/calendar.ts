"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import {
  connectBasicAuth,
  deleteEndUserAccount,
  createEvent,
  updateEvent,
  deleteEvent,
  listCalendars,
  listEvents,
  type CreateEventInput,
} from "@/lib/apiroc";

export type ActionState = { error: string } | undefined;

export type WeekEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  bookedByRingly: boolean;
};

// Reads straight from the connected Google/Microsoft/Apple calendar, not just
// our own `appointments` table — an appointment booked through Ringly is
// also a real event on that same calendar (bookAppointment creates it via
// Apiroc), so this single list already covers both: events Ringly booked
// and anything a business or customer put on the calendar directly.
export async function getWeekEvents(
  startDateTime: string,
  endDateTime: string,
  timeZone: string,
): Promise<WeekEvent[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: connection } = await supabase
    .from("calendar_connections")
    .select("id, apiroc_end_user_account_id, status")
    .eq("business_id", membership.businessId)
    .eq("status", "connected")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!connection) return [];

  let calendarId: string;
  try {
    const calendars = await listCalendars(connection.apiroc_end_user_account_id);
    const primary = calendars.find((c) => c.isPrimary) ?? calendars[0];
    if (!primary) return [];
    calendarId = primary.id;
  } catch (err) {
    console.error("[getWeekEvents] listCalendars failed:", err);
    return { error: "Couldn't reach the calendar provider." };
  }

  let events;
  try {
    events = await listEvents(connection.apiroc_end_user_account_id, calendarId, {
      startDateTime,
      endDateTime,
      timeZone,
    });
  } catch (err) {
    console.error("[getWeekEvents] listEvents failed:", err);
    return { error: "Couldn't load events from the calendar." };
  }

  const { data: ringlyBooked } = await supabase
    .from("appointments")
    .select("apiroc_event_id")
    .eq("business_id", membership.businessId)
    .eq("booked_by", "ringly")
    .eq("status", "confirmed");
  const ringlyEventIds = new Set((ringlyBooked ?? []).map((a) => a.apiroc_event_id));

  return events
    .filter((e) => !e.isCancelled)
    .map((e) => ({
      id: e.id,
      title: e.title || "Busy",
      startsAt: e.start.dateTime,
      endsAt: e.end.dateTime,
      bookedByRingly: ringlyEventIds.has(e.id),
    }));
}

export async function connectAppleCalendar(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    return { error: "Enter your Apple ID email and an app-specific password." };
  }

  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can connect a calendar." };
  }

  let account;
  try {
    account = await connectBasicAuth("apple", { email, password });
  } catch (err) {
    console.error("[connectAppleCalendar] Apiroc connect failed:", err);
    return {
      error:
        "Couldn't connect to Apple with those details. Check the email and app-specific password (not your regular Apple ID password) and try again.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("calendar_connections").upsert(
    {
      business_id: membership.businessId,
      provider: "apple",
      apiroc_end_user_account_id: account.id,
      connected_email: account.email,
      status: "connected",
      last_error: null,
    },
    { onConflict: "apiroc_end_user_account_id" },
  );

  if (error) {
    console.error("[connectAppleCalendar] calendar_connections upsert failed:", error);
    return { error: "Connected to Apple, but saving the connection failed. Try again." };
  }

  revalidatePath("/calendar");
  revalidatePath("/integrations");
  return undefined;
}

export async function disconnectCalendar(connectionId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership || membership.role !== "owner") {
    return { error: "Only the business owner can disconnect a calendar." };
  }

  const supabase = await createClient();
  // RLS scopes this to the caller's own business, so a connection id from
  // another business simply won't be found here.
  const { data: connection } = await supabase
    .from("calendar_connections")
    .select("id, apiroc_end_user_account_id")
    .eq("id", connectionId)
    .maybeSingle();

  if (!connection) {
    return { error: "Calendar connection not found." };
  }

  try {
    await deleteEndUserAccount(connection.apiroc_end_user_account_id);
  } catch (err) {
    console.error("[disconnectCalendar] Apiroc delete failed:", err);
    // Still remove our own row even if Apiroc's side errors (e.g. already
    // revoked) — an unreachable remote account shouldn't trap the user with
    // a connection they can't remove.
  }

  const { error } = await supabase
    .from("calendar_connections")
    .delete()
    .eq("id", connectionId);

  if (error) {
    console.error("[disconnectCalendar] delete failed:", error);
    return { error: "Couldn't remove the connection. Try again." };
  }

  revalidatePath("/calendar");
  revalidatePath("/integrations");
  return undefined;
}

export type BookAppointmentInput = {
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  notes?: string;
};

export async function bookAppointment(
  input: BookAppointmentInput,
): Promise<{ error: string } | { appointmentId: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: connection } = await supabase
    .from("calendar_connections")
    .select("id, apiroc_end_user_account_id, status")
    .eq("business_id", membership.businessId)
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
    console.error("[bookAppointment] listCalendars failed:", err);
    return { error: "Couldn't reach the calendar provider. Try again." };
  }

  const eventInput: CreateEventInput = {
    title: input.customerName,
    description: input.notes,
    start: { dateTime: input.startsAt, timeZone: input.timeZone },
    end: { dateTime: input.endsAt, timeZone: input.timeZone },
  };

  let event;
  try {
    event = await createEvent(
      connection.apiroc_end_user_account_id,
      apirocCalendarId,
      eventInput,
    );
  } catch (err) {
    console.error("[bookAppointment] Apiroc createEvent failed:", err);
    return { error: "Couldn't create the appointment on the calendar. Try again." };
  }

  const { data, error } = await supabase
    .from("appointments")
    .insert({
      business_id: membership.businessId,
      calendar_connection_id: connection.id,
      apiroc_event_id: event.id,
      apiroc_calendar_id: apirocCalendarId,
      customer_name: input.customerName,
      customer_phone: input.customerPhone ?? null,
      customer_email: input.customerEmail ?? null,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      booked_by: "staff",
      notes: input.notes ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[bookAppointment] appointments insert failed:", error);
    // The calendar event was already created — leave it rather than risk a
    // partial-rollback bug; surface the mismatch instead of hiding it.
    return {
      error:
        "Appointment was created on the calendar, but saving it here failed. Check your calendar directly.",
    };
  }

  revalidatePath("/calendar");
  return { appointmentId: data.id };
}

export async function cancelAppointment(appointmentId: string): Promise<ActionState> {
  const supabase = await createClient();
  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, apiroc_event_id, apiroc_calendar_id, calendar_connections(apiroc_end_user_account_id)")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment) {
    return { error: "Appointment not found." };
  }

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
      console.error("[cancelAppointment] Apiroc deleteEvent failed:", err);
      return { error: "Couldn't cancel the appointment on the calendar. Try again." };
    }
  }

  const { error } = await supabase
    .from("appointments")
    .update({ status: "cancelled" })
    .eq("id", appointmentId);

  if (error) {
    console.error("[cancelAppointment] appointments update failed:", error);
    return { error: "Cancelled on the calendar, but updating it here failed." };
  }

  revalidatePath("/calendar");
  return undefined;
}

export async function rescheduleAppointment(
  appointmentId: string,
  input: { startsAt: string; endsAt: string; timeZone: string },
): Promise<ActionState> {
  const supabase = await createClient();
  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, apiroc_event_id, apiroc_calendar_id, calendar_connections(apiroc_end_user_account_id)")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment || !appointment.apiroc_event_id || !appointment.apiroc_calendar_id) {
    return { error: "Appointment not found." };
  }

  const connection = Array.isArray(appointment.calendar_connections)
    ? appointment.calendar_connections[0]
    : appointment.calendar_connections;
  if (!connection) {
    return { error: "Calendar connection not found." };
  }

  try {
    await updateEvent(
      connection.apiroc_end_user_account_id,
      appointment.apiroc_calendar_id,
      appointment.apiroc_event_id,
      {
        start: { dateTime: input.startsAt, timeZone: input.timeZone },
        end: { dateTime: input.endsAt, timeZone: input.timeZone },
      },
    );
  } catch (err) {
    console.error("[rescheduleAppointment] Apiroc updateEvent failed:", err);
    return { error: "Couldn't move the appointment on the calendar. Try again." };
  }

  const { error } = await supabase
    .from("appointments")
    .update({ starts_at: input.startsAt, ends_at: input.endsAt })
    .eq("id", appointmentId);

  if (error) {
    console.error("[rescheduleAppointment] appointments update failed:", error);
    return { error: "Moved on the calendar, but updating it here failed." };
  }

  revalidatePath("/calendar");
  return undefined;
}
