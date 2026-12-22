import { getCurrentMembership } from "@/lib/current-business";
import { getBusinessKnowledge } from "@/lib/actions/business-knowledge";
import { getKnowledgeNotesStatus } from "@/lib/actions/knowledge-entries";
import { KnowledgeClient } from "./knowledge-client";

// See overview/page.tsx — per-page opt-out needed alongside the layout's.
export const instant = false;

export default async function KnowledgePage() {
  const [membership, result, notesStatus] = await Promise.all([
    getCurrentMembership(),
    getBusinessKnowledge(),
    getKnowledgeNotesStatus(),
  ]);
  const businessName = membership?.businessName ?? "Your business";
  const loadError = "error" in result ? result.error : null;

  return (
    <KnowledgeClient
      businessName={businessName}
      initialDraft={"error" in result ? null : result}
      loadError={loadError}
      canEdit={membership?.role === "owner"}
      initialNotesStatus={"error" in notesStatus ? null : notesStatus}
    />
  );
}
