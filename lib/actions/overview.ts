"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getWeekEvents } from "@/lib/actions/calendar";

export type NeedsAttentionItem = {
  id: string;
  label: string;
  detail: string | null;
  createdAt: string;
};

export type TodayAppointment = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
};

export type ActivityItem = {
  id: string;
  kind: "call" | "appointment";
  label: string;
  createdAt: string;
};

export type OverviewData = {
  isReceptionistConnected: boolean;
  conversationsToday: number;
  answeredByAiAlonePct: number | null;
  appointmentsBookedToday: number;
  needsAttention: NeedsAttentionItem[];
  todaysAppointments: TodayAppointment[] | { error: string };
  liveActivity: ActivityItem[];
};

const NEEDS_ATTENTION_OUTCOMES = new Set(["emergency", "transferred"]);

export async function getOverviewData(): Promise<OverviewData | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 86400000);
  const weekAgo = new Date(now.getTime() - 7 * 86400000);

  const [
    { data: business },
    { data: phoneConnection },
    { data: retellAgent },
    { data: todaysCalls, error: todaysCallsError },
    { data: recentNeedsAttention, error: needsAttentionError },
    { count: todaysAppointmentCount, error: appointmentsError },
    { data: recentCalls, error: recentCallsError },
    { data: recentAppointments, error: recentAppointmentsError },
  ] = await Promise.all([
    supabase.from("businesses").select("timezone").eq("id", membership.businessId).maybeSingle(),
    supabase
      .from("phone_connections")
      .select("id")
      .eq("business_id", membership.businessId)
      .eq("status", "connected")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("retell_agents")
      .select("id")
      .eq("business_id", membership.businessId)
      .eq("is_published", true)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("calls")
      .select("id, outcome")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .gte("created_at", todayStart.toISOString())
      .lt("created_at", todayEnd.toISOString()),
    supabase
      .from("calls")
      .select("id, outcome, status, summary, from_number, created_at")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .gte("created_at", weekAgo.toISOString())
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("business_id", membership.businessId)
      .gte("created_at", todayStart.toISOString())
      .lt("created_at", todayEnd.toISOString()),
    supabase
      .from("calls")
      .select("id, from_number, outcome, created_at")
      .eq("business_id", membership.businessId)
      .eq("is_demo", false)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("appointments")
      .select("id, customer_name, booked_by, created_at")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (
    todaysCallsError ||
    needsAttentionError ||
    appointmentsError ||
    recentCallsError ||
    recentAppointmentsError
  ) {
    console.error("[getOverviewData] query failed:", {
      todaysCallsError,
      needsAttentionError,
      appointmentsError,
      recentCallsError,
      recentAppointmentsError,
    });
    return { error: "Couldn't load your overview." };
  }

  const conversationsToday = todaysCalls?.length ?? 0;
  const answeredByAiAlonePct =
    conversationsToday > 0
      ? Math.round(
          ((todaysCalls?.filter((c) => c.outcome !== "transferred").length ?? 0) /
            conversationsToday) *
            100,
        )
      : null;

  const needsAttention: NeedsAttentionItem[] = (recentNeedsAttention ?? [])
    .filter((c) => NEEDS_ATTENTION_OUTCOMES.has(c.outcome) || c.status === "no_answer")
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      label:
        c.outcome === "emergency"
          ? "Flagged as an emergency"
          : c.outcome === "transferred"
            ? "Asked to speak to a person"
            : "Missed call",
      detail: c.summary ?? c.from_number,
      createdAt: c.created_at,
    }));

  let todaysAppointments: TodayAppointment[] | { error: string } = [];
  try {
    const events = await getWeekEvents(
      todayStart.toISOString(),
      todayEnd.toISOString(),
      business?.timezone ?? "UTC",
    );
    todaysAppointments = Array.isArray(events)
      ? events.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt }))
      : events;
  } catch (err) {
    console.error("[getOverviewData] getWeekEvents failed:", err);
    todaysAppointments = { error: "Couldn't load today's appointments." };
  }

  const liveActivity: ActivityItem[] = [
    ...(recentCalls ?? []).map((c) => ({
      id: `call-${c.id}`,
      kind: "call" as const,
      label: `${c.outcome === "unknown" ? "Call" : "Call"} from ${c.from_number ?? "unknown number"}`,
      createdAt: c.created_at,
    })),
    ...(recentAppointments ?? []).map((a) => ({
      id: `appt-${a.id}`,
      kind: "appointment" as const,
      label: `Appointment booked for ${a.customer_name}${a.booked_by === "ringly" ? " by Ringly" : ""}`,
      createdAt: a.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 8);

  return {
    isReceptionistConnected: Boolean(phoneConnection && retellAgent),
    conversationsToday,
    answeredByAiAlonePct,
    appointmentsBookedToday: todaysAppointmentCount ?? 0,
    needsAttention,
    todaysAppointments,
    liveActivity,
  };
}
