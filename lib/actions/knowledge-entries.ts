"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { syncKnowledgeToBuilderAgents, findUnsafeField } from "@/lib/knowledge-text";
import { isAutomationAllowedForPlan, getAutomation, setAutomation } from "@/lib/automations";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { minimumPlanForAutomation } from "@/lib/entitlements";
import type { PlanId } from "@/lib/plans";

export type ActionState = { error: string } | { success: true } | undefined;

export type KnowledgeEntryRow = {
  id: string;
  title: string;
  body: string;
  source: "manual" | "upload";
  createdAt: string;
  updatedAt: string;
};

// Custom knowledge (automation E) is gated the same way every other
// automation is, but it also needs a plain on/off check independent of
// plan — a business on a plan that allows it can still choose not to feed
// these notes to the AI receptionist.
async function requireCustomKnowledgeAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  businessId: string,
): Promise<{ error: string } | null> {
  const planId = await getBusinessPlanId(supabase, businessId);
  if (!isAutomationAllowedForPlan(planId, "custom_knowledge")) {
    return { error: "Custom business knowledge isn't included on this plan." };
  }
  return null;
}

export async function listKnowledgeEntries(): Promise<KnowledgeEntryRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("knowledge_entries")
    .select("id, title, body, source, created_at, updated_at")
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[listKnowledgeEntries] query failed:", error);
    return { error: "Couldn't load custom knowledge entries." };
  }

  return (data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    body: e.body,
    source: e.source,
    createdAt: e.created_at,
    updatedAt: e.updated_at,
  }));
}

function unsafeTextField(title: string, body: string): string | null {
  // Reuses the same card-number safety check business_knowledge applies —
  // this text reaches the exact same agent prompt.
  const unsafe = findUnsafeField({
    businessType: "other",
    whatYouDo: body,
    address: "",
    suburb: "",
    howToFind: "",
    areas: "",
    services: [],
    policies: { booking: "", payment: "", newCustomers: "", refunds: "" },
    faqs: [],
  });
  return unsafe ? title || "This entry" : null;
}

export async function createKnowledgeEntry(title: string, body: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can edit custom knowledge." };
  if (!title.trim() || !body.trim()) return { error: "Enter both a title and the details." };

  const supabase = await createClient();
  const accessError = await requireCustomKnowledgeAccess(supabase, membership.businessId);
  if (accessError) return accessError;

  const unsafe = unsafeTextField(title, body);
  if (unsafe) {
    return { error: `"${unsafe}" looks like it contains a card number. Remove it before saving.` };
  }

  const { error } = await supabase.from("knowledge_entries").insert({
    business_id: membership.businessId,
    title: title.trim(),
    body: body.trim(),
    source: "manual",
  });

  if (error) {
    console.error("[createKnowledgeEntry] insert failed:", error);
    return { error: "Couldn't save this entry. Try again." };
  }

  await syncKnowledgeToBuilderAgents(supabase, membership.businessId);
  revalidatePath("/automations");
  return { success: true };
}

export async function updateKnowledgeEntry(entryId: string, title: string, body: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can edit custom knowledge." };
  if (!title.trim() || !body.trim()) return { error: "Enter both a title and the details." };

  const supabase = await createClient();
  const unsafe = unsafeTextField(title, body);
  if (unsafe) {
    return { error: `"${unsafe}" looks like it contains a card number. Remove it before saving.` };
  }

  const { error } = await supabase
    .from("knowledge_entries")
    .update({ title: title.trim(), body: body.trim(), updated_at: new Date().toISOString() })
    .eq("id", entryId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[updateKnowledgeEntry] update failed:", error);
    return { error: "Couldn't save those changes. Try again." };
  }

  await syncKnowledgeToBuilderAgents(supabase, membership.businessId);
  revalidatePath("/automations");
  return { success: true };
}

export async function deleteKnowledgeEntry(entryId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can edit custom knowledge." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("knowledge_entries")
    .delete()
    .eq("id", entryId)
    .eq("business_id", membership.businessId);

  if (error) {
    console.error("[deleteKnowledgeEntry] delete failed:", error);
    return { error: "Couldn't remove this entry. Try again." };
  }

  await syncKnowledgeToBuilderAgents(supabase, membership.businessId);
  revalidatePath("/automations");
  return { success: true };
}

const MAX_UPLOAD_BYTES = 200_000;

// Reads the uploaded file's text content directly rather than storing the
// raw file in Supabase Storage — the only thing any of this ever needs is
// the text that reaches the agent's prompt, so there's no reason to stand
// up a storage bucket just to re-read it once. Scope decision: only plain
// text formats are supported (.txt/.md) — PDFs and Word docs aren't parsed.
export async function uploadKnowledgeFile(formData: FormData): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can edit custom knowledge." };

  const supabase = await createClient();
  const accessError = await requireCustomKnowledgeAccess(supabase, membership.businessId);
  if (accessError) return accessError;

  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No file was uploaded." };
  if (!/\.(txt|md)$/i.test(file.name)) {
    return { error: "Only .txt or .md text files are supported right now." };
  }
  if (file.size > MAX_UPLOAD_BYTES) return { error: "That file is too large (200KB max)." };

  const body = (await file.text()).trim();
  if (!body) return { error: "That file is empty." };

  const title = file.name.replace(/\.(txt|md)$/i, "");
  const unsafe = unsafeTextField(title, body);
  if (unsafe) {
    return { error: `"${unsafe}" looks like it contains a card number. Remove it before uploading.` };
  }

  const { error } = await supabase.from("knowledge_entries").insert({
    business_id: membership.businessId,
    title,
    body,
    source: "upload",
  });

  if (error) {
    console.error("[uploadKnowledgeFile] insert failed:", error);
    return { error: "Couldn't save this file. Try again." };
  }

  await syncKnowledgeToBuilderAgents(supabase, membership.businessId);
  revalidatePath("/automations");
  return { success: true };
}

// Not part of this module's own CRUD, but the automation card needs to know
// whether the automation is actually turned on (vs. just plan-allowed) to
// decide whether to show these entries as "live" or "saved but not in use".
export async function isCustomKnowledgeEnabled(): Promise<boolean> {
  const membership = await getCurrentMembership();
  if (!membership) return false;
  const supabase = await createClient();
  const automation = await getAutomation(supabase, membership.businessId, "custom_knowledge");
  return automation.enabled;
}

export type KnowledgeNotesStatus = {
  entries: KnowledgeEntryRow[];
  allowed: boolean;
  currentPlanId: PlanId;
  minPlanId: PlanId;
};

// Backs the quick-add prompt bar on the Business Knowledge page: one round
// trip for the entries plus whether this plan can use them at all, so the
// page can render the bar, the saved notes or the upgrade prompt without a
// second request.
export async function getKnowledgeNotesStatus(): Promise<KnowledgeNotesStatus | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [currentPlanId, entries] = await Promise.all([
    getBusinessPlanId(supabase, membership.businessId),
    listKnowledgeEntries(),
  ]);
  if ("error" in entries) return entries;

  return {
    entries,
    allowed: isAutomationAllowedForPlan(currentPlanId, "custom_knowledge"),
    currentPlanId,
    minPlanId: minimumPlanForAutomation("custom_knowledge"),
  };
}

function deriveTitle(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length <= 60 ? compact : `${compact.slice(0, 57)}…`;
}

// The Business Knowledge page's "tell Ringly anything else" prompt bar:
// one free-text field instead of the Automations page's separate
// title/body form. Saving here also switches the custom_knowledge
// automation on (if the plan allows it) so what's typed reaches the
// receptionist immediately, without a second trip to flip that toggle.
export async function addKnowledgeNote(
  text: string,
): Promise<{ error: string } | { success: true; entry: KnowledgeEntryRow }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };
  if (membership.role !== "owner") return { error: "Only the business owner can add custom knowledge." };

  const trimmed = text.trim();
  if (!trimmed) return { error: "Type something for Ringly to remember first." };

  const supabase = await createClient();
  const accessError = await requireCustomKnowledgeAccess(supabase, membership.businessId);
  if (accessError) return accessError;

  const title = deriveTitle(trimmed);
  const unsafe = unsafeTextField(title, trimmed);
  if (unsafe) {
    return { error: "That looks like it contains a card number. Remove it before saving." };
  }

  const { data, error } = await supabase
    .from("knowledge_entries")
    .insert({
      business_id: membership.businessId,
      title,
      body: trimmed,
      source: "manual",
    })
    .select("id, title, body, source, created_at, updated_at")
    .single();

  if (error || !data) {
    console.error("[addKnowledgeNote] insert failed:", error);
    return { error: "Couldn't save that. Try again." };
  }

  await setAutomation(supabase, membership.businessId, "custom_knowledge", { enabled: true });
  await syncKnowledgeToBuilderAgents(supabase, membership.businessId);
  revalidatePath("/knowledge");
  revalidatePath("/automations");
  return {
    success: true,
    entry: {
      id: data.id,
      title: data.title,
      body: data.body,
      source: data.source,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  };
}
