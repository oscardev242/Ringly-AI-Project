import { listAutomationCards, listUrgentAlerts } from "@/lib/actions/automations";
import { listKnowledgeEntries } from "@/lib/actions/knowledge-entries";
import { listQuotes } from "@/lib/actions/quotes";
import { requirePageAccess } from "@/lib/require-permission";
import { AutomationsClient } from "./automations-client";

export const instant = false;

export default async function AutomationsPage() {
  const membership = await requirePageAccess("automations");
  const [cardsResult, alertsResult, entriesResult, quotesResult] = await Promise.all([
    listAutomationCards(),
    listUrgentAlerts(),
    listKnowledgeEntries(),
    listQuotes(),
  ]);

  const loadError =
    ("error" in cardsResult && cardsResult.error) ||
    ("error" in alertsResult && alertsResult.error) ||
    ("error" in entriesResult && entriesResult.error) ||
    ("error" in quotesResult && quotesResult.error) ||
    null;

  return (
    <AutomationsClient
      initialCards={"error" in cardsResult ? [] : cardsResult}
      initialAlerts={"error" in alertsResult ? [] : alertsResult}
      initialEntries={"error" in entriesResult ? [] : entriesResult}
      initialQuotes={"error" in quotesResult ? [] : quotesResult}
      canManage={membership?.role === "owner"}
      canResolveAlerts={membership?.role === "owner" || membership?.role === "staff"}
      loadError={loadError}
    />
  );
}
