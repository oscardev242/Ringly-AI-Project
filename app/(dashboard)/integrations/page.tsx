import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { getPhoneStatus } from "@/lib/actions/phone";
import { getRetellConnectionStatus } from "@/lib/actions/retell-connection";
import { listBusinessPhoneConnections } from "@/lib/actions/phone-connections";
import { getForwardingSetup } from "@/lib/actions/phone-forwarding";
import { listBusinessAgents } from "@/lib/actions/agents";
import { PhoneConnectPanel } from "./phone-connect";
import { RetellConnectionCard } from "./retell-connection-card";
import { PhoneNumbersPanel } from "./phone-numbers";
import { ExistingNumberForwardingPanel } from "./existing-number-forwarding";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

function Connection({
  label,
  detail,
  connected,
  manageHref,
}: {
  label: string;
  detail: string;
  connected: boolean;
  manageHref?: string;
}) {
  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        •
      </span>
      <div>
        <b>{label}</b>
        <br />
        <span className="sub">{detail}</span>
      </div>
      <div className="row">
        {connected ? (
          <span className="chip ok">Connected</span>
        ) : manageHref ? (
          <a className="btn soft" href={manageHref}>
            Connect
          </a>
        ) : (
          <button className="btn soft" type="button" disabled>
            Connect
          </button>
        )}
      </div>
    </div>
  );
}

export default async function IntegrationsPage() {
  const membership = await getCurrentMembership();
  let calendarConnected = false;
  let calendarDetail = "Ringly can't offer times until this is connected";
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
          <p className="sub">
            The numbers, inboxes and calendars Ringly works with.
          </p>
        </div>
      </div>
      <div className="g2">
        <RetellConnectionCard initial={retellStatus} />
        <ExistingNumberForwardingPanel setup={forwardingSetup} />
        <section className="card">
          <h2>Phone and text</h2>
          <PhoneConnectPanel status={phoneStatus} />
        </section>
        <PhoneNumbersPanel initialConnections={connections} agents={agents} />
        <section className="card">
          <h2>Email inboxes</h2>
          <div className="rows">
            <Connection
              label="Gmail"
              detail="Read and reply from your own address"
              connected={false}
            />
            <Connection
              label="Outlook"
              detail="Read and reply from your own address"
              connected={false}
            />
          </div>
        </section>
        <section className="card">
          <h2>Calendar</h2>
          <div className="rows">
            <Connection
              label="Calendar"
              detail={calendarDetail}
              connected={calendarConnected}
              manageHref="/calendar"
            />
          </div>
        </section>
        <section className="card hero">
          <h2>Is everything connected?</h2>
          <p>Not yet — connect a number and calendar so Ringly can pick up.</p>
        </section>
      </div>
    </div>
  );
}
