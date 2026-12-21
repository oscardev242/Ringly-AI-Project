import { getCurrentMembership } from "@/lib/current-business";
import { getBusinessKnowledge } from "@/lib/actions/business-knowledge";
import { KnowledgeClient } from "./knowledge-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function KnowledgePage() {
  const [membership, result] = await Promise.all([
    getCurrentMembership(),
    getBusinessKnowledge(),
  ]);
  const businessName = membership?.businessName ?? "Your business";
  const loadError = "error" in result ? result.error : null;

  return (
    <KnowledgeClient
      businessName={businessName}
      initialDraft={"error" in result ? null : result}
      loadError={loadError}
      canEdit={membership?.role === "owner"}
    />
  );
}
