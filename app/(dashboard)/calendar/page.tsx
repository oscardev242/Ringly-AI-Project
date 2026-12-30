import { createClient } from "@/lib/supabase/server";
import { requirePageAccess } from "@/lib/require-permission";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { ScheduleFrame } from "./schedule-frame";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  declined: "Calendar connection was cancelled.",
  invalid_state: "That connection link had expired or was invalid. Try again.",
  apiroc_unreachable: "Couldn't reach the calendar provider. Try again.",
  save_failed: "Connected, but saving the connection failed. Try again.",
  not_owner: "Only the business owner can connect a calendar.",
  plan_limit: "Your plan's calendar connection limit has been reached. Upgrade your plan to connect another.",
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ calendar_connected?: string; calendar_error?: string }>;
}) {
  const { calendar_connected, calendar_error } = await searchParams;
  const membership = await requirePageAccess("calendar");

  let hasConnectedCalendar = false;
  let planId: Awaited<ReturnType<typeof getBusinessPlanId>> = "free";
  let timezone = "UTC";
  if (membership) {
    const supabase = await createClient();
    const [{ count }, resolvedPlanId, { data: business }] = await Promise.all([
      supabase
        .from("calendar_connections")
        .select("id", { count: "exact", head: true })
        .eq("business_id", membership.businessId)
        .eq("status", "connected"),
      getBusinessPlanId(supabase, membership.businessId),
      supabase.from("businesses").select("timezone").eq("id", membership.businessId).maybeSingle(),
    ]);
    hasConnectedCalendar = (count ?? 0) > 0;
    planId = resolvedPlanId;
    timezone = business?.timezone ?? "UTC";
  }

  return (
    <ScheduleFrame
      title={
        <>
          <h1>Schedule</h1>
          <p className="sub">
            Appointments Ringly or your team book show up here.
          </p>
          {calendar_connected && (
            <p className="sub" style={{ color: "var(--green)" }}>
              Calendar connected.
            </p>
          )}
          {calendar_error && (
            <p className="err" role="alert">
              {ERROR_MESSAGES[calendar_error] ??
                "Something went wrong connecting your calendar."}
            </p>
          )}
        </>
      }
      initialHasConnectedCalendar={hasConnectedCalendar}
      connectBaseUrl="/api/calendar/connect"
      planId={planId}
      businessName={membership?.businessName ?? ""}
      timezone={timezone}
    />
  );
}
