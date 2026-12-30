import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { hasAccess } from "@/lib/permissions";
import { getPhoneStatus } from "@/lib/actions/phone";
import { getRetellConnectionStatus } from "@/lib/actions/retell-connection";
import { listBusinessPhoneConnections } from "@/lib/actions/phone-connections";
import { getForwardingSetup } from "@/lib/actions/phone-forwarding";
import { listBusinessAgents } from "@/lib/actions/agents";
import { SetupHero } from "./setup-hero";
import { ConnectionsList } from "./connections-list";
import { PhoneNumbersPanel } from "./phone-numbers";
import { ExistingNumberForwardingPanel } from "./existing-number-forwarding";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function IntegrationsPage() {
  const membership = await getCurrentMembership();
  if (!membership) redirect("/login");
  if (
    !hasAccess(membership.permissions.phone_numbers, "view") &&
    !hasAccess(membership.permissions.calendar_connections, "view")
  ) {
    redirect("/overview");
  }
  let calendarConnected = false;
  let calendarDetail = "Not connected";
  const phoneStatusResult = await getPhoneStatus();
  const phoneStatus =
    "error" in phoneStatusResult
      ? { phoneNumber: null, phoneConnectionStatus: "pending", agentStatus: null, agentId: null, lastError: null }
      : phoneStatusResult;

  const retellStatusResult = await getRetellConnectionStatus();
  const retellStatus =
    "error" in retellStatusResult
      ? { connected: false as const, error: retellStatusResult.error, isAuthError: false, isRateLimited: false }
      : retellStatusResult;

  const [connectionsResult, agentsResult, forwardingResult] = await Promise.all([
    listBusinessPhoneConnections(),
    listBusinessAgents(),
    getForwardingSetup(),
  ]);
  const connections = "error" in connectionsResult ? [] : connectionsResult;
  const agents = "error" in agentsResult ? [] : agentsResult;
  const forwardingSetup = "error" in forwardingResult ? { businessPhone: null, targets: [] } : forwardingResult;
  const forwardingStarted = forwardingSetup.targets.some((t) => t.forwardingRequestedAt || t.forwardingVerifiedAt);

  if (membership) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("calendar_connections")
      .select("provider, connected_email, calendar_name, status")
      .eq("business_id", membership.businessId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.status === "connected") {
      calendarConnected = true;
      const providerLabel = `${data.provider[0].toUpperCase()}${data.provider.slice(1)}`;
      calendarDetail = data.calendar_name
        ? `${data.calendar_name} (${providerLabel})`
        : `${providerLabel}${data.connected_email ? ` — ${data.connected_email}` : ""}`;
    }
  }

  return (
    <div className="frame">
      <div className="top">
        <div>
          <h1>Integrations</h1>
          <p className="sub">The numbers, inboxes and calendars Ringly works with.</p>
        </div>
      </div>

      <div className="stack">
        <SetupHero phoneStatus={phoneStatus} calendarConnected={calendarConnected} />

        <ConnectionsList
          phoneStatus={phoneStatus}
          forwardingStarted={forwardingStarted}
          calendarConnected={calendarConnected}
          calendarDetail={calendarDetail}
          retellStatus={retellStatus}
        />

        {forwardingSetup.targets.length > 0 && (
          <section className="card" id="existing-number">
            <h2>Use your existing number</h2>
            <ExistingNumberForwardingPanel setup={forwardingSetup} />
          </section>
        )}

        <PhoneNumbersPanel initialConnections={connections} agents={agents} />
      </div>
    </div>
  );
}
