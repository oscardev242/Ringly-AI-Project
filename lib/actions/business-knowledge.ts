"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { updateBuilderAgent } from "@/lib/actions/agents";
import type { AgentBuilderConfig } from "@/lib/retell-agent-config";
import type { ServiceDraft, FaqDraft, KnowledgeDraft } from "@/lib/actions/knowledge-assistant";
import { knowledgeDraftToPromptText, findUnsafeField } from "@/lib/knowledge-text";

export type ActionState = { error: string } | { success: true } | undefined;

const EMPTY_DRAFT: KnowledgeDraft = {
  businessType: "other",
  whatYouDo: "",
  address: "",
  suburb: "",
  howToFind: "",
  areas: "",
  services: [],
  policies: { booking: "", payment: "", newCustomers: "", refunds: "" },
  faqs: [],
};

export async function getBusinessKnowledge(): Promise<KnowledgeDraft | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [{ data: knowledge, error }, { data: business }] = await Promise.all([
    supabase
      .from("business_knowledge")
      .select(
        "what_you_do, address, suburb, how_to_find, areas, services, booking_policy, payment_policy, new_customers_policy, refunds_policy, faqs",
      )
      .eq("business_id", membership.businessId)
      .maybeSingle(),
    supabase.from("businesses").select("business_type").eq("id", membership.businessId).maybeSingle(),
  ]);

  if (error) {
    console.error("[getBusinessKnowledge] query failed:", error);
    return { error: "Couldn't load your business knowledge." };
  }

  if (!knowledge) {
    return { ...EMPTY_DRAFT, businessType: business?.business_type ?? "other" };
  }

  return {
    businessType: business?.business_type ?? "other",
    whatYouDo: knowledge.what_you_do,
    address: knowledge.address,
    suburb: knowledge.suburb,
    howToFind: knowledge.how_to_find,
    areas: knowledge.areas,
    services: (knowledge.services as ServiceDraft[]) ?? [],
    policies: {
      booking: knowledge.booking_policy,
      payment: knowledge.payment_policy,
      newCustomers: knowledge.new_customers_policy,
      refunds: knowledge.refunds_policy,
    },
    faqs: (knowledge.faqs as FaqDraft[]) ?? [],
  };
}

export async function saveBusinessKnowledge(draft: KnowledgeDraft): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") {
    // Matches updateBuilderAgent's own owner-only gate below — saving here
    // also pushes to Retell through that same action, so both need to agree.
    return { error: "Only the business owner can edit business knowledge." };
  }

  const unsafeField = findUnsafeField(draft);
  if (unsafeField) {
    return {
      error: `"${unsafeField}" looks like it contains a card number. Remove it before saving — this is read by an AI agent and shouldn't hold payment details.`,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("business_knowledge").upsert(
    {
      business_id: membership.businessId,
      what_you_do: draft.whatYouDo,
      address: draft.address,
      suburb: draft.suburb,
      how_to_find: draft.howToFind,
      areas: draft.areas,
      services: draft.services,
      booking_policy: draft.policies.booking,
      payment_policy: draft.policies.payment,
      new_customers_policy: draft.policies.newCustomers,
      refunds_policy: draft.policies.refunds,
      faqs: draft.faqs,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "business_id" },
  );

  if (error) {
    console.error("[saveBusinessKnowledge] upsert failed:", error);
    return { error: "Couldn't save your business knowledge. Try again." };
  }

  // Push the updated facts into every builder-configured Retell agent this
  // business owns, so the AI receptionist actually answers from the latest
  // saved knowledge — reuses the existing updateBuilderAgent flow (same one
  // the AI Receptionist page uses) rather than talking to Retell directly
  // here. A failure here doesn't fail the save: the knowledge is safely
  // persisted either way, and the agent will pick it up next time it's
  // edited if this sync didn't go through.
  const { data: agents } = await supabase
    .from("retell_agents")
    .select("id, config")
    .eq("business_id", membership.businessId);

  const knowledgeFaqs = knowledgeDraftToPromptText(draft);
  for (const agent of agents ?? []) {
    const config = agent.config as Partial<AgentBuilderConfig> | null;
    if (config?.kind !== "builder") continue;
    const result = await updateBuilderAgent(agent.id, { knowledgeFaqs });
    if (result && "error" in result) {
      console.error("[saveBusinessKnowledge] agent sync failed for", agent.id, result.error);
    }
  }

  revalidatePath("/knowledge");
  return { success: true };
}
