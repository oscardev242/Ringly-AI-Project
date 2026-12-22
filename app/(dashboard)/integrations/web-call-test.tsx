"use client";

import { useRef, useState } from "react";
import { RetellWebClient } from "retell-client-js-sdk";
import { startWebCallTest } from "@/lib/actions/phone";

// "connecting": waiting on our own server + Retell to hand back a call/token.
// "joining": browser has the token and is asking for the mic / opening the
// call's own connection — the step most likely to stall on a permission
// prompt, so it gets its own copy rather than being lumped into "connecting".
// "live": the call is actually up and carrying audio (Retell's own
// call_ready event — this SDK's RetellWebClient doesn't expose a separate
// agent-is-speaking signal, so "live" covers the whole active conversation
// rather than a state this component doesn't actually know).
// "ended": stopped, by either side, or finished normally.
type CallState = "idle" | "connecting" | "joining" | "live" | "ended";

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

    setState("joining");
    const client = new RetellWebClient();
    clientRef.current = client;
    client.on("call_ready", () => setState("live"));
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

  const isActive = state === "live" || state === "joining";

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
            : state === "joining"
              ? "Opening the call — allow microphone access if your browser asks"
              : state === "connecting"
                ? "Connecting…"
                : "A real conversation in your browser — no phone number needed"}
        </span>
      </div>
      <div className="row">
        {isActive ? (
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
