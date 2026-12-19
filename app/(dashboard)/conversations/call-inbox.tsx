"use client";

import { useState } from "react";
import type { CallHistoryItem } from "@/lib/actions/phone";

const TABS = ["All", "Needs you", "Calls", "Texts", "Email"] as const;
type Tab = (typeof TABS)[number];

const OUTCOME_LABELS: Record<string, string> = {
  booked: "Booked an appointment",
  message_taken: "Took a message",
  transferred: "Transferred",
  emergency: "Flagged as emergency",
  spam: "Spam",
  no_action: "No action taken",
  unknown: "Outcome not yet available",
};

const STATUS_LABELS: Record<string, string> = {
  registered: "Connecting…",
  ringing: "Ringing",
  in_progress: "In progress",
  completed: "Completed",
  failed: "Failed",
  no_answer: "No answer",
  busy: "Busy",
  canceled: "Canceled",
};

function formatPhoneNumber(e164: string | null): string {
  if (!e164) return "Unknown number";
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function formatTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CallInbox({ calls }: { calls: CallHistoryItem[] }) {
  const [tab, setTab] = useState<Tab>("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = calls.filter((c) => {
    if (tab === "Needs you") return c.outcome === "emergency" || c.outcome === "transferred";
    if (tab === "Texts" || tab === "Email") return false;
    return true; // "All" and "Calls" — texts/email aren't built yet
  });

  const selected = filtered.find((c) => c.id === selectedId) ?? null;

  return (
    <section className="card inbox">
      <div className="list">
        <div>
          <div className="tabs" role="group">
            {TABS.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={t === tab}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="items">
          {filtered.length === 0 ? (
            <p className="empty">
              {tab === "Texts" || tab === "Email"
                ? "Not built yet — calls only, for now."
                : "No conversations yet."}
            </p>
          ) : (
            filtered.map((c) => (
              <button
                type="button"
                className="item"
                key={c.id}
                aria-pressed={c.id === selectedId}
                onClick={() => setSelectedId(c.id)}
              >
                <span aria-hidden="true">{c.direction === "inbound" ? "↙" : "↗"}</span>
                <b>{formatPhoneNumber(c.direction === "inbound" ? c.fromNumber : c.toNumber)}</b>
                <time>{formatTime(c.startedAt)}</time>
                <span className="sub">
                  {c.summary ?? STATUS_LABELS[c.status] ?? c.status}
                </span>
                {(c.outcome === "emergency" || c.outcome === "transferred") && (
                  <span className="chip bad">Needs you</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
      <div className="thread">
        {selected ? (
          <div style={{ textAlign: "left", width: "100%", padding: 24 }}>
            <h2>{formatPhoneNumber(selected.direction === "inbound" ? selected.fromNumber : selected.toNumber)}</h2>
            <p className="sub">
              {selected.direction === "inbound" ? "Inbound call" : "Outbound call"} ·{" "}
              {STATUS_LABELS[selected.status] ?? selected.status}
              {selected.durationSeconds ? ` · ${formatDuration(selected.durationSeconds)}` : ""}
            </p>
            <p style={{ marginTop: 14 }}>
              <b>Outcome:</b> {OUTCOME_LABELS[selected.outcome] ?? selected.outcome}
            </p>
            {selected.summary && (
              <p style={{ marginTop: 10 }}>
                <b>Summary:</b> {selected.summary}
              </p>
            )}
          </div>
        ) : (
          "Conversations will appear here once Ringly starts handling calls, texts or emails for your number."
        )}
      </div>
    </section>
  );
}
