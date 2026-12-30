"use client";

import { useState } from "react";
import { sendBulkMessages, type BulkRecipientResult, type CustomerBaseRow } from "@/lib/actions/messages";

const TOPIC_TEMPLATES = [
  { label: "Their job or booking", body: "Hi [first name], just checking in on your upcoming job with us — let us know if anything's changed." },
  { label: "An offer or promotion", body: "Hi [first name], we're doing hot water checks for [YOUR PRICE] in January. Reply YES to book." },
];

const RESULT_LABEL: Record<BulkRecipientResult["status"], string> = {
  sent: "Sent",
  failed: "Failed",
  skipped_no_consent: "Hasn't agreed to texts",
  skipped_no_contact: "No contact on file",
};

const RESULT_CLASS: Record<BulkRecipientResult["status"], string> = {
  sent: "chip ok",
  failed: "chip bad",
  skipped_no_consent: "chip off",
  skipped_no_contact: "chip off",
};

export function BulkPanel({
  customers,
  onClear,
  onChanged,
}: {
  customers: CustomerBaseRow[];
  onClear: () => void;
  onChanged: () => void;
}) {
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BulkRecipientResult[] | null>(null);

  const eligible = customers.map((c) => ({
    ...c,
    willSend: channel === "sms" ? c.canText : !!c.email,
  }));

  async function handleSend() {
    setSending(true);
    setError(null);
    setResults(null);
    const res = await sendBulkMessages(
      customers.map((c) => c.id),
      channel,
      body,
      channel === "email" ? subject : undefined,
    );
    setSending(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setResults(res);
    onChanged();
  }

  if (results) {
    const sentCount = results.filter((r) => r.status === "sent").length;
    return (
      <div className="cust-thread">
        <div className="cust-thread-head">
          <h2 style={{ margin: 0 }}>
            Sent to {sentCount} of {results.length}
          </h2>
          <button type="button" className="btn soft" onClick={onClear}>
            Done
          </button>
        </div>
        <div style={{ padding: 20, overflowY: "auto" }}>
          {results.map((r) => (
            <div key={r.customerId} className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <span>{r.name}</span>
              <span className={RESULT_CLASS[r.status]} title={r.error}>
                {RESULT_LABEL[r.status]}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="cust-thread">
      <div className="cust-thread-head">
        <h2 style={{ margin: 0 }}>Message {customers.length} customers</h2>
        <button type="button" className="btn soft" onClick={onClear}>
          Clear
        </button>
      </div>

      <div className="tabs" role="group" style={{ margin: "12px 20px 0" }}>
        <button type="button" aria-pressed={channel === "sms"} onClick={() => setChannel("sms")}>
          Text
        </button>
        <button type="button" aria-pressed={channel === "email"} onClick={() => setChannel("email")}>
          Email
        </button>
      </div>

      <div style={{ padding: "14px 20px", overflowY: "auto", flex: 1 }}>
        <p className="sub" style={{ marginTop: 0 }}>
          What&apos;s it about?
        </p>
        <div className="quick-replies">
          {TOPIC_TEMPLATES.map((t) => (
            <button type="button" key={t.label} onClick={() => setBody(t.body)}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ marginTop: 14 }}>
          {eligible.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: "space-between", padding: "6px 0" }}>
              <span>{c.name || "Unnamed"}</span>
              <span className={c.willSend ? "sub" : "chip off"} style={c.willSend ? { margin: 0 } : undefined}>
                {c.willSend ? "Will get it" : channel === "sms" ? "Hasn't agreed to texts" : "No email on file"}
              </span>
            </div>
          ))}
        </div>

        {channel === "email" && (
          <input
            aria-label="Subject"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            style={{ marginTop: 14 }}
          />
        )}

        <label className="field" style={{ marginTop: channel === "email" ? 8 : 14 }}>
          <span>Message</span>
          <textarea
            rows={4}
            placeholder="Hi [first name], …"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <p className="sub">Each person gets their own message. They can&apos;t see each other.</p>

        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="cust-compose" style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="btn"
          disabled={sending || !body.trim() || (channel === "email" && !subject.trim()) || !eligible.some((c) => c.willSend)}
          onClick={handleSend}
        >
          {sending ? "Sending…" : `${channel === "sms" ? "Text" : "Email"} ${customers.length} people`}
        </button>
      </div>
    </div>
  );
}
