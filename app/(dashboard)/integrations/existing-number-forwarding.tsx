"use client";

import { useState, useTransition } from "react";
import {
  startForwardingSetup,
  checkForwardingVerified,
  type ForwardingSetup,
} from "@/lib/actions/phone-forwarding";

function formatPhoneNumber(e164: string | null): string {
  if (!e164) return "No number";
  const match = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!match) return e164;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

export function ExistingNumberForwardingPanel({ setup }: { setup: ForwardingSetup }) {
  const [sourceNumber, setSourceNumber] = useState(setup.businessPhone ?? "");
  const [targetId, setTargetId] = useState(setup.targets[0]?.phoneConnectionId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<Record<string, boolean>>(
    Object.fromEntries(setup.targets.map((t) => [t.phoneConnectionId, Boolean(t.forwardingVerifiedAt)])),
  );
  const [requested, setRequested] = useState<Record<string, boolean>>(
    Object.fromEntries(setup.targets.map((t) => [t.phoneConnectionId, Boolean(t.forwardingRequestedAt)])),
  );
  const [checking, setChecking] = useState(false);
  const [isPending, startTransition] = useTransition();

  const target = setup.targets.find((t) => t.phoneConnectionId === targetId) ?? null;

  if (setup.targets.length === 0) {
    return (
      <section className="card">
        <h2>Use your existing number</h2>
        <p className="sub">
          Get a Ringly number first (below), then come back here to forward your current business number to it.
        </p>
      </section>
    );
  }

  function handleStart() {
    setError(null);
    startTransition(async () => {
      const res = await startForwardingSetup(targetId, sourceNumber);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setRequested((r) => ({ ...r, [targetId]: true }));
      setVerified((v) => ({ ...v, [targetId]: false }));
    });
  }

  function handleCheck() {
    setError(null);
    setChecking(true);
    startTransition(async () => {
      const res = await checkForwardingVerified(targetId);
      setChecking(false);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setVerified((v) => ({ ...v, [targetId]: res.verified }));
    });
  }

  const isVerified = verified[targetId];
  const hasRequested = requested[targetId];

  return (
    <section className="card">
      <h2>Use your existing number</h2>
      <p className="sub" style={{ marginBottom: 14 }}>
        Keep your current public number and forward incoming calls to a Ringly number — customers keep dialing the
        number they already have.
      </p>

      {setup.targets.length > 1 && (
        <div className="row" style={{ marginBottom: 10 }}>
          <label>
            Forward to:{" "}
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {setup.targets.map((t) => (
                <option key={t.phoneConnectionId} value={t.phoneConnectionId}>
                  {formatPhoneNumber(t.phoneNumber)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        <label style={{ flex: 1 }}>
          Your existing business number
          <br />
          <input
            type="text"
            placeholder="+14155551234"
            value={sourceNumber}
            onChange={(e) => setSourceNumber(e.target.value)}
            style={{ width: "100%" }}
          />
        </label>
        <button className="btn soft" type="button" onClick={handleStart} disabled={isPending}>
          Save
        </button>
      </div>

      {target && (
        <div className="card soft" style={{ padding: 16, marginBottom: 10 }}>
          <p className="sub">
            Forward calls from <b>{sourceNumber || "your number"}</b> to your Ringly number{" "}
            <b>{formatPhoneNumber(target.phoneNumber)}</b>.
          </p>
          <ol className="sub" style={{ paddingLeft: 18, marginTop: 8 }}>
            <li>Open your phone carrier&apos;s call-forwarding settings (app, online account, or dial a carrier code).</li>
            <li>
              Set unconditional/always-forward to <b>{formatPhoneNumber(target.phoneNumber)}</b>. Many carriers use{" "}
              <code>*21*{target.phoneNumber}#</code> to turn it on and <code>#21#</code> to turn it off — exact steps
              vary by carrier, so check theirs if those codes don&apos;t work.
            </li>
            <li>Once forwarding is on, call your existing number from any phone to test it.</li>
          </ol>
        </div>
      )}

      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        {isVerified ? (
          <span className="chip ok">Verified — forwarding is working</span>
        ) : hasRequested ? (
          <span className="chip">Waiting for a call to confirm</span>
        ) : (
          <span className="chip">Not started</span>
        )}
        {hasRequested && !isVerified && (
          <button className="btn soft" type="button" onClick={handleCheck} disabled={isPending || checking}>
            {checking ? "Checking…" : "I called it — check now"}
          </button>
        )}
      </div>

      {error && (
        <p className="err" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      )}
    </section>
  );
}
