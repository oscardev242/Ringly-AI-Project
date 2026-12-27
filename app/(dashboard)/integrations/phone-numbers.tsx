"use client";

import { useEffect, useState, useTransition } from "react";
import {
  assignAgentToNumber,
  disconnectPhoneConnection,
  listBusinessPhoneConnections,
  type BusinessPhoneConnection,
} from "@/lib/actions/phone-connections";
import {
  getVerificationStatus,
  submitVerification,
  type SubmitVerificationInput,
  type TollFreeVerificationView,
} from "@/lib/actions/toll-free-verification";
import type { BusinessAgentRow } from "@/lib/actions/agents";
import { NumberSearchPanel } from "./phone-connect";

const STATUS_LABEL: Record<TollFreeVerificationView["status"], string> = {
  not_submitted: "Not submitted",
  pending: "Pending Twilio review",
  approved: "Approved for SMS",
  rejected: "Rejected",
  action_required: "Action required",
};

function TollFreeVerificationPanel({ phoneConnectionId }: { phoneConnectionId: string }) {
  const [view, setView] = useState<TollFreeVerificationView | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<SubmitVerificationInput | null>(null);

  useEffect(() => {
    getVerificationStatus(phoneConnectionId).then((res) => {
      if (!("error" in res)) {
        setView(res);
        // Only seed the form the first time this view arrives — once the
        // owner starts editing, a later refresh (e.g. after Twilio's status
        // changes) must never silently overwrite what they've typed.
        setForm((current) => current ?? res.prefill);
      }
    });
  }, [phoneConnectionId]);

  function handleSubmit() {
    if (!form) return;
    setError(null);
    startTransition(async () => {
      const res = await submitVerification(phoneConnectionId, form);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setFormOpen(false);
      const refreshed = await getVerificationStatus(phoneConnectionId);
      if (!("error" in refreshed)) setView(refreshed);
    });
  }

  if (!view) return null;

  const canSubmit = view.status === "not_submitted" || view.status === "rejected" || view.status === "action_required";

  return (
    <div className="sub" style={{ gridColumn: "1 / -1", marginTop: 6 }}>
      <span className="chip">{STATUS_LABEL[view.status]}</span>
      {view.rejectionReason && <span> — {view.rejectionReason}</span>}
      {canSubmit && (
        <button
          className="btn soft"
          type="button"
          style={{ marginLeft: 8 }}
          onClick={() => setFormOpen((o) => !o)}
        >
          {formOpen ? "Close" : view.status === "not_submitted" ? "Start SMS verification" : "Resubmit"}
        </button>
      )}
      {formOpen && form && (
        <div className="card soft" style={{ padding: 12, marginTop: 8 }}>
          <p className="sub" style={{ marginBottom: 8 }}>
            Already filled in from your business profile where we have it — just check it over, fill any gaps, and
            submit.
          </p>
          <div className="card soft" style={{ padding: 10, marginBottom: 10, fontSize: 13 }}>
            <p className="sub" style={{ marginBottom: 6 }}>
              Genuine evidence of your opt-in process — copy these into Twilio&apos;s own evidence fields if asked:
            </p>
            <div>
              <strong>Public opt-in/consent form:</strong> {view.evidence.consentFormUrl}
            </div>
            <div>
              <strong>Privacy Policy:</strong> {view.evidence.privacyPolicyUrl}
            </div>
            <div>
              <strong>Terms &amp; Conditions:</strong> {view.evidence.termsUrl}
            </div>
            {view.evidence.consentWordingSnapshot && (
              <div style={{ marginTop: 6 }}>
                <strong>Consent wording shown to customers:</strong>
                <div className="sub">{view.evidence.consentWordingSnapshot}</div>
              </div>
            )}
          </div>
          <div className="rows" style={{ gap: 6 }}>
            <input placeholder="Legal business name" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
            <input placeholder="Street address" value={form.businessStreetAddress} onChange={(e) => setForm({ ...form, businessStreetAddress: e.target.value })} />
            <div className="row" style={{ gap: 6 }}>
              <input placeholder="City" value={form.businessCity} onChange={(e) => setForm({ ...form, businessCity: e.target.value })} />
              <input placeholder="State" value={form.businessStateRegion} onChange={(e) => setForm({ ...form, businessStateRegion: e.target.value })} />
              <input placeholder="ZIP" value={form.businessPostalCode} onChange={(e) => setForm({ ...form, businessPostalCode: e.target.value })} />
            </div>
            <input placeholder="Website (https://...)" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <textarea
              placeholder="What will you text customers about? e.g. appointment reminders and follow-ups"
              value={form.useCaseSummary}
              onChange={(e) => setForm({ ...form, useCaseSummary: e.target.value })}
            />
            <div className="row" style={{ gap: 6 }}>
              <input placeholder="Contact first name" value={form.contactFirstName} onChange={(e) => setForm({ ...form, contactFirstName: e.target.value })} />
              <input placeholder="Contact last name" value={form.contactLastName} onChange={(e) => setForm({ ...form, contactLastName: e.target.value })} />
            </div>
            <div className="row" style={{ gap: 6 }}>
              <input placeholder="Contact email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
              <input placeholder="Contact phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
            </div>
          </div>
          <button className="btn" type="button" style={{ marginTop: 8 }} onClick={handleSubmit} disabled={isPending}>
            {isPending ? "Submitting…" : "Submit to Twilio"}
          </button>
          {error && (
            <p className="err" role="alert" style={{ marginTop: 6 }}>
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function formatPhoneNumber(e164: string | null): string {
  if (!e164) return "No number";
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

function NumberRow({
  conn,
  agents,
  onChanged,
}: {
  conn: BusinessPhoneConnection;
  agents: BusinessAgentRow[];
  onChanged: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleAssign(value: string) {
    setError(null);
    startTransition(async () => {
      const res = await assignAgentToNumber(conn.id, value || null);
      if (res && "error" in res) {
        setError(res.error);
        return;
      }
      onChanged();
    });
  }

  function handleDisconnect() {
    if (!confirm(`Remove ${formatPhoneNumber(conn.phoneNumber)}? This releases it back to Twilio.`)) return;
    setError(null);
    startTransition(async () => {
      const res = await disconnectPhoneConnection(conn.id);
      if (res && "error" in res) {
        setError(res.error);
        return;
      }
      onChanged();
    });
  }

  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        •
      </span>
      <div>
        <b>{formatPhoneNumber(conn.phoneNumber)}</b>
        <br />
        <span className="sub">
          {conn.status === "error" ? conn.lastError ?? "Error" : conn.status}
          {conn.assignedAgentName ? ` — ${conn.assignedAgentName}` : " — using the business's default agent"}
        </span>
      </div>
      <div className="row">
        <select
          value={conn.retellAgentRowId ?? ""}
          disabled={isPending}
          onChange={(e) => handleAssign(e.target.value)}
          aria-label={`Agent for ${formatPhoneNumber(conn.phoneNumber)}`}
        >
          <option value="">Default agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name ?? "Untitled agent"}
            </option>
          ))}
        </select>
        <button className="btn soft" type="button" disabled={isPending} onClick={handleDisconnect}>
          Remove
        </button>
      </div>
      {error && (
        <p className="err" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      )}
      {conn.numberType === "tollfree" ? (
        <TollFreeVerificationPanel phoneConnectionId={conn.id} />
      ) : (
        <p className="sub" style={{ gridColumn: "1 / -1", marginTop: 6 }}>
          SMS on local numbers needs full A2P 10DLC registration in the Twilio Console — not submitted through
          Ringly.
        </p>
      )}
    </div>
  );
}

export function PhoneNumbersPanel({
  initialConnections,
  agents,
}: {
  initialConnections: BusinessPhoneConnection[];
  agents: BusinessAgentRow[];
}) {
  const [connections, setConnections] = useState(initialConnections);
  const [addOpen, setAddOpen] = useState(false);
  const [, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const res = await listBusinessPhoneConnections();
      if (!("error" in res)) setConnections(res);
    });
  }

  return (
    <section className="card" id="phone-numbers">
      <h2>Phone numbers</h2>
      <p className="sub" style={{ marginBottom: 14 }}>
        Each number can be pointed at a specific agent from your library — leave it on the default to use whichever
        agent is currently marked as the business&apos;s main one.
      </p>
      {connections.length === 0 ? (
        <p className="empty">No numbers yet — find one above to get started.</p>
      ) : (
        <div className="rows">
          {connections.map((c) => (
            <NumberRow key={c.id} conn={c} agents={agents} onChanged={refresh} />
          ))}
        </div>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn soft" type="button" onClick={() => setAddOpen((o) => !o)}>
          {addOpen ? "Close" : "Add another number"}
        </button>
      </div>
      {addOpen && (
        <div className="card soft" style={{ padding: 16, marginTop: 10 }}>
          <NumberSearchPanel
            onPurchased={() => {
              setAddOpen(false);
              refresh();
            }}
          />
        </div>
      )}
    </section>
  );
}
