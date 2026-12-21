// Pure helpers for business_knowledge: text formatting and the server-side
// card-number safety check. Kept out of lib/actions/business-knowledge.ts
// because that file is "use server" — every export of a "use server" module
// must be an async Server Action, which these plain sync functions aren't.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServiceDraft, KnowledgeDraft } from "@/lib/actions/knowledge-assistant";
import { updateBuilderAgent } from "@/lib/actions/agents";
import type { AgentBuilderConfig } from "@/lib/retell-agent-config";
import { getAutomation, isAutomationAllowedForPlan } from "@/lib/automations";
import { getBusinessPlanId } from "@/lib/plan-limits";

function priceLine(s: ServiceDraft): string {
  const from = s.from.trim();
  const to = s.to.trim();
  if (!from && !to) return `${s.name}: priced on request`;
  if (from === "0" && !to) return `${s.name}: free`;
  if (from && to && from !== to) return `${s.name}: $${from} to $${to}`;
  return `${s.name}: $${from || to}`;
}

// Turns the saved draft into the same plain-text block the AI Receptionist
// builder's config.knowledgeFaqs field expects (see buildPromptFromConfig in
// lib/retell-agent-config.ts) — this is what actually reaches Retell.
export function knowledgeDraftToPromptText(draft: KnowledgeDraft): string {
  const lines: string[] = [];

  if (draft.whatYouDo) lines.push(draft.whatYouDo);
  const location = [draft.address, draft.suburb].filter(Boolean).join(", ");
  if (location) lines.push(`Location: ${location}`);
  if (draft.howToFind) lines.push(`Finding us: ${draft.howToFind}`);
  if (draft.areas) lines.push(`Service areas: ${draft.areas}`);

  const realServices = draft.services.filter((s) => s.name.trim());
  if (realServices.length) {
    lines.push("Services and prices:");
    for (const s of realServices) lines.push(`- ${priceLine(s)}`);
  }

  const { booking, payment, newCustomers, refunds } = draft.policies;
  const policyLines = [
    booking && `- Booking, cancelling and moving: ${booking}`,
    payment && `- Payment and deposits: ${payment}`,
    newCustomers && `- New customers: ${newCustomers}`,
    refunds && `- Refunds and guarantees: ${refunds}`,
  ].filter(Boolean) as string[];
  if (policyLines.length) {
    lines.push("Policies:");
    lines.push(...policyLines);
  }

  const realFaqs = draft.faqs.filter((f) => f.question.trim());
  if (realFaqs.length) {
    lines.push("Frequently asked questions:");
    for (const f of realFaqs) lines.push(`Q: ${f.question}\nA: ${f.answer || "not answered yet"}`);
  }

  return lines.join("\n");
}

// Appends custom knowledge entries (the Automation E freeform
// instructions/FAQs/notes table) onto the structured business_knowledge
// text — both feed the exact same agent prompt, so an entry added here
// shows up in conversations the same way a saved service or FAQ does.
export async function buildKnowledgeFaqsText(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  draft: KnowledgeDraft,
): Promise<string> {
  const base = knowledgeDraftToPromptText(draft);

  // Custom knowledge (automation E) feeds this same prompt, but only while
  // the business has actually switched it on (and the plan still allows
  // it) — turning it off must stop it reaching the agent without deleting
  // the saved entries, so this is a read-time gate, not a write-time one.
  const planId = await getBusinessPlanId(supabase, businessId);
  if (!isAutomationAllowedForPlan(planId, "custom_knowledge")) return base;
  const automation = await getAutomation(supabase, businessId, "custom_knowledge");
  if (!automation.enabled) return base;

  const { data: entries } = await supabase
    .from("knowledge_entries")
    .select("title, body")
    .eq("business_id", businessId)
    .order("created_at", { ascending: true });

  if (!entries || entries.length === 0) return base;
  const extra = entries.map((e) => `${e.title}: ${e.body}`).join("\n");
  return base ? `${base}\n\nAdditional notes:\n${extra}` : `Additional notes:\n${extra}`;
}

// Pushes the latest business_knowledge + knowledge_entries text to every
// builder-configured agent this business owns. Shared by saveBusinessKnowledge
// (lib/actions/business-knowledge.ts) and the knowledge-entries CRUD actions
// (lib/actions/knowledge-entries.ts) so a change from either place reaches
// the agent the same way — one sync path, not two. A sync failure here
// doesn't fail the caller's save: the underlying row is already persisted
// either way.
export async function syncKnowledgeToBuilderAgents(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  businessId: string,
  // Pass the draft just saved when calling this right after
  // saveBusinessKnowledge, so the sync reflects exactly what was written
  // without a redundant (and here, a potential read-after-write) re-fetch.
  // Omit it when nothing but knowledge_entries changed (knowledge-entries.ts)
  // — then business_knowledge itself is re-read.
  knownDraft?: KnowledgeDraft,
): Promise<void> {
  let draft = knownDraft;
  const agentsQuery = supabase.from("retell_agents").select("id, config").eq("business_id", businessId);

  let agents: { id: string; config: unknown }[] | null;
  if (draft) {
    ({ data: agents } = await agentsQuery);
  } else {
    const [{ data: knowledge }, agentsResult] = await Promise.all([
      supabase
        .from("business_knowledge")
        .select(
          "what_you_do, address, suburb, how_to_find, areas, services, booking_policy, payment_policy, new_customers_policy, refunds_policy, faqs",
        )
        .eq("business_id", businessId)
        .maybeSingle(),
      agentsQuery,
    ]);
    agents = agentsResult.data;
    draft = {
      businessType: "other",
      whatYouDo: knowledge?.what_you_do ?? "",
      address: knowledge?.address ?? "",
      suburb: knowledge?.suburb ?? "",
      howToFind: knowledge?.how_to_find ?? "",
      areas: knowledge?.areas ?? "",
      services: (knowledge?.services as ServiceDraft[]) ?? [],
      policies: {
        booking: knowledge?.booking_policy ?? "",
        payment: knowledge?.payment_policy ?? "",
        newCustomers: knowledge?.new_customers_policy ?? "",
        refunds: knowledge?.refunds_policy ?? "",
      },
      faqs: (knowledge?.faqs ?? []) as KnowledgeDraft["faqs"],
    };
  }
  const knowledgeFaqs = await buildKnowledgeFaqsText(supabase, businessId, draft);

  for (const agent of agents ?? []) {
    const config = agent.config as Partial<AgentBuilderConfig> | null;
    if (config?.kind !== "builder") continue;
    const result = await updateBuilderAgent(agent.id, { knowledgeFaqs });
    if (result && "error" in result) {
      console.error("[syncKnowledgeToBuilderAgents] sync failed for", agent.id, result.error);
    }
  }
}

// Blocks anything that looks like a card number (Luhn-valid 13-19 digit
// run) from being saved as "business knowledge" text that an AI agent would
// read back to callers. Any client-side version of this check is
// trivially bypassable by calling the server action directly, so it's
// re-checked here, server-side, as the real gate.
function luhnValid(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function containsCardNumber(text: string): boolean {
  const runs = text.match(/\d[\d \-]{11,22}\d/g) ?? [];
  return runs.some((run) => {
    const digits = run.replace(/\D/g, "");
    return digits.length >= 13 && digits.length <= 19 && luhnValid(digits);
  });
}

export function findUnsafeField(draft: KnowledgeDraft): string | null {
  const textFields: [string, string][] = [
    ["What you do", draft.whatYouDo],
    ["Address", draft.address],
    ["How to find you", draft.howToFind],
    ["Booking policy", draft.policies.booking],
    ["Payment policy", draft.policies.payment],
    ["New customers policy", draft.policies.newCustomers],
    ["Refunds policy", draft.policies.refunds],
  ];
  for (const [label, value] of textFields) {
    if (containsCardNumber(value)) return label;
  }
  for (const f of draft.faqs) {
    if (containsCardNumber(f.question) || containsCardNumber(f.answer)) return "Common questions";
  }
  return null;
}
