"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  listCustomerMessages,
  sendCustomerText,
  sendCustomerEmail,
  recordCustomerVerbalConsent,
  type CustomerMessage,
} from "@/lib/actions/messages";
import type { CustomerBaseRow } from "@/lib/actions/messages";

const QUICK_REPLIES = ["On my way", "Running late", "Change the time", "Ask for a review"];
const QUICK_EMAIL_TEMPLATES: { label: string; subject: string; body: string }[] = [
  { label: "Pick a start date", subject: "When can we start?", body: "Hi,\n\nThanks for getting back to me. Which day suits you to get started?\n\nThanks," },
  { label: "Chase a quote", subject: "Following up on your quote", body: "Hi,\n\nJust checking in on the quote I sent over — happy to answer any questions.\n\nThanks," },
  { label: "Say thanks", subject: "Thank you", body: "Hi,\n\nThanks so much for choosing us — it was a pleasure working with you.\n\nThanks," },
];

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("en-AU", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function statusLabel(m: CustomerMessage): string | null {
  if (m.direction !== "outbound") return null;
  if (m.status === "failed") return "Failed to send";
  if (m.status === "delivered") return "Delivered";
  if (m.status === "sent") return "Sent";
  return "Sending…";
}

export function ConversationPanel({
  customer,
  onOpenDetails,
  onBack,
  onChanged,
}: {
  customer: CustomerBaseRow;
  onOpenDetails: () => void;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<"text" | "email">(customer.canText ? "text" : customer.email ? "email" : "text");
  const [messages, setMessages] = useState<CustomerMessage[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [subject, setSubject] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [consentPending, startConsentTransition] = useTransition();
  const [canText, setCanText] = useState(customer.canText);
  const chatRef = useRef<HTMLDivElement>(null);

  // Parented with key={customer.id} (see customers-client.tsx) so switching
  // customers remounts this panel — every piece of per-conversation state
  // above starts fresh from its useState initializer rather than needing a
  // reset here.
  useEffect(() => {
    let cancelled = false;
    listCustomerMessages(customer.id).then((res) => {
      if (cancelled) return;
      if ("error" in res) setLoadError(res.error);
      else {
        setLoadError(null);
        setMessages(res);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight });
  }, [messages]);

  async function refreshMessages() {
    const res = await listCustomerMessages(customer.id);
    if (!("error" in res)) setMessages(res);
  }

  async function handleSendText() {
    setSending(true);
    setSendError(null);
    const result = await sendCustomerText(customer.id, body);
    setSending(false);
    if ("error" in result) {
      setSendError(result.error);
      return;
    }
    setBody("");
    await refreshMessages();
    onChanged();
  }

  async function handleSendEmail() {
    setSending(true);
    setSendError(null);
    const result = await sendCustomerEmail(customer.id, subject, body);
    setSending(false);
    if (result && "error" in result) {
      setSendError(result.error);
      return;
    }
    setSubject("");
    setBody("");
    await refreshMessages();
    onChanged();
  }

  function handleConfirmConsent() {
    startConsentTransition(async () => {
      const result = await recordCustomerVerbalConsent(customer.id);
      if (!(result && "error" in result)) {
        setCanText(true);
        onChanged();
      }
    });
  }

  const needsConsentWarning = tab === "text" && !canText;

  return (
    <div className="cust-thread">
      <div className="cust-thread-head">
        <div>
          <button type="button" className="back-link" onClick={onBack}>
            ← Back to customers
          </button>
          <h2 style={{ margin: 0 }}>{customer.name || "Unnamed"}</h2>
          <p className="sub" style={{ margin: 0 }}>
            {customer.status === "active" ? "Active" : customer.status === "past" ? "Past customer" : "Lead"}
            {customer.phone ? ` · ${customer.phone}` : ""}
          </p>
        </div>
        <button type="button" className="btn soft" onClick={onOpenDetails}>
          Details
        </button>
      </div>

      <div className="tabs" role="group" style={{ margin: "12px 20px 0" }}>
        <button type="button" aria-pressed={tab === "text"} onClick={() => setTab("text")}>
          Text
        </button>
        <button type="button" aria-pressed={tab === "email"} onClick={() => setTab("email")}>
          Email
        </button>
      </div>

      <div className="cust-chat chat" ref={chatRef}>
        {loadError && (
          <p className="err" role="alert">
            {loadError}
          </p>
        )}
        {!loadError && messages === null && <p className="empty">Loading…</p>}
        {!loadError && messages && (() => {
          const channelMessages = messages.filter((m) => m.channel === (tab === "text" ? "sms" : "email"));
          if (channelMessages.length === 0) {
            return <p className="empty">No {tab === "text" ? "texts" : "emails"} yet.</p>;
          }
          return channelMessages.map((m) => (
            <div key={m.id} className={`msg${m.direction === "outbound" ? " out" : ""}`}>
              {m.subject && <b style={{ display: "block", marginBottom: 4 }}>{m.subject}</b>}
              <span style={{ whiteSpace: "pre-wrap" }}>{m.body}</span>
              <small>
                {formatTime(m.createdAt)}
                {statusLabel(m) ? ` · ${statusLabel(m)}` : ""}
              </small>
            </div>
          ));
        })()}
      </div>

      <div className="cust-compose">
        {needsConsentWarning && (
          <div className="consent-warning">
            This customer hasn&apos;t agreed to receive texts yet. Ask first, then tick the box in their details.
            <div className="row">
              <button type="button" className="btn soft" onClick={() => setTab("email")} disabled={!customer.email}>
                Email instead
              </button>
              <button type="button" className="btn soft" onClick={handleConfirmConsent} disabled={consentPending || !customer.phone}>
                {consentPending ? "Saving…" : "They've said yes"}
              </button>
            </div>
          </div>
        )}

        {tab === "text" ? (
          <div className="quick-replies">
            {QUICK_REPLIES.map((q) => (
              <button type="button" key={q} onClick={() => setBody(q)}>
                {q}
              </button>
            ))}
          </div>
        ) : (
          <div className="quick-replies">
            {QUICK_EMAIL_TEMPLATES.map((t) => (
              <button
                type="button"
                key={t.label}
                onClick={() => {
                  setSubject(t.subject);
                  setBody(t.body);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {tab === "email" && (
          <input
            aria-label="Subject"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            style={{ marginBottom: 8 }}
          />
        )}

        <textarea
          rows={tab === "email" ? 5 : 2}
          placeholder={tab === "text" ? `Text ${customer.name ?? "this customer"}…` : "Write your email…"}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={needsConsentWarning}
        />

        {sendError && (
          <p className="err" role="alert">
            {sendError}
          </p>
        )}

        <div className="row" style={{ marginTop: 10, justifyContent: "space-between", alignItems: "center" }}>
          <span className="sub" style={{ margin: 0 }}>
            {tab === "text" ? `${body.length} characters, ${Math.max(1, Math.ceil(body.length / 160))} text` : ""}
          </span>
          <button
            type="button"
            className="btn"
            disabled={sending || !body.trim() || needsConsentWarning || (tab === "email" && !subject.trim())}
            onClick={tab === "text" ? handleSendText : handleSendEmail}
          >
            {sending ? "Sending…" : tab === "text" ? "Send text" : "Send email"}
          </button>
        </div>
      </div>
    </div>
  );
}
