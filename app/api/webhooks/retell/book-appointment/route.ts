import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRetellSignature } from "@/lib/retell";
import { resolveBusinessFromRetellCall } from "@/lib/retell-call";
import { listCalendars } from "@/lib/apiroc";
import { confirmBooking, isSlotFree } from "@/lib/booking";
import { zonedTimeToUtc } from "@/lib/timezone";

// The live endpoint behind the book_appointment custom function
// (lib/retell.ts, bookAppointmentTool) — Retell calls this mid-call, while
// the caller is still on the line, and speaks whatever this returns back
// into the conversation. See docs.retellai.com/build/single-multi-prompt/
// custom-function for the request/response contract this implements.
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
    location?: string;
    date?: string;
    time?: string;
    duration_minutes?: number;
  };
};

// Always 200 — a non-2xx here is "my server is broken" to Retell, not "the
// booking failed." A failed/declined booking is still a successful tool
// call that tells the agent what to say or do next (ask for another time,
// take a message instead), which only a 2xx response conveys.
function toolResult(body: Record<string, unknown>) {
  return NextResponse.json(body);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-retell-signature");

  if (!isValidRetellSignature(signature, rawBody)) {
    console.error("[webhooks/retell/book-appointment] invalid signature");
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
    console.error(
      "[webhooks/retell/book-appointment] couldn't resolve a business for call",
      call.call_id,
      call.agent_id,
    );
    return toolResult({ booked: false, reason: "Couldn't identify this business. Take a message instead." });
  }
  const { businessId, callerPhoneFallback, isDemo } = resolved;

  const customerName = args.customer_name?.trim();
  const service = args.service?.trim();
  const location = args.location?.trim();
  const date = args.date?.trim();
  const time = args.time?.trim();
  // The real Twilio caller ID is ground truth for a live inbound call —
  // prefer it over the AI's speech-to-text transcription of a spoken
  // phone number, which is unreliable and previously caused duplicate
  // customer records when it didn't match the number already on file.
  const customerPhone = callerPhoneFallback || args.customer_phone?.trim() || undefined;
  const customerEmail = args.customer_email?.trim() || undefined;

  if (!customerName || !service || !location || !date || !time) {
    return toolResult({
      booked: false,
      reason:
        "Missing required details. Ask the caller for whatever's missing — name, job, address, or a day and time — then try again.",
    });
  }
  if (!DATE_RE.test(date) || !TIME_RE.test(time)) {
    return toolResult({
      booked: false,
      reason: "date must be YYYY-MM-DD and time must be 24-hour HH:MM. Re-confirm the day and time, then try again.",
    });
  }

  const { data: business } = await supabase
    .from("businesses")
    .select("timezone")
    .eq("id", businessId)
    .maybeSingle();
  const timeZone = business?.timezone || "UTC";

  const startsAtDate = zonedTimeToUtc(date, time, timeZone);
  if (Number.isNaN(startsAtDate.getTime())) {
    return toolResult({ booked: false, reason: "That date or time couldn't be understood. Try again." });
  }
  // Five-minute grace for clock skew between the agent's sense of "now" and
  // the server's.
  if (startsAtDate.getTime() < Date.now() - 5 * 60 * 1000) {
    return toolResult({ booked: false, reason: "That time is in the past. Ask the caller for a future day and time." });
  }

  const durationMinutes =
    typeof args.duration_minutes === "number" && args.duration_minutes > 0 ? args.duration_minutes : 60;
  const endsAtDate = new Date(startsAtDate.getTime() + durationMinutes * 60000);

  // Demo/test call ("Test your receptionist") — every real-booking input
  // above (missing fields, bad date, past time) still gets validated
  // normally so the demo behaves like the real thing, but nothing past this
  // point (calendar lookup, Apiroc event, Supabase appointment/customer
  // rows) is allowed to actually happen for it.
  if (isDemo) {
    const confirmation = startsAtDate.toLocaleString("en-AU", {
      timeZone,
      dateStyle: "full",
      timeStyle: "short",
    });
    return toolResult({
      booked: true,
      demo: true,
      confirmation: `Booked for ${confirmation}. (This is a test call — no real appointment was created.)`,
    });
  }

  const { data: connection } = await supabase
    .from("calendar_connections")
    .select("id, apiroc_end_user_account_id, status")
    .eq("business_id", businessId)
    .eq("status", "connected")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!connection) {
    return toolResult({
      booked: false,
      reason:
        "This business has no calendar connected yet. Take a message with the caller's name, number and what they need instead.",
    });
  }

  let apirocCalendarId: string;
  try {
    const calendars = await listCalendars(connection.apiroc_end_user_account_id);
    const primary = calendars.find((c) => c.isPrimary) ?? calendars[0];
    if (!primary) return toolResult({ booked: false, reason: "No calendar found. Take a message instead." });
    apirocCalendarId = primary.id;
  } catch (err) {
    console.error("[webhooks/retell/book-appointment] listCalendars failed:", err);
    return toolResult({ booked: false, reason: "Couldn't reach the calendar right now. Take a message instead." });
  }

  try {
    const free = await isSlotFree(
      connection.apiroc_end_user_account_id,
      apirocCalendarId,
      startsAtDate.toISOString(),
      endsAtDate.toISOString(),
      timeZone,
    );
    if (!free) {
      return toolResult({ booked: false, reason: "That time is already booked. Ask the caller for a different day or time." });
    }
  } catch (err) {
    console.error("[webhooks/retell/book-appointment] isSlotFree failed:", err);
    return toolResult({ booked: false, reason: "Couldn't check the calendar right now. Take a message instead." });
  }

  const result = await confirmBooking(supabase, {
    businessId,
    customerName,
    customerPhone,
    customerEmail,
    service,
    location,
    startsAt: startsAtDate.toISOString(),
    endsAt: endsAtDate.toISOString(),
    timeZone,
    bookedBy: "ringly",
    retellCallId: call.call_id ?? null,
  });

  if ("error" in result) {
    console.error("[webhooks/retell/book-appointment] confirmBooking failed:", result.error);
    return toolResult({ booked: false, reason: "Something went wrong saving the booking. Take a message instead." });
  }

  const confirmation = startsAtDate.toLocaleString("en-AU", {
    timeZone,
    dateStyle: "full",
    timeStyle: "short",
  });
  return toolResult({
    booked: true,
    appointment_id: result.appointmentId,
    confirmation: `Booked for ${confirmation}.`,
  });
}
