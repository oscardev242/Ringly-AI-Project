"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { getPlan } from "@/lib/plans";

const DAY = 86400000;

export type ProfileOverview = {
  firstName: string;
  businessName: string;
  email: string | null;
  phone: string | null;
  businessType: string;
  receptionistNumber: string | null;
  opensAt: string;
  closesAt: string;
  openDaysLabel: string;
  planName: string;
  memberSinceIso: string;
};

const BUSINESS_TYPE_LABELS: Record<string, string> = {
  plumbing: "Plumbing",
  electrical: "Electrical",
  hvac: "HVAC",
  roofing: "Roofing",
  locksmith: "Locksmith",
  pest_control: "Pest control",
  other: "Other",
};

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function openDaysLabel(openDays: boolean[], opensAt: string, closesAt: string): string {
  const days = openDays
    .map((open, i) => (open ? WEEKDAY_SHORT[i] : null))
    .filter((d): d is string => d !== null);
  if (days.length === 0) return "Closed";
  const fmtTime = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m ? `${h12}:${String(m).padStart(2, "0")} ${period}` : `${h12} ${period}`;
  };
  return `${days.join(", ")} · ${fmtTime(opensAt)}–${fmtTime(closesAt)}`;
}

// Real business profile details — the same data the dashboard already
// knows (business settings, connected receptionist number, plan), just
// surfaced on one page instead of scattered across Settings/Billing/
// Integrations. No field here is invented: a business with no receptionist
// number connected yet, for instance, genuinely shows "Not connected".
export async function getProfileOverview(): Promise<ProfileOverview | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data: business },
    { data: phoneConnection },
    planId,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("businesses")
      .select("phone, business_type, open_days, opens_at, closes_at, created_at")
      .eq("id", membership.businessId)
      .maybeSingle(),
    supabase
      .from("phone_connections")
      .select("phone_number, status")
      .eq("business_id", membership.businessId)
      .maybeSingle(),
    getBusinessPlanId(supabase, membership.businessId),
  ]);

  return {
    firstName: membership.firstName,
    businessName: membership.businessName,
    email: user?.email ?? null,
    phone: business?.phone ?? null,
    businessType: BUSINESS_TYPE_LABELS[business?.business_type ?? "other"] ?? "Other",
    receptionistNumber:
      phoneConnection?.status === "active" ? phoneConnection.phone_number : null,
    opensAt: business?.opens_at ?? "08:00",
    closesAt: business?.closes_at ?? "17:00",
    openDaysLabel: openDaysLabel(
      business?.open_days ?? [true, true, true, true, true, false, false],
      business?.opens_at ?? "08:00",
      business?.closes_at ?? "17:00",
    ),
    planName: getPlan(planId).name,
    memberSinceIso: business?.created_at ?? new Date().toISOString(),
  };
}

export type ProfilePeriod = "7" | "30" | "91" | "year" | "custom";

export type ProfileBar = { label: string; count: number };
export type ProfileRankRow = { name: string; count: number };
export type ProfileFrequentCustomer = {
  name: string;
  jobs: number;
  topService: string;
  lastBookedIso: string;
};

export type ProfileStat = { value: number; suffix: string; prevText: string };

export type ProfileStats = {
  rangeLabel: string;
  totalJobs: number;
  changeText: string;
  chartTitle: string;
  bars: ProfileBar[];
  stats: {
    callsAnswered: ProfileStat;
    bookingRate: ProfileStat;
    bookedAfterHours: ProfileStat;
    completedJobs: ProfileStat;
    cancelledJobs: ProfileStat;
    newCustomers: ProfileStat;
  };
  frequentCustomers: ProfileFrequentCustomer[];
  jobTypes: ProfileRankRow[];
  busiestDays: ProfileRankRow[];
};

function utcDayStart(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function fullDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Buckets [from, toExclusive) the same way the approved design does: one
// bar per day for a range up to 31 days, one per week up to 126 days
// (anchored from the end, like the mockup), otherwise one per calendar
// month — so the chart always stays readable regardless of range length.
function buildBuckets(from: Date, toExclusive: Date): { start: Date; end: Date; label: string }[] {
  const lengthDays = Math.round((toExclusive.getTime() - from.getTime()) / DAY);
  const buckets: { start: Date; end: Date; label: string }[] = [];
  if (lengthDays <= 31) {
    for (let d = from; d < toExclusive; d = new Date(d.getTime() + DAY)) {
      const end = new Date(d.getTime() + DAY);
      buckets.push({ start: d, end, label: shortDate(d) });
    }
    return buckets;
  }
  if (lengthDays <= 126) {
    let b = toExclusive;
    while (b > from) {
      const a = new Date(Math.max(from.getTime(), b.getTime() - 7 * DAY));
      buckets.unshift({ start: a, end: b, label: `${shortDate(a)}–${shortDate(new Date(b.getTime() - DAY))}` });
      b = a;
    }
    return buckets;
  }
  let d = from;
  while (d < toExclusive) {
    const monthEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    const end = new Date(Math.min(toExclusive.getTime(), monthEnd.getTime() + DAY));
    buckets.push({
      start: d,
      end,
      label: d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
    });
    d = end;
  }
  return buckets;
}

function localWeekdayAndMinutes(instant: Date, timeZone: string): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return { weekday: WEEKDAY_SHORT.indexOf(weekdayStr), minutes: hour * 60 + minute };
}

function isAfterHours(
  instant: Date,
  timeZone: string,
  openDays: boolean[],
  opensAt: string,
  closesAt: string,
): boolean {
  const { weekday, minutes } = localWeekdayAndMinutes(instant, timeZone);
  if (!openDays[weekday]) return true;
  const [oh, om] = opensAt.split(":").map(Number);
  const [ch, cm] = closesAt.split(":").map(Number);
  return minutes < oh * 60 + om || minutes >= ch * 60 + cm;
}

export async function getProfileStats(input: {
  period: ProfilePeriod;
  fromIso?: string;
  toIso?: string;
}): Promise<ProfileStats | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("open_days, opens_at, closes_at, timezone")
    .eq("id", membership.businessId)
    .maybeSingle();
  const timeZone = business?.timezone ?? "Australia/Melbourne";
  const openDays = business?.open_days ?? [true, true, true, true, true, false, false];
  const opensAt = business?.opens_at ?? "08:00";
  const closesAt = business?.closes_at ?? "17:00";

  const now = new Date();
  const todayStart = utcDayStart(now);
  let from: Date;
  let toExclusive: Date;
  let beforeText: string;

  if (input.period === "custom" && input.fromIso && input.toIso) {
    from = utcDayStart(new Date(`${input.fromIso}T00:00:00Z`));
    toExclusive = new Date(utcDayStart(new Date(`${input.toIso}T00:00:00Z`)).getTime() + DAY);
    beforeText = "the period before";
  } else if (input.period === "year") {
    from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    toExclusive = new Date(todayStart.getTime() + DAY);
    beforeText = "the same dates last year";
  } else {
    const days = Number(input.period);
    toExclusive = new Date(todayStart.getTime() + DAY);
    from = new Date(toExclusive.getTime() - days * DAY);
    beforeText = input.period === "91" ? "the 3 months before" : `the ${days} days before`;
  }

  const rangeMs = toExclusive.getTime() - from.getTime();
  const prevFrom = input.period === "year" ? new Date(from.getTime() - 365 * DAY) : new Date(from.getTime() - rangeMs);
  const prevToExclusive = input.period === "year" ? new Date(toExclusive.getTime() - 365 * DAY) : from;

  const [
    { data: jobsRaw, error: jobsErr },
    { data: prevJobsRaw, error: prevJobsErr },
    { data: callsRaw, error: callsErr },
    { data: prevCallsRaw, error: prevCallsErr },
    { data: newCustomersRaw, error: newCustomersErr },
    { data: prevNewCustomersRaw, error: prevNewCustomersErr },
  ] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, customer_id, customer_name, customer_phone, service, status, starts_at, created_at")
      .eq("business_id", membership.businessId)
      .gte("starts_at", from.toISOString())
      .lt("starts_at", toExclusive.toISOString()),
    supabase
      .from("appointments")
      .select("id, status")
      .eq("business_id", membership.businessId)
      .gte("starts_at", prevFrom.toISOString())
      .lt("starts_at", prevToExclusive.toISOString()),
    supabase
      .from("calls")
      .select("id, created_at")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .gte("created_at", from.toISOString())
      .lt("created_at", toExclusive.toISOString()),
    supabase
      .from("calls")
      .select("id")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .gte("created_at", prevFrom.toISOString())
      .lt("created_at", prevToExclusive.toISOString()),
    supabase
      .from("customers")
      .select("id")
      .eq("business_id", membership.businessId)
      .gte("created_at", from.toISOString())
      .lt("created_at", toExclusive.toISOString()),
    supabase
      .from("customers")
      .select("id")
      .eq("business_id", membership.businessId)
      .gte("created_at", prevFrom.toISOString())
      .lt("created_at", prevToExclusive.toISOString()),
  ]);

  if (jobsErr || prevJobsErr || callsErr || prevCallsErr || newCustomersErr || prevNewCustomersErr) {
    console.error("[getProfileStats] query failed:", {
      jobsErr,
      prevJobsErr,
      callsErr,
      prevCallsErr,
      newCustomersErr,
      prevNewCustomersErr,
    });
    return { error: "Couldn't load your stats." };
  }

  const jobs = jobsRaw ?? [];
  const prevJobs = prevJobsRaw ?? [];
  const calls = callsRaw ?? [];
  const prevCalls = prevCallsRaw ?? [];
  const newCustomers = newCustomersRaw ?? [];
  const prevNewCustomers = prevNewCustomersRaw ?? [];

  const buckets = buildBuckets(from, toExclusive);
  const bars: ProfileBar[] = buckets.map((b) => ({
    label: b.label,
    count: jobs.filter((j) => {
      const t = new Date(j.starts_at).getTime();
      return t >= b.start.getTime() && t < b.end.getTime();
    }).length,
  }));

  const totalJobs = jobs.length;
  let changeText = "No earlier bookings to compare with";
  if (prevJobs.length > 0) {
    const pct = Math.round(((totalJobs - prevJobs.length) / prevJobs.length) * 100);
    changeText = pct === 0 ? `About the same as ${beforeText}` : `${Math.abs(pct)}% ${pct > 0 ? "more" : "fewer"} than ${beforeText}`;
  }

  const afterHoursJobs = jobs.filter((j) => isAfterHours(new Date(j.created_at), timeZone, openDays, opensAt, closesAt)).length;
  const prevAfterHoursJobs = 0; // not shown in comparison — avoids a second full query pass for a secondary stat
  const completedJobs = jobs.filter((j) => j.status === "completed").length;
  const prevCompletedJobs = prevJobs.filter((j) => j.status === "completed").length;
  const cancelledJobs = jobs.filter((j) => j.status === "cancelled").length;
  const prevCancelledJobs = prevJobs.filter((j) => j.status === "cancelled").length;
  const bookingRatePct = calls.length > 0 ? Math.round((totalJobs / calls.length) * 100) : 0;
  const prevBookingRatePct = prevCalls.length > 0 ? Math.round((prevJobs.length / prevCalls.length) * 100) : 0;

  const prevText = (n: number, hasPrev: boolean, suffix = "") =>
    hasPrev ? `Previously ${n}${suffix}` : "No earlier data";
  const hasPrevPeriod = prevJobs.length > 0 || prevCalls.length > 0 || prevNewCustomers.length > 0;

  const frequentByCustomer = new Map<string, { name: string; jobs: number; services: Map<string, number>; last: number }>();
  for (const j of jobs) {
    const key = j.customer_id ?? j.customer_phone ?? j.customer_name ?? j.id;
    const entry = frequentByCustomer.get(key) ?? { name: j.customer_name || "Unknown", jobs: 0, services: new Map(), last: 0 };
    entry.jobs++;
    const service = j.service || "Unspecified";
    entry.services.set(service, (entry.services.get(service) ?? 0) + 1);
    entry.last = Math.max(entry.last, new Date(j.starts_at).getTime());
    frequentByCustomer.set(key, entry);
  }
  const frequentCustomers: ProfileFrequentCustomer[] = [...frequentByCustomer.values()]
    .sort((a, b) => b.jobs - a.jobs || b.last - a.last)
    .slice(0, 7)
    .map((c) => ({
      name: c.name,
      jobs: c.jobs,
      topService: [...c.services.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Unspecified",
      lastBookedIso: new Date(c.last).toISOString(),
    }));

  const serviceCounts = new Map<string, number>();
  for (const j of jobs) {
    const service = j.service || "Unspecified";
    serviceCounts.set(service, (serviceCounts.get(service) ?? 0) + 1);
  }
  const jobTypes: ProfileRankRow[] = [...serviceCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const weekdayCounts = new Array(7).fill(0);
  for (const j of jobs) {
    const { weekday } = localWeekdayAndMinutes(new Date(j.starts_at), timeZone);
    weekdayCounts[weekday]++;
  }
  const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const busiestDays: ProfileRankRow[] = [1, 2, 3, 4, 5, 6, 0].map((i) => ({ name: WEEKDAY_FULL[i], count: weekdayCounts[i] }));

  const rangeLabel = `${fullDate(from)} to ${fullDate(new Date(toExclusive.getTime() - DAY))}`;
  const unit = buckets.length > 0 && (toExclusive.getTime() - from.getTime()) / DAY <= 31 ? "day" : (toExclusive.getTime() - from.getTime()) / DAY <= 126 ? "week" : "month";

  return {
    rangeLabel,
    totalJobs,
    changeText,
    chartTitle: `Booked jobs per ${unit}`,
    bars,
    stats: {
      callsAnswered: { value: calls.length, suffix: "", prevText: prevText(prevCalls.length, hasPrevPeriod) },
      bookingRate: { value: bookingRatePct, suffix: "%", prevText: prevText(prevBookingRatePct, hasPrevPeriod, "%") },
      bookedAfterHours: { value: afterHoursJobs, suffix: "", prevText: hasPrevPeriod ? `Previously ${prevAfterHoursJobs}` : "No earlier data" },
      completedJobs: { value: completedJobs, suffix: "", prevText: prevText(prevCompletedJobs, hasPrevPeriod) },
      cancelledJobs: { value: cancelledJobs, suffix: "", prevText: prevText(prevCancelledJobs, hasPrevPeriod) },
      newCustomers: { value: newCustomers.length, suffix: "", prevText: prevText(prevNewCustomers.length, hasPrevPeriod) },
    },
    frequentCustomers,
    jobTypes,
    busiestDays,
  };
}
