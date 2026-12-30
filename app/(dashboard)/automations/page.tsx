import { listAutomationCards, listUrgentAlerts } from "@/lib/actions/automations";
import { listKnowledgeEntries } from "@/lib/actions/knowledge-entries";
import { requirePageAccess } from "@/lib/require-permission";
import { AutomationsClient } from "./automations-client";

export const instant = false;

export default async function AutomationsPage() {
  const membership = await requirePageAccess("automations");
  const [cardsResult, alertsResult, entriesResult] = await Promise.all([
    listAutomationCards(),
    listUrgentAlerts(),
    listKnowledgeEntries(),
  ]);

  const loadError =
    ("error" in cardsResult && cardsResult.error) ||
    ("error" in alertsResult && alertsResult.error) ||
    ("error" in entriesResult && entriesResult.error) ||
    null;

  return (
    <AutomationsClient
      initialCards={"error" in cardsResult ? [] : cardsResult}
      initialAlerts={"error" in alertsResult ? [] : alertsResult}
      initialEntries={"error" in entriesResult ? [] : entriesResult}
      canManage={membership?.role === "owner"}
      canResolveAlerts={membership?.role === "owner" || membership?.role === "staff"}
      loadError={loadError}
    />
  );
}
