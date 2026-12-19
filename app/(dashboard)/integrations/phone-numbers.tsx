"use client";

import { useState, useTransition } from "react";
import {
  assignAgentToNumber,
  disconnectPhoneConnection,
  listBusinessPhoneConnections,
  type BusinessPhoneConnection,
} from "@/lib/actions/phone-connections";
import type { BusinessAgentRow } from "@/lib/actions/agents";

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
  const [, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const res = await listBusinessPhoneConnections();
      if (!("error" in res)) setConnections(res);
    });
  }

  return (
    <section className="card">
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
    </section>
  );
}
