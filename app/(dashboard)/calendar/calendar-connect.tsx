"use client";

import { useActionState, useEffect, useState } from "react";
import {
  connectAppleCalendar,
  disconnectCalendar,
  listCalendarConnections,
  type CalendarConnectionRow,
} from "@/lib/actions/calendar";
import { SubmitButton } from "@/components/submit-button";
import { UpgradePopup } from "@/components/upgrade-popup";
import { getPlan, type PlanId } from "@/lib/plans";

// Kept for the page's initial server-rendered connection count (used only to
// decide the "Calendar not connected" chip before the client list loads).
export type ConnectionSummary = {
  id: string;
  provider: "google" | "microsoft" | "apple" | "caldav";
  connectedEmail: string | null;
  calendarName: string | null;
  status: "connecting" | "connected" | "error" | "disconnected";
  lastError: string | null;
};

const PROVIDER_LABEL: Record<ConnectionSummary["provider"], string> = {
  google: "Google Calendar",
  microsoft: "Microsoft / Outlook",
  apple: "Apple iCloud",
  caldav: "CalDAV",
};

const STATUS_DISPLAY: Record<ConnectionSummary["status"], { label: string; cls: string }> = {
  connected: { label: "Connected", cls: "chip ok" },
  connecting: { label: "Connecting…", cls: "chip" },
  error: { label: "Connection error", cls: "chip bad" },
  disconnected: { label: "Disconnected", cls: "chip off" },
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
        Not your regular Apple ID password — generate one at appleid.apple.com under Sign-In and Security.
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

function AddCalendarMenu({ connectBaseUrl, onDone }: { connectBaseUrl: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [showApple, setShowApple] = useState(false);

  return (
    <div style={{ position: "relative" }}>
      <button className="btn soft" type="button" onClick={() => setOpen((v) => !v)}>
        + Add calendar
      </button>
      {open && (
        <div
          className="card"
          style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, zIndex: 20, width: 320, padding: 16 }}
        >
          <div style={{ display: "grid", gap: 8 }}>
            <a className="btn soft" href={`${connectBaseUrl}/google`}>
              Google Calendar
            </a>
            <a className="btn soft" href={`${connectBaseUrl}/microsoft`}>
              Microsoft / Outlook
            </a>
            <button className="btn soft" type="button" onClick={() => setShowApple((v) => !v)}>
              Apple iCloud
            </button>
          </div>
          {showApple && (
            <AppleConnectForm
              onDone={() => {
                setShowApple(false);
                setOpen(false);
                onDone();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function CalendarSlide({ connection, onDisconnected }: { connection: CalendarConnectionRow; onDisconnected: () => void }) {
  const [disconnecting, setDisconnecting] = useState(false);
  const status = STATUS_DISPLAY[connection.status];

  return (
    <div className="card" style={{ minHeight: 140 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h3 style={{ margin: 0 }}>{connection.calendarName ?? PROVIDER_LABEL[connection.provider]}</h3>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            {PROVIDER_LABEL[connection.provider]}
            {connection.connectedEmail ? ` — ${connection.connectedEmail}` : ""}
          </p>
        </div>
        <span className={status.cls}>{status.label}</span>
      </div>
      {connection.status === "error" && connection.lastError && (
        <p className="err" style={{ marginTop: 10 }}>
          {connection.lastError}
        </p>
      )}
      <div className="row" style={{ marginTop: 16, gap: 10 }}>
        <button
          className="btn soft danger"
          type="button"
          disabled={disconnecting}
          onClick={async () => {
            setDisconnecting(true);
            await disconnectCalendar(connection.id);
            setDisconnecting(false);
            onDisconnected();
          }}
        >
          {disconnecting ? "Disconnecting…" : "Disconnect"}
        </button>
      </div>
    </div>
  );
}

// Spec section 4: one slide per connected calendar, prev/next arrows, slide
// indicators, an "Add calendar" action that respects the plan's connection
// limit (pre-emptively, via the already-fetched overview — the server-side
// hasReachedCalendarLimit check in the connect route remains the real
// enforcement, this is just so the user sees the upgrade popup instead of a
// confusing round-trip through OAuth that then fails).
export function CalendarConnectionsSlideshow({
  connectBaseUrl,
  planId,
  onConnectionsChange,
}: {
  connectBaseUrl: string;
  planId: PlanId;
  onConnectionsChange?: (connections: CalendarConnectionRow[]) => void;
}) {
  const [connections, setConnections] = useState<CalendarConnectionRow[] | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [showUpgrade, setShowUpgrade] = useState(false);

  async function refresh() {
    const result = await listCalendarConnections();
    if ("error" in result) return;
    setConnections(result.connections);
    setLimit(result.limit);
    setIndex((i) => Math.min(i, Math.max(0, result.connections.length - 1)));
    onConnectionsChange?.(result.connections);
  }

  useEffect(() => {
    refresh();
  }, []);

  if (connections === null) {
    return <p className="sub">Loading calendars…</p>;
  }

  const limitReached = limit !== null && connections.length >= limit;
  const current = connections[index];

  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <p className="sub" style={{ margin: 0 }}>
          {connections.length} connected
          {limit !== null ? ` of ${limit} on your plan` : " — unlimited on your plan"}
        </p>
        {limitReached ? (
          <button className="btn soft" type="button" onClick={() => setShowUpgrade(true)}>
            Calendar limit reached
          </button>
        ) : (
          <AddCalendarMenu connectBaseUrl={connectBaseUrl} onDone={refresh} />
        )}
      </div>

      {connections.length === 0 ? (
        <p className="empty">No calendars connected yet.</p>
      ) : (
        <>
          <CalendarSlide connection={current} onDisconnected={refresh} />
          {connections.length > 1 && (
            <div className="row" style={{ justifyContent: "center", gap: 14, marginTop: 12 }}>
              <button
                className="btn soft"
                type="button"
                aria-label="Previous calendar"
                onClick={() => setIndex((i) => (i - 1 + connections.length) % connections.length)}
              >
                ‹
              </button>
              <div className="row" style={{ gap: 6 }}>
                {connections.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Show calendar ${i + 1}`}
                    onClick={() => setIndex(i)}
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      border: 0,
                      padding: 0,
                      background: i === index ? "var(--violet)" : "var(--edge)",
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
              <button
                className="btn soft"
                type="button"
                aria-label="Next calendar"
                onClick={() => setIndex((i) => (i + 1) % connections.length)}
              >
                ›
              </button>
            </div>
          )}
        </>
      )}

      <UpgradePopup
        open={showUpgrade}
        featureName="More calendar connections"
        reasonText={`Your ${getPlan(planId).name} plan supports up to ${limit} calendar connection${limit === 1 ? "" : "s"}.`}
        currentPlanId={planId}
        minPlanId={nextPlanAbove(planId)}
        benefits={["Connect more calendars for your team", "Keep every job on the calendar your business already uses"]}
        onClose={() => setShowUpgrade(false)}
      />
    </div>
  );
}

const PLAN_ORDER: PlanId[] = ["free", "growth", "pro", "enterprise", "custom"];
function nextPlanAbove(planId: PlanId): PlanId {
  const i = PLAN_ORDER.indexOf(planId);
  return PLAN_ORDER[Math.min(i + 1, PLAN_ORDER.length - 1)];
}
