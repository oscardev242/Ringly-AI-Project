// Curated display copy for every voice shown in the AI Receptionist's
// Standard voices and Pro Voice Studio lists — a one-word tag, a one-line
// description and a "best for" chip, keyed by Retell voice_id. Gender comes
// from Retell's own API data and is never overridden here. Age range is
// curated copy (Retell's own `age` field is a coarse Young/Middle Aged/Old
// category) and is left undefined for a voice where Retell returns no age at
// all, rather than inventing one.
export type VoiceCopy = {
  tag: string;
  tagColor: "blue" | "orange" | "green" | "purple";
  description: string;
  bestFor: string;
  ageRange?: string;
};

export const VOICE_COPY: Record<string, VoiceCopy> = {
  // Standard voices
  "11labs-Anthony": {
    tag: "Calm",
    tagColor: "blue",
    description: "Steady and unhurried. Sounds like an experienced office manager who has heard it all.",
    bestFor: "Best for emergency calls",
    ageRange: "40s to 50s",
  },
  "11labs-Nico": {
    tag: "Friendly",
    tagColor: "orange",
    description: "Upbeat and easygoing, with a relaxed, conversational pace.",
    bestFor: "Best for bookings and quotes",
    ageRange: "40s",
  },
  "11labs-Paul": {
    tag: "Reassuring",
    tagColor: "green",
    description: "Warm and patient. Takes his time so callers never feel rushed.",
    bestFor: "Best for older customers",
    ageRange: "60s",
  },
  "cartesia-Anna": {
    tag: "Clear",
    tagColor: "purple",
    description: "Bright and crisp. Gets to the point without sounding short.",
    bestFor: "Best for busy lines",
    ageRange: "20s to 30s",
  },
  "cartesia-Jenny": {
    tag: "Friendly",
    tagColor: "orange",
    description: "Easygoing and genuine, putting callers at ease from the first hello.",
    bestFor: "Best for new customers",
    ageRange: "20s to 30s",
  },
  "openai-Pearl": {
    tag: "Polished",
    tagColor: "purple",
    description: "Smooth and professional, suited to a business that wants a polished first impression.",
    bestFor: "Best for professional services",
  },
  "openai-Quartz": {
    tag: "Steady",
    tagColor: "blue",
    description: "Even-toned and composed, a safe choice for calls that need a measured manner.",
    bestFor: "Best for technical questions",
  },
  "openai-Ripple": {
    tag: "Upbeat",
    tagColor: "orange",
    description: "Energetic and conversational, great for fast-moving enquiries.",
    bestFor: "Best for busy lines",
  },

  // Pro Voice Studio
  "11labs-Noah": {
    tag: "Relaxed",
    tagColor: "blue",
    description: "Laid-back and approachable, with a genuine local feel callers trust immediately.",
    bestFor: "Best for everyday enquiries",
    ageRange: "40s to 50s",
  },
  "11labs-Jenny": {
    tag: "Friendly",
    tagColor: "orange",
    description: "Warm, upbeat and easy to talk to — a welcoming first impression for any caller.",
    bestFor: "Best for new customers",
    ageRange: "20s to 30s",
  },
  "11labs-Brian": {
    tag: "Steady",
    tagColor: "blue",
    description: "Dependable and even-toned, projecting quiet confidence on every call.",
    bestFor: "Best for technical questions",
    ageRange: "20s to 30s",
  },
  "cartesia-Luke": {
    tag: "Confident",
    tagColor: "purple",
    description: "A deep, assured voice that sounds authoritative without being stiff.",
    bestFor: "Best for high-value jobs",
    ageRange: "60s to 70s",
  },
  "11labs-John": {
    tag: "Calm",
    tagColor: "blue",
    description: "Measured and composed, keeping callers at ease even when they're stressed.",
    bestFor: "Best for emergency calls",
    ageRange: "40s to 50s",
  },
  "11labs-Ethan": {
    tag: "Direct",
    tagColor: "green",
    description: "Efficient and to the point, moving callers through bookings quickly.",
    bestFor: "Best for busy lines",
    ageRange: "20s to 30s",
  },
  "11labs-Marissa": {
    tag: "Bright",
    tagColor: "orange",
    description: "Energetic and solutions-focused, the kind of voice that makes callers feel looked after.",
    bestFor: "Best for bookings and quotes",
    ageRange: "40s to 50s",
  },
  "11labs-Kate": {
    tag: "Clear",
    tagColor: "purple",
    description: "Crisp and articulate, never leaving a caller unsure of what was said.",
    bestFor: "Best for detailed instructions",
    ageRange: "40s to 50s",
  },
  "11labs-Willa": {
    tag: "Polite",
    tagColor: "green",
    description: "Softly spoken and courteous, ideal for a business that leads with good manners.",
    bestFor: "Best for older customers",
    ageRange: "40s to 50s",
  },
};

const FALLBACK_COPY: VoiceCopy = {
  tag: "Clear",
  tagColor: "purple",
  description: "A clear, professional voice for your AI receptionist.",
  bestFor: "Best for everyday enquiries",
};

export function getVoiceCopy(voiceId: string): VoiceCopy {
  return VOICE_COPY[voiceId] ?? FALLBACK_COPY;
}
