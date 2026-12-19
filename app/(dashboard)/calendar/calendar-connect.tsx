"use client";

import { useActionState, useState } from "react";
import { connectAppleCalendar, disconnectCalendar } from "@/lib/actions/calendar";
import { SubmitButton } from "@/components/submit-button";

export type ConnectionSummary = {
  id: string;
  provider: "google" | "microsoft" | "apple" | "caldav";
  connectedEmail: string | null;
  status: "connecting" | "connected" | "error" | "disconnected";
  lastError: string | null;
};

const PROVIDER_LABEL: Record<ConnectionSummary["provider"], string> = {
  google: "Google Calendar",
  microsoft: "Microsoft / Outlook",
  apple: "Apple iCloud",
  caldav: "CalDAV",
};

function AppleConnectForm({ onDone }: { onDone: () => void }) {
  const [state, formAction] = useActionState(connectAppleCalendar, undefined);

  return (
    <form
      action={async (formData) => {
        await formAction(formData);
        onDone();
      }}
      style={{ marginTop: 12, display: "grid", gap: 10 }}
    >
      <label className="field">
        <span>Apple ID email</span>
        <input name="email" type="email" required />
      </label>
      <label className="field">
        <span>App-specific password</span>
        <input name="password" type="password" required autoComplete="off" />
      </label>
      <p className="sub" style={{ margin: 0 }}>
        Not your regular Apple ID password — generate one at{" "}
        appleid.apple.com under Sign-In and Security.
      </p>
      <div style={{ maxWidth: 220 }}>
        <SubmitButton>Connect Apple iCloud</SubmitButton>
      </div>
      {state && "error" in state && (
        <p className="err" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function CalendarConnectMenu({
  connection,
  connectBaseUrl,
}: {
  connection: ConnectionSummary | null;
  connectBaseUrl: string;
}) {
  const [open, setOpen] = useState(false);
  const [showApple, setShowApple] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  if (connection && connection.status === "connected") {
    return (
      <div className="row" style={{ gap: 10 }}>
        <span className="chip ok">
          Connected — {PROVIDER_LABEL[connection.provider]}
          {connection.connectedEmail ? ` (${connection.connectedEmail})` : ""}
        </span>
        <button
          className="btn soft danger"
          type="button"
          disabled={disconnecting}
          onClick={async () => {
            setDisconnecting(true);
            await disconnectCalendar(connection.id);
            setDisconnecting(false);
          }}
        >
          {disconnecting ? "Disconnecting…" : "Disconnect"}
        </button>
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <button className="btn" type="button" onClick={() => setOpen((v) => !v)}>
        Connect calendar
      </button>
      {open && (
        <div
          className="card"
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            left: 0,
            zIndex: 20,
            width: 320,
            padding: 16,
          }}
        >
          <div style={{ display: "grid", gap: 8 }}>
            <a className="btn soft" href={`${connectBaseUrl}/google`}>
              Google Calendar
            </a>
            <a className="btn soft" href={`${connectBaseUrl}/microsoft`}>
              Microsoft / Outlook
            </a>
            <button
              className="btn soft"
              type="button"
              onClick={() => setShowApple((v) => !v)}
            >
              Apple iCloud
            </button>
          </div>
          {showApple && (
            <AppleConnectForm
              onDone={() => {
                setShowApple(false);
                setOpen(false);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
