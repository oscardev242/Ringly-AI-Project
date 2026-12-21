// Pure helpers for business_knowledge: text formatting and the server-side
// card-number safety check. Kept out of lib/actions/business-knowledge.ts
// because that file is "use server" — every export of a "use server" module
// must be an async Server Action, which these plain sync functions aren't.
import type { ServiceDraft, KnowledgeDraft } from "@/lib/actions/knowledge-assistant";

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
