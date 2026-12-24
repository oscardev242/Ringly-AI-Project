"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { confirmBooking, cancelAppointmentCore, rescheduleAppointmentCore } from "@/lib/booking";
import {
  connectBasicAuth,
  deleteEndUserAccount,
  getPrimaryCalendarName,
  listCalendars,
  listEvents,
} from "@/lib/apiroc";
import { hasReachedCalendarLimit, getBusinessPlanId } from "@/lib/plan-limits";
import { getPlan } from "@/lib/plans";
import { isAutomationAllowedForPlan, getAutomation } from "@/lib/automations";
import { recomputeCustomerValueTier } from "@/lib/customer-value";
import { recordSmsConsent, buildConsentText } from "@/lib/sms-consent";
import { markConnectionErrorIfExpired } from "@/lib/calendar-connection-health";

export type ActionState = { error: string } | undefined;

export type WeekEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  bookedByRingly: boolean;
  // Set for any event with a matching row in our own `appointments` table
  // (booked by the AI or added by staff) — those can be marked complete or
  // removed. An event added directly on the connected calendar has no such
  // row, so this stays null and the event isn't clickable.
  appointmentId: string | null;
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
    await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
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
    await markConnectionErrorIfExpired(supabase, connection.id, connection.apiroc_end_user_account_id);
    return { error: "Couldn't load events from the calendar." };
  }

  // Every appointment Ringly knows about for this calendar connection, not
  // just ones the AI itself booked — a staff-added booking still needs its
  // appointmentId attached so it's clickable (mark complete / remove).
  const { data: knownAppointments } = await supabase
    .from("appointments")
    .select("id, apiroc_event_id, booked_by")
    .eq("business_id", membership.businessId)
    .eq("status", "confirmed");
  const appointmentsByEventId = new Map(
    (knownAppointments ?? []).map((a) => [a.apiroc_event_id, a]),
  );

  return events
    .filter((e) => !e.isCancelled)
    .map((e) => {
      const appointment = appointmentsByEventId.get(e.id);
      return {
        id: e.id,
        title: e.title || "Busy",
        startsAt: e.start.dateTime,
        endsAt: e.end.dateTime,
        bookedByRingly: appointment?.booked_by === "ringly",
        appointmentId: appointment?.id ?? null,
      };
    });
}

export type CalendarConnectionRow = {
  id: string;
  provider: "google" | "microsoft" | "apple" | "caldav";
  connectedEmail: string | null;
  calendarName: string | null;
  status: "connecting" | "connected" | "error" | "disconnected";
  lastError: string | null;
  createdAt: string;
};

export type CalendarConnectionsOverview = {
  connections: CalendarConnectionRow[];
  limit: number | null;
  limitReached: boolean;
};

export async function listCalendarConnections(): Promise<CalendarConnectionsOverview | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data, error }, planId] = await Promise.all([
    supabase
      .from("calendar_connections")
      .select("id, provider, connected_email, calendar_name, apiroc_end_user_account_id, status, last_error, created_at")
      .eq("business_id", membership.businessId)
      .neq("status", "disconnected")
      .order("created_at", { ascending: false }),
    getBusinessPlanId(supabase, membership.businessId),
  ]);

  if (error) {
    console.error("[listCalendarConnections] query failed:", error);
    return { error: "Couldn't load calendar connections." };
  }

  // Connections created before calendar_name existed (or whose fetch failed
  // at connect time) have it null — backfill opportunistically so existing
  // calendars pick up their real name without a one-off data migration.
  const rows = data ?? [];
  await Promise.all(
    rows
      .filter((row) => row.status === "connected" && !row.calendar_name)
      .map(async (row) => {
        const name = await getPrimaryCalendarName(row.apiroc_end_user_account_id);
        if (name) {
          row.calendar_name = name;
          await supabase.from("calendar_connections").update({ calendar_name: name }).eq("id", row.id);
        }
      }),
  );

  const connections: CalendarConnectionRow[] = rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    connectedEmail: row.connected_email,
    calendarName: row.calendar_name,
    status: row.status,
    lastError: row.last_error,
    createdAt: row.created_at,
  }));

  const limit = getPlan(planId).calendarLimit;
  return {
    connections,
    limit,
    limitReached: limit !== null && connections.length >= limit,
  };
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

  const supabase = await createClient();
  const calendarLimit = await hasReachedCalendarLimit(supabase, membership.businessId);
  if (calendarLimit.limited) {
    return { error: "Your plan's calendar connection limit has been reached. Upgrade your plan to connect another." };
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

  const calendarName = await getPrimaryCalendarName(account.id);

  const { error } = await supabase.from("calendar_connections").upsert(
    {
      business_id: membership.businessId,
      provider: "apple",
      apiroc_end_user_account_id: account.id,
      connected_email: account.email,
      calendar_name: calendarName,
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
  service?: string;
  location?: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  notes?: string;
  // Who actually confirmed this booking. Defaults to "staff" — today every
  // caller is the dashboard's "Add appointment" dialog. Once the AI
  // receptionist can confirm a booking live on a call, that path passes
  // "ringly" here and gets a booking summary + notification for free (see
  // below) with no further changes needed on this end.
  bookedBy?: "ringly" | "staff";
  // Both default to (and must start as) unchecked in the dialog — never
  // inferred from the customer having supplied a phone number here. See
  // lib/sms-consent.ts.
  smsConsentTransactional?: boolean;
  smsConsentMarketing?: boolean;
};

export async function bookAppointment(
  input: BookAppointmentInput,
): Promise<{ error: string } | { appointmentId: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const result = await confirmBooking(supabase, {
    businessId: membership.businessId,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerEmail: input.customerEmail,
    service: input.service,
    location: input.location,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timeZone: input.timeZone,
    notes: input.notes,
    bookedBy: input.bookedBy ?? "staff",
  });

  if ("error" in result) return result;

  const phone = input.customerPhone?.trim();
  if (phone && result.customerId) {
    if (input.smsConsentTransactional) {
      const r = await recordSmsConsent(supabase, {
        businessId: membership.businessId,
        customerId: result.customerId,
        phone,
        consentType: "transactional",
        consentText: buildConsentText(membership.businessName, "transactional"),
        source: "staff_booking_form",
      });
      if ("error" in r) console.error("[bookAppointment] transactional consent failed:", r.error);
    }
    if (input.smsConsentMarketing) {
      const r = await recordSmsConsent(supabase, {
        businessId: membership.businessId,
        customerId: result.customerId,
        phone,
        consentType: "marketing",
        consentText: buildConsentText(membership.businessName, "marketing"),
        source: "staff_booking_form",
      });
      if ("error" in r) console.error("[bookAppointment] marketing consent failed:", r.error);
    }
  }

  revalidatePath("/calendar");
  revalidatePath("/notifications");
  return { appointmentId: result.appointmentId };
}

export async function cancelAppointment(appointmentId: string): Promise<ActionState> {
  const supabase = await createClient();
  const result = await cancelAppointmentCore(supabase, appointmentId);
  if ("error" in result) return result;
  revalidatePath("/calendar");
  return undefined;
}

export async function rescheduleAppointment(
  appointmentId: string,
  input: { startsAt: string; endsAt: string; timeZone: string },
): Promise<ActionState> {
  const supabase = await createClient();
  const result = await rescheduleAppointmentCore(supabase, appointmentId, input);
  if ("error" in result) return result;
  revalidatePath("/calendar");
  return undefined;
}

// Marks a job genuinely done — the one real signal the post-service
// follow-up automation is allowed to act on (never inferred from the
// appointment time simply passing). Staff-or-owner, same sensitivity as
// updating an appointment.
export async function markAppointmentCompleted(appointmentId: string): Promise<ActionState> {
  const supabase = await createClient();
  const { data: appointment, error } = await supabase
    .from("appointments")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", appointmentId)
    .select("business_id, customer_id")
    .single();
  if (error) {
    console.error("[markAppointmentCompleted] update failed:", error);
    return { error: "Couldn't mark this job complete." };
  }

  // A completed job is new information about this customer's value to the
  // business — recompute now rather than waiting for their next call.
  if (appointment.customer_id) {
    const planId = await getBusinessPlanId(supabase, appointment.business_id);
    if (isAutomationAllowedForPlan(planId, "customer_value")) {
      const valueAutomation = await getAutomation(supabase, appointment.business_id, "customer_value");
      if (valueAutomation.enabled) {
        await recomputeCustomerValueTier(supabase, appointment.business_id, appointment.customer_id, valueAutomation.config);
      }
    }
  }

  revalidatePath("/calendar");
  return undefined;
}

export type BusyPeriod = {
  id: string;
  startsAt: string;
  endsAt: string;
  label: string | null;
};

// Reads busy periods the same way getWeekEvents reads calendar events — by
// time range, for the signed-in business only (RLS narrows this further to
// an active member regardless).
export async function listBusyPeriods(
  startDateTime: string,
  endDateTime: string,
): Promise<BusyPeriod[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("busy_periods")
    .select("id, starts_at, ends_at, label")
    .eq("business_id", membership.businessId)
    .lt("starts_at", endDateTime)
    .gt("ends_at", startDateTime)
    .order("starts_at", { ascending: true });

  if (error) {
    console.error("[listBusyPeriods] query failed:", error);
    return { error: "Couldn't load blocked time." };
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    label: row.label,
  }));
}

export type CreateBusyPeriodInput = {
  startsAt: string;
  endsAt: string;
  label?: string;
};

// Staff-or-owner only, same sensitivity as booking/cancelling an
// appointment — enforced both here and by RLS (the insert policy on
// busy_periods), so a direct API call can't bypass the role check either.
export async function createBusyPeriod(
  input: CreateBusyPeriodInput,
): Promise<{ error: string } | { id: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner" && membership.role !== "staff") {
    return { error: "Only staff and owners can block off time." };
  }
  if (new Date(input.endsAt) <= new Date(input.startsAt)) {
    return { error: "End time must be after the start time." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("busy_periods")
    .insert({
      business_id: membership.businessId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      label: input.label?.trim() || null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[createBusyPeriod] insert failed:", error);
    // 23P01 = exclusion_violation — busy_periods_no_overlap (migration 0020)
    // caught two blocks for the same business overlapping.
    if (error?.code === "23P01") {
      return { error: "That overlaps a block you've already added." };
    }
    return { error: "Couldn't block off that time. Try again." };
  }

  revalidatePath("/calendar");
  return { id: data.id };
}

export async function deleteBusyPeriod(id: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("busy_periods")
    .delete()
    .eq("id", id)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[deleteBusyPeriod] delete failed:", error);
    return { error: "Couldn't remove that block. Try again." };
  }
  revalidatePath("/calendar");
  return undefined;
}
