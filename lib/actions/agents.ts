"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentMembership } from "@/lib/current-business";
import { getBusinessPlanId } from "@/lib/plan-limits";
import { canCreateCustomVoiceAgent, minimumPlanFor } from "@/lib/entitlements";
import { getPlan } from "@/lib/plans";
import {
  createRetellLlm,
  updateRetellLlm,
  createAgent,
  updateAgent,
  deleteAgent,
  deleteRetellLlm,
  getAgent,
  listAgentsV2,
  publishAgentVersion,
  createAgentVersion,
  transferCallTool,
  bookAppointmentTool,
  saveCallerDetailsTool,
  requestQuoteTool,
  RetellApiError,
  type TransferCallTool,
  type CustomTool,
} from "@/lib/retell";
import { buildPromptFromConfig, DEFAULT_BUILDER_CONFIG, type AgentBuilderConfig } from "@/lib/retell-agent-config";
import { CALL_ANALYSIS_FIELDS } from "@/lib/retell-analysis-fields";

type ActionState = { error: string } | undefined;

export type BusinessAgentRow = {
  id: string;
  retellAgentId: string | null;
  name: string | null;
  voiceId: string | null;
  status: string;
  lastError: string | null;
  latestVersion: number;
  publishedVersion: number | null;
  isPublished: boolean;
  assignedAt: string | null;
  config: Partial<AgentBuilderConfig> | Record<string, unknown> | null;
};

export async function listBusinessAgents(): Promise<BusinessAgentRow[] | { error: string }> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("retell_agents")
    .select(
      "id, retell_agent_id, name, voice_id, status, last_error, latest_version, published_version, is_published, assigned_at, config",
    )
    .eq("business_id", membership.businessId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[listBusinessAgents] query failed:", error);
    return { error: "Couldn't load your agents." };
  }

  return (data ?? []).map((r) => ({
    id: r.id,
    retellAgentId: r.retell_agent_id,
    name: r.name,
    voiceId: r.voice_id,
    status: r.status,
    lastError: r.last_error,
    latestVersion: r.latest_version,
    publishedVersion: r.published_version,
    isPublished: r.is_published,
    assignedAt: r.assigned_at,
    config: r.config as BusinessAgentRow["config"],
  }));
}

// Agents that exist in the Retell account but aren't tracked by ANY business
// here yet (e.g. created directly in the Retell dashboard) — lets a business
// claim an existing agent instead of only ever creating new ones, per "an
// existing agent must be selectable without creating a duplicate."
export async function listImportableAgents(): Promise<
  { agentId: string; name: string | null; voiceName: string | null }[] | { error: string }
> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const supabase = await createClient();
  const [allRetellAgents, { data: trackedRows }] = await Promise.all([
    listAgentsV2({ channel: "voice" }).catch((err) => {
      console.error("[listImportableAgents] listAgentsV2 failed:", err);
      return null;
    }),
    supabase.from("retell_agents").select("retell_agent_id"),
  ]);
  if (!allRetellAgents) return { error: "Couldn't reach Retell." };

  const trackedIds = new Set((trackedRows ?? []).map((r) => r.retell_agent_id).filter(Boolean));
  return allRetellAgents
    .filter((a) => !trackedIds.has(a.agent_id))
    .map((a) => ({ agentId: a.agent_id, name: a.agent_name ?? null, voiceName: a.voice_name ?? null }));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const PRONUNCIATION_ALPHABETS = new Set(["ipa", "cmu", "pinyin", "jyutping"]);

// Retell's error bodies are JSON like {"error_message": "..."} — pull that
// out so a real rejection (e.g. "pronunciation_dictionary word must be
// unique", an out-of-range field, an unsupported alphabet for this voice)
// reaches the user as its own message instead of a generic one.
// Structured, secret-free sync logging — lets a real "did this reach
// Retell, and as what" question be answered from logs alone instead of
// re-deriving it by poking the API by hand. Never logs API keys, prompt
// text, or caller-identifying data.
function logSync(
  action: string,
  info: {
    businessId: string;
    retellAgentId: string;
    retellLlmId: string;
    agentVersion: number;
    isPublished: boolean;
    fields: {
      voiceId: string;
      voiceSpeed: number;
      voiceTemperature: number;
      responsiveness: number;
      interruptionSensitivity: number;
      enableBackchannel: boolean;
      ambientSound: string | null;
      pronunciationEntryCount: number;
    };
  },
): void {
  console.log(`[${action}]`, JSON.stringify(info));
}

function retellErrorMessage(err: RetellApiError): string {
  try {
    const parsed = JSON.parse(err.body) as { error_message?: string };
    if (parsed.error_message) return `Retell rejected this configuration: ${parsed.error_message}`;
  } catch {
    // fall through to the generic message below
  }
  return "Couldn't save this with Retell. Try again.";
}

// Trims and drops blank rows, then rejects duplicate words — Retell's own
// update-agent rejects a pronunciation_dictionary containing the same word
// twice, so catch that here with a message that names the actual word
// rather than surfacing Retell's raw 400 for something this easy to check
// before ever making the request.
function validatePronunciationDictionary(
  entries: AgentBuilderConfig["pronunciationDictionary"] | undefined,
): { entries: AgentBuilderConfig["pronunciationDictionary"] } | { error: string } {
  const cleaned = (entries ?? [])
    .map((e) => ({ word: e.word.trim(), alphabet: e.alphabet, phoneme: e.phoneme.trim() }))
    .filter((e) => e.word || e.phoneme);

  for (const e of cleaned) {
    if (!e.word) return { error: "Every pronunciation entry needs a word or phrase." };
    if (!e.phoneme) return { error: `Give "${e.word}" a phoneme, or remove it.` };
    if (!PRONUNCIATION_ALPHABETS.has(e.alphabet)) return { error: `"${e.word}" has an invalid alphabet.` };
  }
  const seen = new Set<string>();
  for (const e of cleaned) {
    const key = e.word.toLowerCase();
    if (seen.has(key)) return { error: `"${e.word}" is listed more than once — each word can only appear once.` };
    seen.add(key);
  }
  return { entries: cleaned };
}

function assembleConfig(partial: Partial<AgentBuilderConfig>, base?: Partial<AgentBuilderConfig>): AgentBuilderConfig {
  const config: AgentBuilderConfig = {
    kind: "builder",
    agentName: "New agent",
    voiceId: "",
    voiceName: "",
    ...DEFAULT_BUILDER_CONFIG,
    ...base,
    ...partial,
  };
  // Retell rejects out-of-range values outright (confirmed live: responsiveness
  // > 1 fails create-agent/update-agent with a 400). Clamp here, once, so a
  // stale saved value or a future UI regression can't permanently strand a
  // profile the same way the dead-agent-id case used to.
  config.voiceSpeed = clamp(config.voiceSpeed, 0.5, 2);
  config.voiceTemperature = clamp(config.voiceTemperature, 0, 2);
  config.responsiveness = clamp(config.responsiveness, 0, 1);
  config.interruptionSensitivity = clamp(config.interruptionSensitivity, 0, 1);
  return config;
}

export async function createBuilderAgent(partial: Partial<AgentBuilderConfig>): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can create an agent." };
  }
  if (!partial.voiceId) return { error: "Choose a voice first." };

  const supabase = await createClient();
  const planId = await getBusinessPlanId(supabase, membership.businessId);
  if (!canCreateCustomVoiceAgent(planId)) {
    const minPlan = minimumPlanFor("customVoiceAgents");
    return {
      error: `Custom voice agents are available on ${getPlan(minPlan).name} and above. Upgrade to create your own agent.`,
    };
  }

  const config = assembleConfig(partial);
  const pronunciationResult = validatePronunciationDictionary(config.pronunciationDictionary);
  if ("error" in pronunciationResult) return { error: pronunciationResult.error };
  config.pronunciationDictionary = pronunciationResult.entries;
  const prompt = buildPromptFromConfig(config);
  const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell`;
  const bookingWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/book-appointment`;
  const callerDetailsWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/save-caller-details`;
  const requestQuoteWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/request-quote`;
  const generalTools: (TransferCallTool | CustomTool)[] = [
    ...(config.transferNumber ? [transferCallTool(config.transferNumber)] : []),
    bookAppointmentTool(bookingWebhookUrl),
    saveCallerDetailsTool(callerDetailsWebhookUrl),
    requestQuoteTool(requestQuoteWebhookUrl),
  ];

  let agentId: string;
  let llmId: string;
  try {
    const llm = await createRetellLlm({
      generalPrompt: prompt,
      beginMessage: config.welcomeMessage,
      generalTools,
    });
    const agent = await createAgent({
      agentName: config.agentName,
      llmId: llm.llm_id,
      voiceId: config.voiceId,
      voiceSpeed: config.voiceSpeed,
      voiceTemperature: config.voiceTemperature,
      responsiveness: config.responsiveness,
      interruptionSensitivity: config.interruptionSensitivity,
      enableBackchannel: config.enableBackchannel,
      ambientSound: config.ambientSound,
      language: config.language,
      webhookUrl,
      postCallAnalysisData: CALL_ANALYSIS_FIELDS,
      pronunciationDictionary: config.pronunciationDictionary,
    });
    agentId = agent.agent_id;
    llmId = llm.llm_id;
    logSync("createBuilderAgent", {
      businessId: membership.businessId,
      retellAgentId: agentId,
      retellLlmId: llmId,
      agentVersion: 0,
      isPublished: false,
      fields: {
        voiceId: config.voiceId,
        voiceSpeed: config.voiceSpeed,
        voiceTemperature: config.voiceTemperature,
        responsiveness: config.responsiveness,
        interruptionSensitivity: config.interruptionSensitivity,
        enableBackchannel: config.enableBackchannel,
        ambientSound: config.ambientSound,
        pronunciationEntryCount: config.pronunciationDictionary.length,
      },
    });
  } catch (err) {
    console.error("[createBuilderAgent] Retell API call failed:", err);
    if (err instanceof RetellApiError) return { error: retellErrorMessage(err) };
    return { error: "Couldn't create the agent with Retell. Try again." };
  }

  const { error } = await supabase.from("retell_agents").insert({
    business_id: membership.businessId,
    retell_agent_id: agentId,
    retell_llm_id: llmId,
    voice_id: config.voiceId,
    name: config.agentName,
    status: "active",
    latest_version: 0,
    is_published: false,
    config,
  });
  if (error) {
    console.error("[createBuilderAgent] insert failed:", error);
    return { error: "Created the agent in Retell, but saving it here failed. Check Retell directly." };
  }

  revalidatePath("/ai-receptionist");
  return undefined;
}

async function loadOwnedAgentRow(businessId: string, agentRowId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("retell_agents")
    .select("id, retell_agent_id, retell_llm_id, is_published, latest_version, name, voice_id, config")
    .eq("id", agentRowId)
    .eq("business_id", businessId)
    .maybeSingle();
  return { supabase, row: data };
}

export async function updateBuilderAgent(
  agentRowId: string,
  partial: Partial<AgentBuilderConfig>,
): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can edit an agent." };
  }

  const { supabase, row } = await loadOwnedAgentRow(membership.businessId, agentRowId);
  if (!row || !row.retell_agent_id || !row.retell_llm_id) return { error: "Agent not found." };

  const config = assembleConfig(partial, (row.config ?? {}) as Partial<AgentBuilderConfig>);
  const pronunciationResult = validatePronunciationDictionary(config.pronunciationDictionary);
  if ("error" in pronunciationResult) return { error: pronunciationResult.error };
  config.pronunciationDictionary = pronunciationResult.entries;
  const prompt = buildPromptFromConfig(config);
  const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell`;
  const bookingWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/book-appointment`;
  const callerDetailsWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/save-caller-details`;
  const requestQuoteWebhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell/request-quote`;
  const generalTools: (TransferCallTool | CustomTool)[] = [
    ...(config.transferNumber ? [transferCallTool(config.transferNumber)] : []),
    bookAppointmentTool(bookingWebhookUrl),
    saveCallerDetailsTool(callerDetailsWebhookUrl),
    requestQuoteTool(requestQuoteWebhookUrl),
  ];

  let retellAgentId = row.retell_agent_id;
  let retellLlmId = row.retell_llm_id;
  let latestVersion = row.latest_version;
  const isPublished = false;

  try {
    // The Retell agent a row points at can go missing independently of this
    // database (deleted directly in the Retell dashboard, an account reset,
    // etc.) — a 404 here used to permanently strand the row on a dead
    // agent_id with no way to edit it again. Recreate it from the config
    // already saved here (the same inputs createBuilderAgent uses) instead.
    const stillExists = await getAgent(row.retell_agent_id)
      .then(() => true)
      .catch((err) => {
        if (err instanceof RetellApiError && err.status === 404) return false;
        throw err;
      });

    if (!stillExists) {
      const llm = await createRetellLlm({
        generalPrompt: prompt,
        beginMessage: config.welcomeMessage,
        generalTools,
      });
      const agent = await createAgent({
        agentName: config.agentName,
        llmId: llm.llm_id,
        voiceId: config.voiceId,
        voiceSpeed: config.voiceSpeed,
        voiceTemperature: config.voiceTemperature,
        responsiveness: config.responsiveness,
        interruptionSensitivity: config.interruptionSensitivity,
        enableBackchannel: config.enableBackchannel,
        ambientSound: config.ambientSound,
        language: config.language,
        webhookUrl,
        postCallAnalysisData: CALL_ANALYSIS_FIELDS,
        pronunciationDictionary: config.pronunciationDictionary,
      });
      retellAgentId = agent.agent_id;
      retellLlmId = llm.llm_id;
      latestVersion = 0;
    } else {
      if (row.is_published) {
        // Can't edit a published version directly (Retell: 422 "Cannot update
        // published agent other than version title") — draft a new one first.
        await createAgentVersion(row.retell_agent_id, row.latest_version);
        latestVersion = row.latest_version + 1;
      }

      await updateRetellLlm(row.retell_llm_id, {
        generalPrompt: prompt,
        beginMessage: config.welcomeMessage,
        generalTools,
      });
      await updateAgent(row.retell_agent_id, {
        agentName: config.agentName,
        voiceId: config.voiceId,
        voiceSpeed: config.voiceSpeed,
        voiceTemperature: config.voiceTemperature,
        responsiveness: config.responsiveness,
        interruptionSensitivity: config.interruptionSensitivity,
        enableBackchannel: config.enableBackchannel,
        ambientSound: config.ambientSound,
        language: config.language,
        postCallAnalysisData: CALL_ANALYSIS_FIELDS,
        pronunciationDictionary: config.pronunciationDictionary,
      });
    }

    const { error } = await supabase
      .from("retell_agents")
      .update({
        name: config.agentName,
        voice_id: config.voiceId,
        retell_agent_id: retellAgentId,
        retell_llm_id: retellLlmId,
        latest_version: latestVersion,
        is_published: isPublished,
        config,
      })
      .eq("id", row.id);
    if (error) {
      console.error("[updateBuilderAgent] db update failed:", error);
      return { error: "Updated the agent in Retell, but saving it here failed." };
    }
    logSync("updateBuilderAgent", {
      businessId: membership.businessId,
      retellAgentId,
      retellLlmId,
      agentVersion: latestVersion,
      isPublished,
      fields: {
        voiceId: config.voiceId,
        voiceSpeed: config.voiceSpeed,
        voiceTemperature: config.voiceTemperature,
        responsiveness: config.responsiveness,
        interruptionSensitivity: config.interruptionSensitivity,
        enableBackchannel: config.enableBackchannel,
        ambientSound: config.ambientSound,
        pronunciationEntryCount: config.pronunciationDictionary.length,
      },
    });
  } catch (err) {
    console.error("[updateBuilderAgent] Retell API call failed:", err);
    if (err instanceof RetellApiError) return { error: retellErrorMessage(err) };
    return { error: "Couldn't update the agent with Retell. Try again." };
  }

  revalidatePath("/ai-receptionist");
  return undefined;
}

export async function publishBuilderAgent(agentRowId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can publish an agent." };
  }

  const { supabase, row } = await loadOwnedAgentRow(membership.businessId, agentRowId);
  if (!row || !row.retell_agent_id) return { error: "Agent not found." };
  if (row.is_published) return { error: "This agent is already published." };

  try {
    await publishAgentVersion(row.retell_agent_id, row.latest_version);
  } catch (err) {
    console.error("[publishBuilderAgent] publish failed:", err);
    return { error: "Couldn't publish this agent with Retell. Try again." };
  }

  const { error } = await supabase
    .from("retell_agents")
    .update({ is_published: true, published_version: row.latest_version })
    .eq("id", row.id);
  if (error) {
    console.error("[publishBuilderAgent] db update failed:", error);
    return { error: "Published in Retell, but saving that here failed." };
  }

  revalidatePath("/ai-receptionist");
  return undefined;
}

export async function duplicateBuilderAgent(agentRowId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can duplicate an agent." };
  }
  const planCheckClient = await createClient();
  const planId = await getBusinessPlanId(planCheckClient, membership.businessId);
  if (!canCreateCustomVoiceAgent(planId)) {
    const minPlan = minimumPlanFor("customVoiceAgents");
    return {
      error: `Custom voice agents are available on ${getPlan(minPlan).name} and above. Upgrade to duplicate an agent.`,
    };
  }

  const { row } = await loadOwnedAgentRow(membership.businessId, agentRowId);
  if (!row) return { error: "Agent not found." };

  // Only a builder-shaped config carries structured fields to copy; an
  // auto-provisioned or imported agent's config doesn't, so the duplicate
  // falls back to builder defaults with just the name/voice carried over —
  // still a real, independent agent, just not a field-for-field clone.
  const existingConfig = (row.config ?? {}) as Partial<AgentBuilderConfig>;
  const sourceConfig = existingConfig.kind === "builder" ? existingConfig : {};

  return createBuilderAgent({
    ...sourceConfig,
    agentName: `${row.name ?? "Agent"} (copy)`,
    voiceId: row.voice_id ?? sourceConfig.voiceId ?? "",
  });
}

export async function deleteBuilderAgent(agentRowId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can delete an agent." };
  }

  const { supabase, row } = await loadOwnedAgentRow(membership.businessId, agentRowId);
  if (!row) return { error: "Agent not found." };

  const { count } = await supabase
    .from("phone_connections")
    .select("id", { count: "exact", head: true })
    .eq("retell_agent_id", row.id);
  if (count && count > 0) {
    return { error: "Unassign this agent from its phone number before deleting it." };
  }

  try {
    if (row.retell_agent_id) await deleteAgent(row.retell_agent_id);
    if (row.retell_llm_id) await deleteRetellLlm(row.retell_llm_id);
  } catch (err) {
    console.error("[deleteBuilderAgent] Retell delete failed:", err);
    // Same reasoning as disconnectRetellAgent: don't trap the user with a
    // row they can't remove just because the remote delete failed.
  }

  const { error } = await supabase.from("retell_agents").delete().eq("id", row.id);
  if (error) {
    console.error("[deleteBuilderAgent] db delete failed:", error);
    return { error: "Couldn't remove this agent. Try again." };
  }

  revalidatePath("/ai-receptionist");
  return undefined;
}

// Wires a specific agent row as the ONE receptionist that actually answers
// real calls — "only one type of receptionist in use at a time" means
// exactly this FK, not a UI convention. phone_connections.retell_agent_id is
// what app/api/webhooks/twilio/voice/route.ts reads to pick which Retell
// agent to register a call against, so pointing every one of this business's
// phone numbers at the same row is both necessary and sufficient: whichever
// agent was previously wired stops being used the moment this succeeds,
// with no separate "deactivate" step required.
export async function setActiveAgentForCalls(agentRowId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    // Distinct from "not an owner" below — this is a stale/expired session
    // (getCurrentMembership() returns null either way), and telling an
    // actual owner "only the owner can do this" when they ARE the owner but
    // just got signed out looks like a permissions bug instead of what it
    // is: reload the page.
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change which receptionist is in use." };
  }

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("retell_agents")
    .select("id")
    .eq("id", agentRowId)
    .eq("business_id", membership.businessId)
    .maybeSingle();
  if (!row) return { error: "Agent not found." };

  // Always bump assigned_at — this is the field app/api/webhooks/twilio/
  // voice/route.ts already falls back to ("the business's most-recently-
  // assigned agent") when a phone number has no more specific
  // retell_agent_id of its own. Without this, a business with no connected
  // phone number yet (or a number whose row predates one) has nowhere to
  // record "this is the voice I picked" — the UI would show every Use
  // click as a silent no-op, since the very next line only updates rows
  // that may not exist.
  const { error: assignError } = await supabase
    .from("retell_agents")
    .update({ assigned_at: new Date().toISOString() })
    .eq("id", agentRowId);
  if (assignError) {
    console.error("[setActiveAgentForCalls] assigned_at update failed:", assignError);
    return { error: "Couldn't switch the active receptionist. Try again." };
  }

  const { error } = await supabase
    .from("phone_connections")
    .update({ retell_agent_id: agentRowId })
    .eq("business_id", membership.businessId);
  if (error) {
    console.error("[setActiveAgentForCalls] update failed:", error);
    return { error: "Couldn't switch the active receptionist. Try again." };
  }

  revalidatePath("/ai-receptionist");
  revalidatePath("/integrations");
  return undefined;
}

// A JSON marker (not a dedicated column) on the one retell_agents row that
// backs "Standard voices" — every plan gets exactly one of these, found or
// created the first time a Standard voice is picked, reused afterward.
// Deliberately NOT routed through createBuilderAgent/updateBuilderAgent:
// those are gated by canCreateCustomVoiceAgent (Pro+ only), but picking a
// free, every-plan Standard voice is not the "custom voice agent" feature.
const STANDARD_VOICE_MARKER = { standardVoiceSlot: true } as const;

export async function useStandardVoice(voiceId: string, voiceName: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can change the receptionist's voice." };
  }
  if (!voiceId) return { error: "Choose a voice first." };

  const supabase = await createClient();
  const { data: existingRows } = await supabase
    .from("retell_agents")
    .select("id, retell_agent_id, retell_llm_id, config")
    .eq("business_id", membership.businessId);
  const existing = (existingRows ?? []).find(
    (r) => (r.config as Record<string, unknown> | null)?.standardVoiceSlot === true,
  );

  if (existing && existing.retell_agent_id) {
    try {
      await updateAgent(existing.retell_agent_id, { voiceId });
    } catch (err) {
      console.error("[useStandardVoice] updateAgent failed:", err);
      return { error: "Couldn't update the voice with Retell. Try again." };
    }
    const { error } = await supabase
      .from("retell_agents")
      .update({ voice_id: voiceId, config: { ...((existing.config as object) ?? {}), voiceId, voiceName } })
      .eq("id", existing.id);
    if (error) {
      console.error("[useStandardVoice] db update failed:", error);
      return { error: "Updated Retell, but saving it here failed." };
    }
    return setActiveAgentForCalls(existing.id);
  }

  const config = assembleConfig({ agentName: "Default receptionist", voiceId, voiceName, ...STANDARD_VOICE_MARKER });
  const prompt = buildPromptFromConfig(config);
  const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/retell`;

  let agentId: string;
  let llmId: string;
  try {
    const llm = await createRetellLlm({ generalPrompt: prompt, beginMessage: config.welcomeMessage });
    const agent = await createAgent({
      agentName: config.agentName,
      llmId: llm.llm_id,
      voiceId: config.voiceId,
      webhookUrl,
      postCallAnalysisData: CALL_ANALYSIS_FIELDS,
    });
    agentId = agent.agent_id;
    llmId = llm.llm_id;
  } catch (err) {
    console.error("[useStandardVoice] Retell API call failed:", err);
    return { error: "Couldn't create the agent with Retell. Try again." };
  }

  const { data: inserted, error } = await supabase
    .from("retell_agents")
    .insert({
      business_id: membership.businessId,
      retell_agent_id: agentId,
      retell_llm_id: llmId,
      voice_id: config.voiceId,
      name: config.agentName,
      status: "active",
      latest_version: 0,
      is_published: false,
      config,
    })
    .select("id")
    .single();
  if (error || !inserted) {
    console.error("[useStandardVoice] insert failed:", error);
    return { error: "Created the agent in Retell, but saving it here failed." };
  }

  return setActiveAgentForCalls(inserted.id);
}

export async function importExistingAgent(retellAgentId: string): Promise<ActionState> {
  const membership = await getCurrentMembership();
  if (!membership) {
    return { error: "Your session may have expired — refresh the page and try again." };
  }
  if (membership.role !== "owner") {
    return { error: "Only the business owner can import an agent." };
  }

  // Importing an arbitrary agent already built in Retell is functionally
  // the same as custom voice-agent creation (it can carry any custom
  // prompt/voice/behavior) — without this gate a Free/Growth business could
  // bypass createBuilderAgent's plan check entirely by building the agent
  // directly in Retell's own console and "importing" it here instead.
  const gateClient = await createClient();
  const planId = await getBusinessPlanId(gateClient, membership.businessId);
  if (!canCreateCustomVoiceAgent(planId)) {
    const minPlan = minimumPlanFor("customVoiceAgents");
    return {
      error: `Custom voice agents are available on ${getPlan(minPlan).name} and above. Upgrade to import an existing agent.`,
    };
  }

  // Cross-tenant existence check — RLS scopes every ordinary query to this
  // business's own rows, so it can't by itself see whether another business
  // already tracks this retell_agent_id. Reading (never writing) across
  // tenants for exactly this check is why createAdminClient exists; a
  // database-level unique index on retell_agent_id is the belt-and-suspenders
  // version of this same guard (see supabase/migrations/0006_*.sql).
  const admin = createAdminClient();
  const { data: alreadyTracked } = await admin
    .from("retell_agents")
    .select("id")
    .eq("retell_agent_id", retellAgentId)
    .maybeSingle();
  if (alreadyTracked) return { error: "This agent is already connected to a business in Ringly." };

  let agent: Record<string, unknown>;
  try {
    agent = await getAgent(retellAgentId);
  } catch (err) {
    console.error("[importExistingAgent] getAgent failed:", err);
    return { error: "Couldn't find that agent in Retell." };
  }

  const responseEngine = agent.response_engine as { type?: string; llm_id?: string } | undefined;
  if (!responseEngine || responseEngine.type !== "retell-llm" || !responseEngine.llm_id) {
    return { error: "This agent doesn't use a Retell LLM response engine, which Ringly requires." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("retell_agents").insert({
    business_id: membership.businessId,
    retell_agent_id: retellAgentId,
    retell_llm_id: responseEngine.llm_id,
    voice_id: (agent.voice_id as string) ?? null,
    name: (agent.agent_name as string) ?? null,
    status: "active",
    latest_version: (agent.version as number) ?? 0,
    is_published: Boolean(agent.is_published),
    published_version: agent.is_published ? ((agent.version as number) ?? 0) : null,
    assigned_at: new Date().toISOString(),
    config: { kind: "imported" },
  });
  if (error) {
    console.error("[importExistingAgent] insert failed:", error);
    return { error: "Couldn't import this agent. Try again." };
  }

  revalidatePath("/ai-receptionist");
  return undefined;
}
