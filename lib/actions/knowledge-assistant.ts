"use server";

import { getCurrentMembership } from "@/lib/current-business";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AskResult = { reply: string } | { error: string };

export type ServiceDraft = { name: string; from: string; to: string };
export type FaqDraft = { question: string; answer: string };

export type KnowledgeDraft = {
  businessType: string;
  whatYouDo: string;
  address: string;
  suburb: string;
  howToFind: string;
  areas: string;
  services: ServiceDraft[];
  policies: {
    booking: string;
    payment: string;
    newCustomers: string;
    refunds: string;
  };
  faqs: FaqDraft[];
};

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";
const MAX_MESSAGE_LENGTH = 1000;
const MAX_HISTORY_TURNS = 10;

function priceLine(s: ServiceDraft): string {
  const from = s.from.trim();
  const to = s.to.trim();
  if (!from && !to) return `${s.name}: priced on request`;
  if (from === "0" && !to) return `${s.name}: free`;
  if (from && to && from !== to) return `${s.name}: $${from} to $${to}`;
  return `${s.name}: $${from || to}`;
}

export type NoteDraft = { title: string; body: string };

function notesToText(notes: NoteDraft[]): string {
  if (!notes.length) return "";
  const lines = ["", "Additional notes (custom business knowledge):"];
  for (const n of notes) lines.push(`- ${n.body}`);
  return lines.join("\n");
}

function draftToText(draft: KnowledgeDraft): string {
  const lines: string[] = [];

  lines.push(`Type of business: ${draft.businessType || "not set"}`);
  lines.push(`What they do: ${draft.whatYouDo || "not set"}`);
  lines.push(`Address: ${draft.address || "not set"}`);
  if (!draft.address && draft.suburb) {
    lines.push(`Suburb or area (no full address given): ${draft.suburb}`);
  } else if (draft.suburb) {
    lines.push(`Suburb or area: ${draft.suburb}`);
  }
  lines.push(`How to find them: ${draft.howToFind || "not set"}`);
  if (draft.areas.trim()) lines.push(`Areas they travel to: ${draft.areas}`);

  lines.push("");
  lines.push("Services and prices:");
  const realServices = draft.services.filter((s) => s.name.trim());
  if (realServices.length) {
    for (const s of realServices) lines.push(`- ${priceLine(s)}`);
  } else {
    lines.push("- none entered yet");
  }

  lines.push("");
  lines.push("Policies:");
  const { booking, payment, newCustomers, refunds } = draft.policies;
  lines.push(`- Booking, cancelling and moving: ${booking || "not set"}`);
  lines.push(`- Payment and deposits: ${payment || "not set"}`);
  lines.push(`- New customers: ${newCustomers || "not set"}`);
  lines.push(`- Refunds and guarantees: ${refunds || "not set"}`);

  lines.push("");
  lines.push("Common questions already answered:");
  const realFaqs = draft.faqs.filter((f) => f.question.trim());
  if (realFaqs.length) {
    for (const f of realFaqs) lines.push(`- Q: ${f.question}\n  A: ${f.answer || "not answered yet"}`);
  } else {
    lines.push("- none entered yet");
  }

  return lines.join("\n");
}

// Read-only test tool for the Business knowledge page's draft form. Takes
// only what the client already has on screen — nothing is read from or
// written to the database, since there's no knowledge-base table yet.
export async function askFromDraftKnowledge(
  draft: KnowledgeDraft,
  history: ChatMessage[],
  question: string,
  notes: NoteDraft[] = [],
): Promise<AskResult> {
  const membership = await getCurrentMembership();
  if (!membership) return { error: "Not signed in." };

  const trimmed = question.trim();
  if (!trimmed) return { error: "Ask a question first." };
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return { error: "That question is a bit long — try shortening it." };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      error:
        "This isn't configured yet — OPENAI_API_KEY is missing from the server environment.",
    };
  }

  const systemPrompt = `You are Ringly, answering a caller for ${membership.businessName} by phone or chat. Answer ONLY using the BUSINESS KNOWLEDGE below — this is exactly what the owner has entered on their "Business knowledge" page so far, whether or not they've saved it. Never invent a price, policy, service, or fact that isn't here. If something isn't covered, say plainly that you don't have that information and the caller should ask the business directly — don't guess. Keep answers short and conversational, the way a receptionist would speak.

BUSINESS KNOWLEDGE:
${draftToText(draft)}${notesToText(notes)}`;

  const messages = [
    { role: "system" as const, content: systemPrompt },
    ...history.slice(-MAX_HISTORY_TURNS * 2),
    { role: "user" as const, content: trimmed },
  ];

  try {
    const res = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0.3,
        max_tokens: 400,
      }),
    });

    if (!res.ok) {
      if (res.status === 401) {
        return { error: "This is misconfigured (invalid API key)." };
      }
      if (res.status === 429) {
        return { error: "Busy right now — try again shortly." };
      }
      return { error: "Couldn't get a response. Please try again." };
    }

    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) return { error: "Couldn't get a response. Please try again." };
    return { reply };
  } catch {
    return { error: "Couldn't reach the assistant. Check your connection and try again." };
  }
}
