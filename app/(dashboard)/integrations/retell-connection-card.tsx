"use client";

import { useState, useTransition } from "react";
import { getRetellConnectionStatus, type RetellConnectionStatus } from "@/lib/actions/retell-connection";

export function RetellConnectionCard({ initial }: { initial: RetellConnectionStatus }) {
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
    <section className="card">
      <h2>Retell account</h2>
      <div className="rows">
        <div className="conn">
          <span className="ico" aria-hidden="true">
            •
          </span>
          <div>
            <b>Connection</b>
            <br />
            <span className="sub">
              {status.connected
                ? `${status.accountAgentCount} agent${status.accountAgentCount === 1 ? "" : "s"}, ${status.voiceCount} voices available`
                : status.error}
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
              <span className="chip" style={{ background: "var(--red-bg)", color: "var(--red)" }}>
                {status.isAuthError ? "Key rejected" : status.isRateLimited ? "Rate-limited" : "Error"}
              </span>
            )}
            <button className="btn soft" type="button" onClick={handleTest} disabled={isPending}>
              {isPending ? "Checking…" : "Test connection"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
