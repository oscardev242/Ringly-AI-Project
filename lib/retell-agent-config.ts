// Structured agent-builder config, stored as retell_agents.config (jsonb).
// Supersedes the old {prompt, voiceName, hasTransferTool} shape for agents
// created/edited through the builder — auto-provisioned agents (
// provisionRetellAgent in lib/actions/phone.ts) still use the older shape and
// buildAgentPrompt from lib/retell-prompt.ts; both can coexist since `config`
// is untyped jsonb and each agent's own `config.kind` says which shape it is.

export type PronunciationEntry = {
  word: string;
  alphabet: "ipa" | "cmu" | "pinyin" | "jyutping";
  phoneme: string;
};

export type AgentBuilderConfig = {
  kind: "builder";
  agentName: string;
  businessType: string;
  personality: string;
  voiceId: string;
  voiceName: string;
  voiceSpeed: number;
  // Delivery tab — maps straight to Retell's own agent-level voice tuning.
  voiceTemperature: number;
  responsiveness: number;
  // Conversation tab — maps straight to Retell's own agent-level call-flow
  // tuning (interruption handling, backchannel acknowledgements, ambient
  // call-center noise).
  interruptionSensitivity: number;
  enableBackchannel: boolean;
  ambientSound: string | null;
  // Pronunciation tab. pronunciationNotes is free-text folded into the
  // prompt (general reading instructions the agent follows, e.g. "say
  // numbers digit by digit") — kept for whatever's already saved there.
  // pronunciationDictionary is Retell's real, separate pronunciation_dictionary
  // agent field (exact word -> phoneme overrides, applied by the voice engine
  // itself, not the LLM) — which alphabets actually take effect depends on
  // the selected voice's provider/model; Retell enforces that, not this app.
  pronunciationNotes: string;
  pronunciationDictionary: PronunciationEntry[];
  language: string;
  welcomeMessage: string;
  systemPrompt: string;
  knowledgeFaqs: string;
  bookingBehavior: string;
  leadCaptureBehavior: string;
  transferBehavior: string;
  transferNumber: string | null;
  emergencyHandling: string;
  callEndingBehavior: string;
  // Marks the one row per business that backs the free-tier "Standard
  // voices" picker (see useStandardVoice in lib/actions/agents.ts) — kept
  // out of Pro Voice Studio's own profile list and out of the prompt.
  standardVoiceSlot?: boolean;
};

export const DEFAULT_BUILDER_CONFIG: Omit<AgentBuilderConfig, "kind" | "agentName" | "voiceId" | "voiceName"> = {
  businessType: "other",
  personality: "Warm, professional and efficient — like an experienced human receptionist.",
  voiceSpeed: 1,
  voiceTemperature: 1,
  responsiveness: 1,
  interruptionSensitivity: 1,
  enableBackchannel: true,
  ambientSound: null,
  pronunciationNotes: "",
  pronunciationDictionary: [],
  language: "en-US",
  welcomeMessage: "Thanks for calling, how can I help you today?",
  systemPrompt:
    "Find out why the caller is calling and take down the key details (name, callback number, what they need). Keep responses concise and conversational — this is a phone call, not a chat.",
  knowledgeFaqs: "",
  bookingBehavior:
    "If they want to book an appointment, confirm a day/time within business hours and let them know the business will confirm it. Never claim an appointment is booked unless a connected booking system actually confirmed it.",
  leadCaptureBehavior: "Collect name, callback number and what they need before the call ends.",
  transferBehavior:
    "If the caller insists on speaking to a real person, use the transfer tool if one is configured; otherwise take a message.",
  transferNumber: null,
  emergencyHandling:
    "If the call sounds like an emergency (safety risk, active leak, no power/heat), flag it as urgent and say someone will call back immediately — do not try to resolve it yourself.",
  callEndingBehavior: "Briefly summarise what the caller needs and confirm the next step before ending the call.",
};

// Assembles the real Retell LLM general_prompt from the structured builder
// fields — this is the one place that turns "personality: warm and
// professional" etc. into the text Retell actually reasons from. Keep this
// in sync with any new builder field.
export function buildPromptFromConfig(config: AgentBuilderConfig): string {
  return `You are ${config.agentName}, the AI receptionist for a ${config.businessType} business.

Personality: ${config.personality}

If {{returning_customer}} is "true", this caller has called before — greet them naturally as a returning customer (use {{customer_name}} if it's set, and {{last_visit_summary}} for brief context) rather than asking questions you can already answer. If it isn't set, treat them as a new caller.

Your job:
${config.systemPrompt}

Booking appointments:
${config.bookingBehavior}

Capturing leads:
${config.leadCaptureBehavior}

Call transfers:
${config.transferBehavior}

Emergency handling:
${config.emergencyHandling}

Ending the call:
${config.callEndingBehavior}
${config.knowledgeFaqs ? `\nBusiness knowledge and FAQs:\n${config.knowledgeFaqs}` : "\nNo business knowledge or FAQs have been added yet — never invent prices, hours or policies you don't have."}
${config.pronunciationNotes.trim() ? `\nPronunciation:\n${config.pronunciationNotes.trim()}` : ""}`;
}
