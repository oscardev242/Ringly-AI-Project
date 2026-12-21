import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { ScheduleFrame } from "./schedule-frame";
import { type ConnectionSummary } from "./calendar-connect";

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
  const membership = await getCurrentMembership();

  let connection: ConnectionSummary | null = null;
  if (membership) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("calendar_connections")
      .select("id, provider, connected_email, status, last_error")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) {
      connection = {
        id: data.id,
        provider: data.provider,
        connectedEmail: data.connected_email,
        status: data.status,
        lastError: data.last_error,
      };
    }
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
      connection={connection}
      connectBaseUrl="/api/calendar/connect"
    />
  );
}
