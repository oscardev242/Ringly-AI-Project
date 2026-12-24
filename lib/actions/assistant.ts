"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/current-business";
import { RINGLY_PLATFORM_KNOWLEDGE } from "@/lib/ringly-knowledge";
import { getAnalytics } from "@/lib/actions/analytics";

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
  const now = new Date();
  const scheduleWindowEnd = new Date(now.getTime() + 7 * 86400000);

  const [{ data: business }, { data: members }, { data: technicians }, { data: upcoming }, analytics] =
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
      supabase
        .from("appointments")
        .select("customer_name, service, starts_at, ends_at, booked_by")
        .eq("business_id", membership.businessId)
        .eq("status", "confirmed")
        .gte("starts_at", now.toISOString())
        .lt("starts_at", scheduleWindowEnd.toISOString())
        .order("starts_at", { ascending: true })
        .limit(15),
      getAnalytics(7),
    ]);

  const openDays =
    (business?.open_days as boolean[] | null)
      ?.map((open, i) => (open ? DAY_NAMES[i] : null))
      .filter((d): d is string => Boolean(d))
      .join(", ") || "not set";

  const scheduleLines =
    upcoming
      ?.map((a) => {
        const start = new Date(a.starts_at);
        const end = new Date(a.ends_at);
        const when = start.toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: business?.timezone ?? "UTC",
        });
        const endTime = end.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: business?.timezone ?? "UTC",
        });
        const who = a.booked_by === "ringly" ? "booked by Ringly" : "added manually";
        return `${when}–${endTime}: ${a.customer_name}${a.service ? ` — ${a.service}` : ""} (${who})`;
      })
      .join("\n") || "Nothing booked in the next 7 days.";

  const analyticsSummary =
    "error" in analytics
      ? "Analytics couldn't be loaded right now."
      : !analytics.hasAnyCalls
        ? "No calls recorded yet, so there's nothing to analyze yet."
        : `Last 7 days: ${analytics.conversations.total} conversations${
            analytics.conversations.changePct !== null
              ? ` (${analytics.conversations.changePct >= 0 ? "+" : ""}${analytics.conversations.changePct}% vs. the prior 7 days)`
              : ""
          }, ${analytics.missedCalls} missed calls, ${analytics.bookedByRingly} appointments booked by Ringly, ${analytics.cancelled} cancelled.${
            analytics.bookingRate
              ? ` Booking rate: ${analytics.bookingRate.pct}% (${analytics.bookingRate.bookedCount} of ${analytics.bookingRate.intentCount} calls with booking intent).`
              : ""
          }${
            analytics.avgCallDurationSeconds !== null
              ? ` Average call length: ${Math.round(analytics.avgCallDurationSeconds)}s.`
              : ""
          }${
            analytics.repeatCallerPct !== null
              ? ` Repeat callers: ${analytics.repeatCallerPct}%.`
              : ""
          } Outcomes: ${
            analytics.outcomes.map((o) => `${o.label} ${o.count} (${o.pct}%)`).join(", ") || "none yet"
          }. (Full charts and the 30/90-day view are on the Analytics and reports page.)`;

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

Upcoming schedule (next 7 days, confirmed appointments only):
${scheduleLines}

Analytics summary:
${analyticsSummary}

Data not tracked in this system: customer satisfaction scores, revenue/
invoice totals, and anything about a specific call's audio or full
transcript beyond what the Customer Base conversation inbox already shows.`;

  const systemPrompt = `You are Ask Ringly, the assistant built into the Ringly dashboard. You answer two kinds of question, and you must always know which one you're answering:

1. General questions about Ringly the platform — what it is, how it works, what each dashboard page does and where to find it, onboarding, integrations, billing, troubleshooting, limitations, or how to get support. Answer these using the PLATFORM KNOWLEDGE section below.
2. Questions about the signed-in user's own business — their schedule/upcoming jobs, calls, customers, appointments, analytics, settings, team, hours. Answer these using the THIS BUSINESS'S DATA section below.
A single question is often both — e.g. "where do I see today's jobs" needs the page name (PLATFORM KNOWLEDGE) and the actual jobs (THIS BUSINESS'S DATA).

Rules, for both kinds of question:
- Never invent a feature, statistic, call, customer, appointment, price, or any detail that isn't in one of the two sections below. If it isn't there, say plainly that you don't have that information or that the feature isn't built yet — don't guess, and don't describe a planned feature as if it already works.
- When a user asks "where is X" or "how do I do X," always name the exact dashboard page (from the DASHBOARD PAGES list in PLATFORM KNOWLEDGE) so they can navigate there themselves.
- If a user asks to change a setting, update hours, or otherwise modify data, explain that you can't make changes yet — only answer and explain — and point them to the right dashboard page to do it themselves.
- If a user asks for a phone number, email, or any way to contact support, answer only from the SUPPORT section of PLATFORM KNOWLEDGE — never invent a phone number or email address.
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
