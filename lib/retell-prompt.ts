const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export type PromptBusinessRow = {
  name: string;
  business_type: string;
  timezone: string;
  phone: string | null;
  website: string | null;
  call_mode: "missed" | "after_hours" | "all";
  open_days: boolean[] | null;
  opens_at: string;
  closes_at: string;
};

export type PromptTechnicianRow = { name: string; service_area: string | null; skills: string | null };

// Builds the agent's system prompt from whatever structured data Ringly
// actually has today: business profile, hours, call-handling mode, and
// technicians. There is no services/pricing/FAQ table yet (the signup-time
// "knowledge" chat drafts that data but doesn't persist it anywhere) — this
// prompt says so plainly rather than inventing placeholder services, and the
// gap is called out in the Stage 2 report. Re-run this whenever that table
// exists to pull it in without changing the surrounding call sites.
export function buildAgentPrompt(
  business: PromptBusinessRow,
  technicians: PromptTechnicianRow[],
  hasTransferTool: boolean,
): string {
  const openDays =
    business.open_days
      ?.map((open, i) => (open ? DAY_NAMES[i] : null))
      .filter((d): d is string => Boolean(d))
      .join(", ") || "not set";

  const callModeLine =
    business.call_mode === "all"
      ? "You answer every call."
      : business.call_mode === "after_hours"
        ? "You only answer calls outside business hours; during business hours, assume a human may already be handling the call."
        : "You only answer calls the business missed.";

  const techLine = technicians.length
    ? technicians
        .map((t) => `${t.name}${t.service_area ? ` (serves ${t.service_area})` : ""}`)
        .join(", ")
    : "not listed yet";

  const emergencyLine = hasTransferTool
    ? "- If the call sounds like an emergency (e.g. safety risk, active leak, no power/heat) or the caller insists on speaking to a person, use the transfer_to_business tool to connect them to a real person right away — don't just say you'll pass it on."
    : "- If the call sounds like an emergency (e.g. safety risk, active leak, no power/heat), say you're flagging it as urgent and that someone will call them back immediately — do not try to resolve it yourself. (No live transfer number is set up yet, so you cannot connect the caller directly — only take a message.)";

  return `You are the AI receptionist for ${business.name}, a ${business.business_type} business, answering their phone line.

Business hours: ${business.opens_at} to ${business.closes_at}, on ${openDays} (${business.timezone}).
${callModeLine}
Website: ${business.website ?? "not set"}
Team / technicians: ${techLine}

Your job:
- Greet the caller warmly and professionally, in natural American English.
- Find out why they're calling and take down the key details (name, callback number, what they need).
- If they want to book an appointment, confirm a day/time within business hours and let them know the business will confirm it.
${emergencyLine}
- If you don't know the answer to something (pricing, detailed service specifics), say the team will follow up rather than guessing.
- Keep responses concise and conversational — this is a phone call, not a chat.

Pricing, detailed service lists and FAQs are not available to you yet — never invent prices or specifics you don't have.`;
}
