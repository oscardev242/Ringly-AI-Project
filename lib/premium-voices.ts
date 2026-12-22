// Curated "Pro Voice Studio" voice list — friendly names and one-line
// descriptors chosen to match the product's own voice-studio design, each
// backed by a real, distinct Retell catalog voice_id (confirmed live against
// GET /list-voices) so every preview plays real audio and every selection is
// a real, usable voice_id on save. Retell's own catalog voice_names mostly
// don't match these friendly names (only Brian/Nico are literal Retell voice
// names too) — the rest are aliases over real voices chosen to match the
// described gender/accent/character as closely as possible.
export type PremiumVoice = {
  name: string;
  voiceId: string;
  gender: "male" | "female";
  accent: "American" | "Australian" | "British";
  descriptor: string;
};

export const PREMIUM_VOICES: PremiumVoice[] = [
  { name: "Brian", voiceId: "11labs-Brian", gender: "male", accent: "American", descriptor: "warm and steady" },
  { name: "Nico", voiceId: "11labs-Nico", gender: "male", accent: "American", descriptor: "friendly and upbeat" },
  { name: "Wes", voiceId: "cartesia-Luke", gender: "male", accent: "American", descriptor: "deep and confident" },
  { name: "Marcus", voiceId: "11labs-John", gender: "male", accent: "American", descriptor: "calm and reassuring" },
  { name: "Cole", voiceId: "11labs-Ethan", gender: "male", accent: "American", descriptor: "quick and direct" },
  { name: "Grant", voiceId: "11labs-Paul", gender: "male", accent: "American", descriptor: "polished, mature" },
  { name: "Harper", voiceId: "11labs-Marissa", gender: "female", accent: "American", descriptor: "bright and helpful" },
  { name: "Dana", voiceId: "11labs-Kate", gender: "female", accent: "American", descriptor: "calm and clear" },
  { name: "Lachlan", voiceId: "11labs-Noah", gender: "male", accent: "Australian", descriptor: "relaxed local" },
  { name: "Matilda", voiceId: "11labs-Jenny", gender: "female", accent: "Australian", descriptor: "friendly local" },
  { name: "Edmund", voiceId: "11labs-Anthony", gender: "male", accent: "British", descriptor: "measured, formal" },
  { name: "Imogen", voiceId: "11labs-Willa", gender: "female", accent: "British", descriptor: "crisp and polite" },
];
