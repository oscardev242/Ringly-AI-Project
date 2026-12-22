"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";

export type AnalyticsRangeDays = 7 | 30 | 90;

export type AnalyticsBar = { label: string; count: number };
export type AnalyticsOutcomeRow = { label: string; count: number; pct: number };

export type AnalyticsData = {
  rangeDays: AnalyticsRangeDays;
  hasAnyCalls: boolean;
  hasAnyAppointments: boolean;
  conversations: {
    total: number;
    changePct: number | null;
    bars: AnalyticsBar[];
  };
  // Labelled from the real `call_outcome` enum, not the original mockup's
  // wording — those categories (e.g. "Answered a question") don't
  // correspond to anything Retell actually reports today. Outcome
  // classification itself isn't configured on the agent yet either (see
  // the Stage-2 webhook's deriveOutcome()), so in practice almost every
  // row here will be "No action" or "Unknown" until that's set up — these
  // are real counts of real (if still uninformative) values, not invented
  // categories.
  outcomes: AnalyticsOutcomeRow[];
  avgCallDurationSeconds: number | null;
  avgCallDurationChangeSeconds: number | null;
  repeatCallerPct: number | null;
  repeatCallerChangePct: number | null;
  missedCalls: number;
  bookedByRingly: number;
  cancelled: number;
  // null until at least one call has booking_intent === true in the
  // period — "0 of 0" would be a meaningless rate, not a real zero.
  bookingRate: { bookedCount: number; intentCount: number; pct: number } | null;
};

const OUTCOME_LABELS: Record<string, string> = {
  booked: "Booked",
  message_taken: "Message taken",
  transferred: "Transferred",
  emergency: "Emergency",
  spam: "Spam",
  no_action: "No action",
  unknown: "Unknown",
};

const MISSED_STATUSES = new Set(["no_answer", "busy", "canceled", "failed"]);

function dayLabel(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "short" });
}

function rangeLabel(from: Date, to: Date): string {
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(from)}–${fmt(to)}`;
}

// Splits [from, to) into exactly 7 roughly-equal buckets so the chart always
// draws 7 bars regardless of the selected range, matching the approved
// design. A 7-day range gets one bar per calendar day (weekday-labelled,
// matching the mockup exactly); 30/90-day ranges get 7 multi-day buckets
// labelled by date range instead.
function buildBuckets(rangeDays: AnalyticsRangeDays, now: Date) {
  const bucketCount = 7;
  const bucketDays = rangeDays / bucketCount;
  const buckets: { start: Date; end: Date; label: string }[] = [];
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const rangeStart = new Date(todayStart);
  rangeStart.setDate(rangeStart.getDate() - (rangeDays - 1));

  for (let i = 0; i < bucketCount; i++) {
    const start = new Date(rangeStart);
    start.setDate(start.getDate() + Math.round(i * bucketDays));
    const end = new Date(rangeStart);
    end.setDate(end.getDate() + Math.round((i + 1) * bucketDays));
    const label =
      rangeDays === 7
        ? dayLabel(start)
        : rangeLabel(start, new Date(end.getTime() - 86400000));
    buckets.push({ start, end, label });
  }
  return { buckets, rangeStart, rangeEnd: new Date(todayStart.getTime() + 86400000) };
}

export async function getAnalytics(
  rangeDays: AnalyticsRangeDays = 7,
): Promise<AnalyticsData | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const now = new Date();
  const { buckets, rangeStart, rangeEnd } = buildBuckets(rangeDays, now);
  const prevRangeStart = new Date(rangeStart.getTime() - rangeDays * 86400000);

  const [callsRes, prevCallsRes, appointmentsRes, lifetimeFromNumbersRes, anyCallRes, anyApptRes] =
    await Promise.all([
      supabase
        .from("calls")
        .select("id, status, outcome, duration_seconds, from_number, started_at, created_at, call_analysis")
        .eq("business_id", membership.businessId)
        .eq("is_demo", false)
        .gte("created_at", rangeStart.toISOString())
        .lt("created_at", rangeEnd.toISOString()),
      supabase
        .from("calls")
        .select("id, duration_seconds, from_number, created_at")
        .eq("business_id", membership.businessId)
        .eq("is_demo", false)
        .gte("created_at", prevRangeStart.toISOString())
        .lt("created_at", rangeStart.toISOString()),
      supabase
        .from("appointments")
        .select("id, status, booked_by, created_at")
        .eq("business_id", membership.businessId)
        .gte("created_at", rangeStart.toISOString())
        .lt("created_at", rangeEnd.toISOString()),
      // Lifetime from_numbers up to (not including) the current range, used
      // to decide whether a caller in-range has called before. Bounded to
      // phone numbers only — texts/email aren't tracked yet, so this will
      // under-count repeat contact once those channels exist.
      supabase
        .from("calls")
        .select("from_number, created_at")
        .eq("business_id", membership.businessId)
        .eq("is_demo", false)
        .lt("created_at", rangeEnd.toISOString()),
      supabase.from("calls").select("id").eq("business_id", membership.businessId).eq("is_demo", false).limit(1),
      supabase.from("appointments").select("id").eq("business_id", membership.businessId).limit(1),
    ]);

  if (callsRes.error || prevCallsRes.error || appointmentsRes.error || lifetimeFromNumbersRes.error) {
    console.error("[getAnalytics] query failed:", {
      calls: callsRes.error,
      prevCalls: prevCallsRes.error,
      appointments: appointmentsRes.error,
      lifetime: lifetimeFromNumbersRes.error,
    });
    return { error: "Couldn't load analytics." };
  }

  const calls = callsRes.data ?? [];
  const prevCalls = prevCallsRes.data ?? [];
  const appointments = appointmentsRes.data ?? [];
  const allKnownNumbers = lifetimeFromNumbersRes.data ?? [];

  // ---- conversation volume + trend ----
  const bars: AnalyticsBar[] = buckets.map(({ start, end, label }) => {
    const count = calls.filter((c) => {
      const t = new Date(c.created_at).getTime();
      return t >= start.getTime() && t < end.getTime();
    }).length;
    return { label, count };
  });
  const total = calls.length;
  const changePct = prevCalls.length > 0 ? Math.round(((total - prevCalls.length) / prevCalls.length) * 100) : null;

  // ---- outcomes (real enum values, see OUTCOME_LABELS note above) ----
  const outcomeCounts = new Map<string, number>();
  for (const c of calls) {
    outcomeCounts.set(c.outcome, (outcomeCounts.get(c.outcome) ?? 0) + 1);
  }
  const outcomes: AnalyticsOutcomeRow[] = Object.entries(OUTCOME_LABELS).map(([key, label]) => {
    const count = outcomeCounts.get(key) ?? 0;
    return { label, count, pct: total > 0 ? Math.round((count / total) * 100) : 0 };
  });

  // ---- average call duration ----
  const completedDurations = calls
    .map((c) => c.duration_seconds)
    .filter((d): d is number => typeof d === "number");
  const avgCallDurationSeconds =
    completedDurations.length > 0
      ? Math.round(completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length)
      : null;
  const prevDurations = prevCalls
    .map((c) => c.duration_seconds)
    .filter((d): d is number => typeof d === "number");
  const prevAvgDuration =
    prevDurations.length > 0
      ? Math.round(prevDurations.reduce((a, b) => a + b, 0) / prevDurations.length)
      : null;
  const avgCallDurationChangeSeconds =
    avgCallDurationSeconds !== null && prevAvgDuration !== null
      ? avgCallDurationSeconds - prevAvgDuration
      : null;

  // ---- repeat callers (phone-only; see query comment above) ----
  // Checked per-call against its own created_at, not the period boundary —
  // two calls from the same number within the same period are still a
  // repeat the second time, not just across periods.
  function repeatPctFor(rows: { from_number: string | null; created_at: string }[]): number | null {
    const withNumber = rows.filter((r) => r.from_number);
    if (withNumber.length === 0) return null;
    const seenBefore = withNumber.filter((r) =>
      allKnownNumbers.some(
        (k) => k.from_number === r.from_number && new Date(k.created_at).getTime() < new Date(r.created_at).getTime(),
      ),
    );
    return Math.round((seenBefore.length / withNumber.length) * 100);
  }
  const repeatCallerPct = repeatPctFor(calls);
  const prevRepeatCallerPct = repeatPctFor(prevCalls);
  const repeatCallerChangePct =
    repeatCallerPct !== null && prevRepeatCallerPct !== null ? repeatCallerPct - prevRepeatCallerPct : null;

  // ---- missed calls / booking changes ----
  const missedCalls = calls.filter((c) => MISSED_STATUSES.has(c.status)).length;
  const bookedByRingly = appointments.filter((a) => a.booked_by === "ringly").length;
  const cancelled = appointments.filter((a) => a.status === "cancelled").length;

  // ---- booking rate: intent vs. actually confirmed (never conflated) ----
  type CustomAnalysis = { booking_intent?: unknown; appointment_booked?: unknown };
  const customAnalysisOf = (c: { call_analysis: unknown }): CustomAnalysis | undefined => {
    const analysis = c.call_analysis as { custom_analysis_data?: CustomAnalysis } | null;
    return analysis?.custom_analysis_data;
  };
  const withBookingIntent = calls.filter((c) => customAnalysisOf(c)?.booking_intent === true);
  const bookingRate =
    withBookingIntent.length > 0
      ? {
          bookedCount: withBookingIntent.filter((c) => customAnalysisOf(c)?.appointment_booked === true)
            .length,
          intentCount: withBookingIntent.length,
          pct: Math.round(
            (withBookingIntent.filter((c) => customAnalysisOf(c)?.appointment_booked === true).length /
              withBookingIntent.length) *
              100,
          ),
        }
      : null;

  return {
    rangeDays,
    hasAnyCalls: (anyCallRes.data?.length ?? 0) > 0,
    hasAnyAppointments: (anyApptRes.data?.length ?? 0) > 0,
    conversations: { total, changePct, bars },
    outcomes,
    avgCallDurationSeconds,
    avgCallDurationChangeSeconds,
    repeatCallerPct,
    repeatCallerChangePct,
    missedCalls,
    bookedByRingly,
    cancelled,
    bookingRate,
  };
}
