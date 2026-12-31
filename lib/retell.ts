import "server-only";
import crypto from "node:crypto";

const BASE_URL = "https://api.retellai.com";

function apiKey(): string {
  const key = process.env.RETELL_API_KEY;
  if (!key) throw new Error("RETELL_API_KEY is not set");
  return key;
}

// Lets callers distinguish "your key is wrong/expired" and "you're being
// rate-limited" from a generic failure, instead of pattern-matching a message
// string — e.g. the connection-status UI shows a specific "reconnect" prompt
// only for isAuthError, and a retry-later notice only for isRateLimited.
export class RetellApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(method: string, path: string, status: number, body: string) {
    super(`Retell ${method} ${path} failed: ${status} ${body}`);
    this.name = "RetellApiError";
    this.status = status;
    this.body = body;
  }

  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403;
  }

  get isRateLimited(): boolean {
    return this.status === 429;
  }
}

async function retellFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch (err) {
    // Network failure (DNS, timeout, Retell unreachable) — not an API error
    // response, so there's no status/body to attach.
    throw new Error(`Retell ${method} ${path} failed: network error (${err instanceof Error ? err.message : err})`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new RetellApiError(method, path, res.status, body);
  }
  // Some endpoints (e.g. publish-agent-version) return 200 with an empty
  // body, not 204 — res.json() throws SyntaxError on empty input, which a
  // caller's try/catch would otherwise misreport as "the request failed"
  // even though it succeeded. Read as text first and only parse if non-empty.
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

// A transfer_call tool is only meaningful on real phone calls — Retell's own
// docs say it has no effect on a web call — but it's still attached during
// provisioning (not only when a Twilio number exists) so the agent's
// capability doesn't depend on telephony state, matching "build the
// complete production architecture wherever possible."
export type TransferCallTool = {
  type: "transfer_call";
  name: "transfer_to_business";
  description: string;
  transfer_destination: { type: "predefined"; number: string };
  transfer_option: { type: "cold_transfer" };
};

export function transferCallTool(destinationNumber: string): TransferCallTool {
  return {
    type: "transfer_call",
    name: "transfer_to_business",
    description:
      "Use this to transfer the caller to a real person at the business — for emergencies, or anything the caller insists on discussing with a human.",
    transfer_destination: { type: "predefined", number: destinationNumber },
    transfer_option: { type: "cold_transfer" },
  };
}

// A webhook-backed custom function (docs.retellai.com/build/single-multi-prompt/custom-function)
// — Retell's schema name for this general_tools entry is "CustomTool", with
// type: "custom" (not "custom_function", which is a different, conversation-
// flow-only shape confirmed against Retell's own OpenAPI spec).
export type CustomTool = {
  type: "custom";
  name: string;
  description: string;
  url: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  parameters?: Record<string, unknown>;
  timeout_ms?: number;
  speak_during_execution?: boolean;
  speak_after_execution?: boolean;
  execution_message_description?: string;
};

// The AI receptionist's one real-world action: confirm a job booking live
// on a call. Always attached during provisioning, same reasoning as
// transferCallTool above — if a business hasn't connected a calendar yet,
// the webhook just tells the agent to take a message instead of booking, so
// the tool's presence doesn't depend on that being set up first.
export function bookAppointmentTool(webhookUrl: string): CustomTool {
  return {
    type: "custom",
    name: "book_appointment",
    description:
      "Call this once the caller has agreed on a specific day and time for a job, and you have their name, a callback phone number, the job/service they need, and the address it's at. Only call this after confirming all of that out loud with the caller — don't call it on a guess. If the slot turns out to be unavailable, tell the caller and ask for another time.",
    url: webhookUrl,
    method: "POST",
    parameters: {
      type: "object",
      required: ["customer_name", "customer_phone", "service", "location", "date", "time"],
      properties: {
        customer_name: { type: "string", description: "The caller's full name." },
        customer_phone: {
          type: "string",
          description: "A callback phone number for the caller, e.g. +1 555 123 4567.",
        },
        customer_email: {
          type: "string",
          description: "The caller's email address, only if they gave one.",
        },
        service: {
          type: "string",
          description: "The job or service requested, in a few words, e.g. 'leaking kitchen faucet'.",
        },
        location: {
          type: "string",
          description: "The street address where the job will take place.",
        },
        date: {
          type: "string",
          description: "The agreed appointment date, in the business's own timezone, as YYYY-MM-DD.",
        },
        time: {
          type: "string",
          description: "The agreed appointment start time, in the business's own timezone, as 24-hour HH:MM.",
        },
        duration_minutes: {
          type: "number",
          description: "How long the job should take, in minutes. Default to 60 if not discussed.",
        },
      },
    },
    speak_during_execution: true,
    execution_message_description: "A short, natural line letting the caller know you're booking it in now.",
    speak_after_execution: true,
    timeout_ms: 15000,
  };
}

// A second, lighter real-world action alongside book_appointment: save a
// caller's name/email to the Customer Base the moment the AI learns them,
// independent of whether they ever book a job. Without this, a caller who
// just asks a question or leaves a message only ever shows up as a bare
// phone number — this is what lets the AI fill in who that number actually
// belongs to. Always attached during provisioning, same reasoning as
// bookAppointmentTool above.
export function saveCallerDetailsTool(webhookUrl: string): CustomTool {
  return {
    type: "custom",
    name: "save_caller_details",
    description:
      "Call this as soon as you learn the caller's name or email address during the call — don't wait until the end of the call, and don't wait for them to book anything. Call it again later in the same call if you learn the other field. Silent — don't mention it to the caller.",
    url: webhookUrl,
    method: "POST",
    parameters: {
      type: "object",
      properties: {
        customer_name: { type: "string", description: "The caller's full name, if they've given it." },
        customer_email: { type: "string", description: "The caller's email address, if they've given it." },
      },
    },
    speak_during_execution: false,
    speak_after_execution: false,
    timeout_ms: 8000,
  };
}

// A third real-world action alongside book_appointment and
// save_caller_details: price a job on the call using the business's own
// configured service prices (Business Knowledge), rather than booking
// anything. Always attached during provisioning, same reasoning as the
// other two tools — if the business hasn't turned on automatic quoting (or
// its plan doesn't include it), the webhook itself tells the agent to take
// a message instead, so the tool's presence doesn't depend on that being
// enabled first.
export function requestQuoteTool(webhookUrl: string): CustomTool {
  return {
    type: "custom",
    name: "request_quote",
    description:
      "Call this when the caller asks how much a job would cost, before offering to book anything. Ask what the job is, a brief description of it, and the address if it's relevant to price — then call this. If it can't give a firm number, let the caller know someone will follow up with a price instead.",
    url: webhookUrl,
    method: "POST",
    parameters: {
      type: "object",
      required: ["service", "job_description"],
      properties: {
        customer_name: { type: "string", description: "The caller's full name, if they've given it." },
        customer_phone: {
          type: "string",
          description: "A callback phone number for the caller, if different from their caller ID.",
        },
        customer_email: {
          type: "string",
          description: "The caller's email address, only if they gave one.",
        },
        service: {
          type: "string",
          description: "The job or service they want priced, in a few words, e.g. 'drain cleaning'.",
        },
        job_description: {
          type: "string",
          description: "A short description of the job as the caller described it.",
        },
        location: {
          type: "string",
          description: "The address the job would be at, if the caller gave one.",
        },
      },
    },
    speak_during_execution: true,
    execution_message_description: "A short, natural line letting the caller know you're working out a price.",
    speak_after_execution: true,
    timeout_ms: 15000,
  };
}

export type CreateLlmInput = {
  generalPrompt: string;
  beginMessage: string;
  generalTools?: (TransferCallTool | CustomTool)[];
};

export type RetellLlm = { llm_id: string };

export async function createRetellLlm(input: CreateLlmInput): Promise<RetellLlm> {
  return retellFetch<RetellLlm>("/create-retell-llm", {
    method: "POST",
    body: JSON.stringify({
      general_prompt: input.generalPrompt,
      begin_message: input.beginMessage,
      start_speaker: "agent",
      model_config: { type: "cascading", primary: { model: "gpt-4.1" } },
      general_tools: input.generalTools ?? [],
    }),
  });
}

export async function updateRetellLlm(
  llmId: string,
  input: Partial<CreateLlmInput>,
): Promise<RetellLlm> {
  const body: Record<string, unknown> = {};
  if (input.generalPrompt !== undefined) body.general_prompt = input.generalPrompt;
  if (input.beginMessage !== undefined) body.begin_message = input.beginMessage;
  if (input.generalTools !== undefined) body.general_tools = input.generalTools;
  return retellFetch<RetellLlm>(`/update-retell-llm/${llmId}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function deleteRetellLlm(llmId: string): Promise<void> {
  await retellFetch(`/delete-retell-llm/${llmId}`, { method: "DELETE" });
}

// Retell's post-call-analysis field schema (docs.retellai.com/features/
// post-call-analysis) — set on the agent, not the LLM. Each completed call
// already gets a post-call analysis pass by default (that's where
// call_summary/call_successful, already consumed by the webhook, come
// from); this only adds named fields to that same existing pass, not a new
// billable feature.
export type PostCallAnalysisField = {
  type: "string" | "boolean" | "number" | "enum";
  name: string;
  description: string;
  examples?: string[];
  choices?: string[];
};

// Retell's real pronunciation_dictionary field (docs.retellai.com/build/
// add-pronunciation) — lives on the agent, not the LLM. Which alphabets a
// given voice actually applies at runtime depends on its provider/model
// (e.g. Cartesia: ipa only; most ElevenLabs multilingual models: none);
// Retell itself is the source of truth for that, so this isn't validated
// client-side beyond "no duplicate words" — an unsupported alphabet is
// surfaced as whatever error Retell returns, not silently dropped.
export type PronunciationEntry = {
  word: string;
  alphabet: "ipa" | "cmu" | "pinyin" | "jyutping";
  phoneme: string;
};

export type CreateAgentInput = {
  agentName: string;
  llmId: string;
  voiceId: string;
  voiceSpeed?: number;
  voiceTemperature?: number;
  responsiveness?: number;
  interruptionSensitivity?: number;
  enableBackchannel?: boolean;
  ambientSound?: string | null;
  language?: string;
  webhookUrl: string;
  postCallAnalysisData?: PostCallAnalysisField[];
  pronunciationDictionary?: PronunciationEntry[] | null;
};

export type RetellAgent = { agent_id: string };

// US-only, professional-sounding voices by default — matches the "natural,
// professional American English voices" requirement. voice_id is still a
// parameter (not hardcoded) so a business can pick a different one later.
export async function createAgent(input: CreateAgentInput): Promise<RetellAgent> {
  return retellFetch<RetellAgent>("/create-agent", {
    method: "POST",
    body: JSON.stringify({
      agent_name: input.agentName,
      response_engine: { type: "retell-llm", llm_id: input.llmId },
      voice_id: input.voiceId,
      voice_speed: input.voiceSpeed ?? 1,
      voice_temperature: input.voiceTemperature ?? 1,
      responsiveness: input.responsiveness ?? 1,
      interruption_sensitivity: input.interruptionSensitivity ?? 1,
      enable_backchannel: input.enableBackchannel ?? true,
      ...(input.ambientSound ? { ambient_sound: input.ambientSound } : {}),
      language: input.language ?? "en-US",
      webhook_url: input.webhookUrl,
      post_call_analysis_data: input.postCallAnalysisData ?? [],
      ...(input.pronunciationDictionary?.length
        ? { pronunciation_dictionary: input.pronunciationDictionary }
        : {}),
    }),
  });
}

export type UpdateAgentInput = {
  agentName?: string;
  voiceId?: string;
  voiceSpeed?: number;
  voiceTemperature?: number;
  responsiveness?: number;
  interruptionSensitivity?: number;
  enableBackchannel?: boolean;
  ambientSound?: string | null;
  language?: string;
  postCallAnalysisData?: PostCallAnalysisField[];
  pronunciationDictionary?: PronunciationEntry[] | null;
};

export async function updateAgent(agentId: string, input: UpdateAgentInput): Promise<RetellAgent> {
  const body: Record<string, unknown> = {};
  if (input.agentName !== undefined) body.agent_name = input.agentName;
  if (input.voiceId !== undefined) body.voice_id = input.voiceId;
  if (input.voiceSpeed !== undefined) body.voice_speed = input.voiceSpeed;
  if (input.voiceTemperature !== undefined) body.voice_temperature = input.voiceTemperature;
  if (input.responsiveness !== undefined) body.responsiveness = input.responsiveness;
  if (input.interruptionSensitivity !== undefined) body.interruption_sensitivity = input.interruptionSensitivity;
  if (input.enableBackchannel !== undefined) body.enable_backchannel = input.enableBackchannel;
  if (input.ambientSound !== undefined) body.ambient_sound = input.ambientSound;
  if (input.language !== undefined) body.language = input.language;
  if (input.postCallAnalysisData !== undefined) body.post_call_analysis_data = input.postCallAnalysisData;
  // undefined = leave alone; null or [] both clear it (Retell: set to null to remove).
  if (input.pronunciationDictionary !== undefined) {
    body.pronunciation_dictionary = input.pronunciationDictionary?.length ? input.pronunciationDictionary : null;
  }
  return retellFetch<RetellAgent>(`/update-agent/${agentId}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function deleteAgent(agentId: string): Promise<void> {
  await retellFetch(`/delete-agent/${agentId}`, { method: "DELETE" });
}

export async function getAgent(agentId: string): Promise<Record<string, unknown>> {
  return retellFetch(`/get-agent/${agentId}`);
}

// --- Agent library / versioning -------------------------------------------
// The legacy GET /list-agents and GET /list-retell-llms endpoints are
// deprecated (confirmed live against our account: GET /list-agents now
// returns a "Legacy agent list endpoints" error). These v2 equivalents are
// the real, current replacements — see
// docs.retellai.com/api-references/list-agents and list-retell-llms.

// Shape confirmed live against POST /v2/list-agents — looser than the full
// AgentResponse (create/update/get-agent return more fields than the list
// summary does).
export type AgentSummary = {
  agent_id: string;
  agent_name?: string;
  is_suspended?: boolean;
  channel?: "voice" | "chat";
  voice_id?: string;
  voice_name?: string;
  voice_avatar_url?: string;
  response_engine_type?: string;
  is_multi_prompt?: boolean;
  latest_published_version?: number;
  user_modified_timestamp?: number;
  tags?: Record<string, unknown>;
};

export type ListAgentsFilter = {
  channel?: "voice" | "chat";
  query?: string;
  isTransferAgent?: boolean;
};

// POST, not GET — Retell's v2 list endpoints take filters in the body.
// Returns every page by default (small account sizes here; no pagination UI
// is built, so following has_more automatically is simpler than exposing a
// cursor nobody currently needs).
export async function listAgentsV2(filter?: ListAgentsFilter): Promise<AgentSummary[]> {
  const filterCriteria: Record<string, unknown> = {};
  if (filter?.channel) filterCriteria.channel = { type: "string", op: "eq", value: filter.channel };
  if (filter?.query) filterCriteria.query = filter.query;
  if (filter?.isTransferAgent !== undefined) filterCriteria.is_transfer_agent = filter.isTransferAgent;

  const items: AgentSummary[] = [];
  let paginationKey: string | undefined;
  for (;;) {
    const params = new URLSearchParams({ limit: "1000" });
    if (paginationKey) params.set("pagination_key", paginationKey);
    const page = await retellFetch<{ items: AgentSummary[]; has_more: boolean; pagination_key?: string }>(
      `/v2/list-agents?${params.toString()}`,
      {
        method: "POST",
        body: JSON.stringify(Object.keys(filterCriteria).length ? { filter_criteria: filterCriteria } : {}),
      },
    );
    items.push(...page.items);
    if (!page.has_more || !page.pagination_key) break;
    paginationKey = page.pagination_key;
  }
  return items;
}

export type RetellLlmSummary = { llm_id: string; version?: number; is_published?: boolean };

export async function listRetellLlmsV2(): Promise<RetellLlmSummary[]> {
  const items: RetellLlmSummary[] = [];
  let paginationKey: string | undefined;
  for (;;) {
    const params = new URLSearchParams({ limit: "1000" });
    if (paginationKey) params.set("pagination_key", paginationKey);
    const page = await retellFetch<{ items: RetellLlmSummary[]; has_more: boolean; pagination_key?: string }>(
      `/v2/list-retell-llms?${params.toString()}`,
    );
    items.push(...page.items);
    if (!page.has_more || !page.pagination_key) break;
    paginationKey = page.pagination_key;
  }
  return items;
}

export type AgentVersionSummary = {
  version: number;
  is_published: boolean;
  last_modification_timestamp: number;
  version_title?: string;
  version_description?: string;
  base_version?: number;
};

export async function listAgentVersions(agentId: string): Promise<AgentVersionSummary[]> {
  const items: AgentVersionSummary[] = [];
  let paginationKey: string | undefined;
  for (;;) {
    const params = new URLSearchParams({ limit: "1000" });
    if (paginationKey) params.set("pagination_key", paginationKey);
    const page = await retellFetch<{
      items: AgentVersionSummary[];
      has_more: boolean;
      pagination_key?: string;
    }>(`/list-agent-versions/${agentId}?${params.toString()}`);
    items.push(...page.items);
    if (!page.has_more || !page.pagination_key) break;
    paginationKey = page.pagination_key;
  }
  return items;
}

// Publishes a draft version in place (immutable afterward); per Retell's
// docs this also publishes its attached Retell LLM/conversation-flow version
// in the same call. The older POST /publish-agent/{id} path is deprecated —
// this is the current replacement (docs.retellai.com/api-references/
// publish-agent, operationId publishAgentVersion).
export async function publishAgentVersion(
  agentId: string,
  version: number,
  opts?: { versionTitle?: string; versionDescription?: string },
): Promise<void> {
  await retellFetch(`/publish-agent-version/${agentId}`, {
    method: "POST",
    body: JSON.stringify({
      version,
      ...(opts?.versionTitle ? { version_title: opts.versionTitle } : {}),
      ...(opts?.versionDescription ? { version_description: opts.versionDescription } : {}),
    }),
  });
}

// Creates a new editable draft from a published version — required before
// any further update-agent/update-retell-llm call once the latest version has
// been published (update-agent on a published version fails with 422
// "Cannot update published agent other than version title"). Verified live
// against a disposable throwaway test agent (created, published,
// create-agent-version'd, updated, then deleted) — the body key is
// `base_version`, not `version` (a 400 on the first attempt caught this).
// Also confirmed: creating a new agent version bumps the attached Retell
// LLM's version too, so both move together.
export async function createAgentVersion(agentId: string, baseVersion: number): Promise<AgentSummary> {
  return retellFetch<AgentSummary>(`/create-agent-version/${agentId}`, {
    method: "POST",
    body: JSON.stringify({ base_version: baseVersion }),
  });
}

export type RegisterPhoneCallInput = {
  agentId: string;
  fromNumber: string;
  toNumber: string;
  direction: "inbound" | "outbound";
  // Per-call values for {{variable}} placeholders in the prompt/tools —
  // used to tell the agent the business's current local date/time and
  // timezone fresh at call time (computed when the call starts, not baked
  // into the agent at provisioning time, which would go stale immediately).
  retellLlmDynamicVariables?: Record<string, string>;
};

// agent_version is the version Retell actually resolved for this call (confirmed
// live: with no agent_version in the request, an empty/unassigned "prod" tag
// resolves to the agent's latest version, published or not — not a stale
// pinned one) — logged by the caller so a real call's version is visible
// without a separate get-call lookup.
export type RegisteredCall = { call_id: string; call_status: string; agent_version?: number };

// Tells Retell a call is about to arrive before Twilio dials the SIP leg —
// see docs.retellai.com/deploy/custom-telephony for why this two-step
// (register, then <Dial><Sip>) is required for a number we host ourselves
// rather than one purchased through Retell.
export async function registerPhoneCall(input: RegisterPhoneCallInput): Promise<RegisteredCall> {
  return retellFetch<RegisteredCall>("/v2/register-phone-call", {
    method: "POST",
    body: JSON.stringify({
      agent_id: input.agentId,
      from_number: input.fromNumber,
      to_number: input.toNumber,
      direction: input.direction,
      ...(input.retellLlmDynamicVariables
        ? { retell_llm_dynamic_variables: input.retellLlmDynamicVariables }
        : {}),
    }),
  });
}

export type WebCall = {
  call_id: string;
  access_token: string;
  expires_at: number;
};

// Lets the business owner actually talk to their configured agent — real
// conversation, real Retell usage — with zero Twilio involvement. This is
// the one full end-to-end test of "does the AI receptionist sound right and
// handle emergencies/transfers correctly" that's possible while Twilio stays
// on Trial. The browser side uses Retell's own retell-client-js-sdk with
// this call's access_token; transfer_call has no effect here (Retell's own
// docs: phone calls only) but everything else about the agent's behavior —
// greeting, knowledge, escalation language — is the real thing.
export async function createWebCall(
  agentId: string,
  retellLlmDynamicVariables?: Record<string, string>,
): Promise<WebCall> {
  return retellFetch<WebCall>("/v3/create-web-call", {
    method: "POST",
    body: JSON.stringify({
      agent_id: agentId,
      ...(retellLlmDynamicVariables ? { retell_llm_dynamic_variables: retellLlmDynamicVariables } : {}),
    }),
  });
}

// Field set per docs.retellai.com/api-references/list-voices — no
// server-side filter exists on this endpoint (accent/gender/language are
// filtered client-side, same as before).
export type RetellVoice = {
  voice_id: string;
  voice_name: string;
  provider: "elevenlabs" | "openai" | "cartesia" | "minimax" | "fish_audio" | "inworld" | "platform" | "xai";
  gender: "male" | "female" | "neutral";
  accent?: string;
  age?: string;
  avatar_url?: string;
  preview_audio_url?: string;
};

export async function listVoices(): Promise<RetellVoice[]> {
  return retellFetch<RetellVoice[]>("/list-voices");
}

// A lightweight, read-only probe for the connection-status UI — distinguishes
// "no/invalid key" (isAuthError) from "Retell is rate-limiting us"
// (isRateLimited) from a genuine outage, without mutating anything.
export async function validateRetellConnection(): Promise<
  { ok: true; voiceCount: number } | { ok: false; error: string; isAuthError: boolean; isRateLimited: boolean }
> {
  try {
    const voices = await listVoices();
    return { ok: true, voiceCount: voices.length };
  } catch (err) {
    if (err instanceof RetellApiError) {
      return {
        ok: false,
        error: err.isAuthError
          ? "Retell rejected this API key."
          : err.isRateLimited
            ? "Retell is rate-limiting requests right now."
            : `Retell returned an error (${err.status}).`,
        isAuthError: err.isAuthError,
        isRateLimited: err.isRateLimited,
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Couldn't reach Retell.",
      isAuthError: false,
      isRateLimited: false,
    };
  }
}

// Retell signs every webhook request with HMAC-SHA256, keyed with the API
// key, over the raw request body with the header's timestamp appended — see
// docs.retellai.com/features/secure-webhook. Header format is
// "v={timestamp_ms},d={hex_digest}". Never trust a Retell webhook body
// without this passing first, and reject anything older than 5 minutes to
// block replay.
export function isValidRetellSignature(signatureHeader: string | null, rawBody: string): boolean {
  if (!signatureHeader) return false;
  const match = signatureHeader.match(/^v=(\d+),d=([0-9a-f]+)$/);
  if (!match) return false;
  const [, timestampStr, digestHex] = match;
  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", apiKey())
    .update(rawBody + timestampStr, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(digestHex);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
