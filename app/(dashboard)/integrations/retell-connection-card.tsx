"use client";

import { useState, useTransition } from "react";
import { getRetellConnectionStatus, type RetellConnectionStatus } from "@/lib/actions/retell-connection";

// The "Voice service" row in All connections — Ringly's own Retell platform
// account (voices + API access), not any one business's agent. Always a
// single, real-time re-check (see getRetellConnectionStatus), never a cached
// flag, so "Test" here can actually catch a revoked key or an outage.
export function VoiceServiceRow({ initial }: { initial: RetellConnectionStatus }) {
  const [status, setStatus] = useState(initial);
  const [isPending, startTransition] = useTransition();
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  function handleTest() {
    startTransition(async () => {
      const res = await getRetellConnectionStatus();
      if (!("error" in res)) {
        setStatus(res);
        setCheckedAt(new Date().toLocaleTimeString());
      }
    });
  }

  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <rect x="3" y="10" width="2" height="4" rx="1" />
          <rect x="7" y="6" width="2" height="12" rx="1" />
          <rect x="11" y="2" width="2" height="20" rx="1" />
          <rect x="15" y="6" width="2" height="12" rx="1" />
          <rect x="19" y="9" width="2" height="6" rx="1" />
        </svg>
      </span>
      <div>
        <b>Voice service</b>
        <br />
        <span className="sub">
          {status.connected ? `Retell, ${status.voiceCount} voices available` : status.error}
        </span>
        {checkedAt && (
          <>
            <br />
            <span className="sub">Last checked {checkedAt}</span>
          </>
        )}
      </div>
      <div className="row">
        {status.connected ? (
          <span className="chip ok">Connected</span>
        ) : (
          <span className="chip bad">{status.isAuthError ? "Key rejected" : status.isRateLimited ? "Rate-limited" : "Error"}</span>
        )}
        <button className="btn soft" type="button" onClick={handleTest} disabled={isPending}>
          {isPending ? "Checking…" : "Test"}
        </button>
      </div>
    </div>
  );
}
