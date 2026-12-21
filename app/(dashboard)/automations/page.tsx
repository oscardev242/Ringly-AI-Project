import { listAutomationCards, listUrgentAlerts } from "@/lib/actions/automations";
import { listKnowledgeEntries } from "@/lib/actions/knowledge-entries";
import { getCurrentMembership } from "@/lib/current-business";
import { AutomationsClient } from "./automations-client";

export const instant = false;

export default async function AutomationsPage() {
  const [cardsResult, alertsResult, entriesResult, membership] = await Promise.all([
    listAutomationCards(),
    listUrgentAlerts(),
    listKnowledgeEntries(),
    getCurrentMembership(),
  ]);

  const loadError =
    ("error" in cardsResult && cardsResult.error) ||
    ("error" in alertsResult && alertsResult.error) ||
    ("error" in entriesResult && entriesResult.error) ||
    null;

  return (
    <>
      <div className="top">
        <h1>Automations</h1>
        <p className="sub">
          Turn on and configure the AI receptionist&apos;s automations — each works independently and runs even
          when you&apos;re not logged in.
        </p>
      </div>
      {loadError && (
        <p className="err" role="alert" style={{ marginBottom: 12 }}>
          {loadError}
        </p>
      )}
      <AutomationsClient
        initialCards={"error" in cardsResult ? [] : cardsResult}
        initialAlerts={"error" in alertsResult ? [] : alertsResult}
        initialEntries={"error" in entriesResult ? [] : entriesResult}
        canManage={membership?.role === "owner"}
        canResolveAlerts={membership?.role === "owner" || membership?.role === "staff"}
      />
    </>
  );
}
