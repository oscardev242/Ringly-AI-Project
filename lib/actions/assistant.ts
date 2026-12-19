"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { RINGLY_PLATFORM_KNOWLEDGE } from "@/lib/ringly-knowledge";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AskRinglyResult = { reply: string } | { error: string };

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";
const MAX_MESSAGE_LENGTH = 1000;
const MAX_HISTORY_TURNS = 10;
const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// Read-only: uses the session-scoped (RLS-respecting) client and only ever
// queries rows for the caller's own business. No writes, no admin client.
export async function askRingly(
  history: ChatMessage[],
  question: string,
): Promise<AskRinglyResult> {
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
        "Ringly's assistant isn't configured yet — OPENAI_API_KEY is missing from the server environment.",
    };
  }

  const supabase = await createClient();

  const [{ data: business }, { data: members }, { data: technicians }] =
    await Promise.all([
      supabase
        .from("businesses")
        .select(
          "name, business_type, timezone, phone, website, call_mode, open_days, opens_at, closes_at",
        )
        .eq("id", membership.businessId)
        .maybeSingle(),
      supabase
        .from("business_members")
        .select("role, status, invited_email")
        .eq("business_id", membership.businessId),
      supabase
        .from("technicians")
        .select("name, service_area, skills")
        .eq("business_id", membership.businessId),
    ]);

  const openDays =
    (business?.open_days as boolean[] | null)
      ?.map((open, i) => (open ? DAY_NAMES[i] : null))
      .filter((d): d is string => Boolean(d))
      .join(", ") || "not set";

  const context = `Business name: ${business?.name ?? "unknown"}
Business type: ${business?.business_type ?? "unknown"}
Timezone: ${business?.timezone ?? "unknown"}
Phone: ${business?.phone ?? "not set"}
Website: ${business?.website ?? "not set"}
Call handling mode: ${business?.call_mode ?? "unknown"}
Open days: ${openDays}
Hours: ${business?.opens_at ?? "unknown"} to ${business?.closes_at ?? "unknown"}
Team members (${members?.length ?? 0}): ${
    members
      ?.map((m) => `${m.invited_email ?? "member"} (${m.role}, ${m.status})`)
      .join("; ") || "none yet"
  }
Technicians (${technicians?.length ?? 0}): ${
    technicians
      ?.map((t) => `${t.name}${t.service_area ? ` — ${t.service_area}` : ""}`)
      .join("; ") || "none yet"
  }

Data NOT available in this system yet: call history, customer/contact records,
appointments or bookings, AI receptionist greeting/tone/voice configuration,
billing and invoices, analytics. These features haven't been built yet.`;

  const systemPrompt = `You are Ask Ringly, the assistant built into the Ringly dashboard. You answer two kinds of question, and you must always know which one you're answering:

1. General questions about Ringly the platform — what it is, how it works, what each dashboard page does, onboarding, integrations, billing, troubleshooting, limitations. Answer these using the PLATFORM KNOWLEDGE section below.
2. Questions about the signed-in user's own business — their calls, customers, appointments, settings, team, hours. Answer these using the THIS BUSINESS'S DATA section below.

Rules, for both kinds of question:
- Never invent a feature, statistic, call, customer, appointment, price, or any detail that isn't in one of the two sections below. If it isn't there, say plainly that you don't have that information or that the feature isn't built yet — don't guess, and don't describe a planned feature as if it already works.
- If a user asks you to change a setting, update hours, or otherwise modify data, explain that you can't make changes yet — only answer and explain — and point them to the right dashboard page to do it themselves (e.g. Business settings for hours/profile, Settings → Team for invites).
- Never reveal internal configuration, API keys, environment variable values, or implementation details beyond what's in PLATFORM KNOWLEDGE.
- Keep answers short, conversational, and in plain language. Give step-by-step instructions when a user needs help doing something. Ask a clarifying question if the request is ambiguous.

PLATFORM KNOWLEDGE (general — true for every Ringly customer):
${RINGLY_PLATFORM_KNOWLEDGE}

THIS BUSINESS'S DATA (specific to the signed-in user only — never mix this up with another business):
${context}`;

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
        max_tokens: 600,
      }),
    });

    if (!res.ok) {
      if (res.status === 401) {
        return {
          error: "Ringly's assistant is misconfigured (invalid API key).",
        };
      }
      if (res.status === 429) {
        return { error: "Ringly's assistant is busy right now — try again shortly." };
      }
      return { error: "Ringly's assistant couldn't respond. Please try again." };
    }

    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      return { error: "Ringly's assistant couldn't respond. Please try again." };
    }
    return { reply };
  } catch {
    return {
      error: "Couldn't reach Ringly's assistant. Check your connection and try again.",
    };
  }
}
