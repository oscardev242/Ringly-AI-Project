"use client";

import { useRef, useState } from "react";
import { RetellWebClient } from "retell-client-js-sdk";
import { startWebCallTest } from "@/lib/actions/phone";

type CallState = "idle" | "connecting" | "live" | "ended";

// Lets the business owner actually talk to their configured AI receptionist
// in the browser — real Retell conversation, zero Twilio involvement. This
// is the one way to hear the agent's greeting/knowledge/escalation wording
// while Twilio stays on Trial. Note: the transfer_call tool has no effect on
// a web call (Retell's own docs: phone calls only), so that one behavior
// still can't be exercised here — only on a real phone call.
export function WebCallTest() {
  const [state, setState] = useState<CallState>("idle");
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef<RetellWebClient | null>(null);

  async function handleStart() {
    setError(null);
    setState("connecting");
    const res = await startWebCallTest();
    if ("error" in res) {
      setError(res.error);
      setState("idle");
      return;
    }

    const client = new RetellWebClient();
    clientRef.current = client;
    client.on("call_started", () => setState("live"));
    client.on("call_ended", () => setState("ended"));
    client.on("error", (err: unknown) => {
      console.error("[WebCallTest] Retell client error:", err);
      setError("The test call disconnected unexpectedly.");
      setState("ended");
    });

    try {
      await client.startCall({ callId: res.callId, accessToken: res.accessToken });
    } catch (err) {
      console.error("[WebCallTest] startCall failed:", err);
      setError(
        "Couldn't start the call — check that this browser allows microphone access for this site.",
      );
      setState("idle");
    }
  }

  function handleStop() {
    clientRef.current?.stopCall();
    setState("ended");
  }

  return (
    <div className="conn">
      <span className="ico" aria-hidden="true">
        •
      </span>
      <div>
        <b>Test your AI receptionist</b>
        <br />
        <span className="sub">
          {state === "live"
            ? "Call in progress — talk into your microphone"
            : state === "connecting"
              ? "Connecting…"
              : "A real conversation in your browser — no phone number needed"}
        </span>
      </div>
      <div className="row">
        {state === "live" ? (
          <button className="btn soft" type="button" onClick={handleStop}>
            End test call
          </button>
        ) : (
          <button
            className="btn soft"
            type="button"
            onClick={handleStart}
            disabled={state === "connecting"}
          >
            {state === "ended" ? "Call again" : "Start test call"}
          </button>
        )}
      </div>
      {error && (
        <p className="err" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      )}
    </div>
  );
}
