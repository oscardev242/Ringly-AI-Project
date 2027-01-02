"use client";

import { useState, useTransition } from "react";
import { saveNotificationPreferences } from "@/lib/actions/notifications";
import type { Channel, NotificationPrefs, NotificationRow } from "@/lib/actions/notifications";
import { ALERT_TYPES } from "@/lib/notification-types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-AU", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const CHANNELS: Channel[] = ["email", "text", "push"];

function emptyPrefs(): NotificationPrefs {
  const prefs = {} as NotificationPrefs;
  for (const { key } of ALERT_TYPES) prefs[key] = { email: false, text: false, push: false };
  return prefs;
}

export function NotificationsClient({
  initialNotifications,
  notificationsError,
  initialPrefs,
  prefsError,
}: {
  initialNotifications: NotificationRow[];
  notificationsError: string | null;
  initialPrefs: NotificationPrefs | null;
  prefsError: string | null;
}) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(initialPrefs ?? emptyPrefs());
  const [saveError, setSaveError] = useState<string | null>(prefsError);
  const [saved, setSaved] = useState(false);
  const [isSaving, startTransition] = useTransition();

  function toggle(type: keyof NotificationPrefs, channel: Channel) {
    setSaved(false);
    setPrefs((p) => ({
      ...p,
      [type]: { ...p[type], [channel]: !p[type][channel] },
    }));
  }

  function handleSave() {
    setSaveError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await saveNotificationPreferences(prefs);
      if (result && "error" in result) {
        setSaveError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  return (
    <div className="frame">
      <div className="top">
        <h1>Notifications</h1>
      </div>
      <div className="g2">
        <section className="card">
          <h2>Recent</h2>
          {notificationsError && (
            <p className="err" role="alert">
              {notificationsError}
            </p>
          )}
          {!notificationsError && initialNotifications.length === 0 && (
            <p className="empty">Nothing yet.</p>
          )}
          {!notificationsError && initialNotifications.length > 0 && (
            <div className="stack" style={{ gap: 12 }}>
              {initialNotifications.map((n) => (
                <div key={n.id} className="split" style={{ alignItems: "flex-start" }}>
                  <div>
                    <b style={{ display: "block" }}>{n.title}</b>
                    {n.body && <span className="sub">{n.body}</span>}
                  </div>
                  <time className="sub">{formatDate(n.createdAt)}</time>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <h2>How you hear about it</h2>
          <div className="scroll">
          <table className="matrix">
            <thead>
              <tr>
                <th>When this happens</th>
                <th>Email</th>
                <th>Text</th>
                <th>Push</th>
              </tr>
            </thead>
            <tbody>
              {ALERT_TYPES.map((a) => (
                <tr key={a.key}>
                  <td>{a.label}</td>
                  {CHANNELS.map((channel) => (
                    <td key={channel}>
                      <input
                        type="checkbox"
                        className="sw"
                        role="switch"
                        aria-label={`${a.label} by ${channel}`}
                        checked={prefs[a.key][channel]}
                        onChange={() => toggle(a.key, channel)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {saveError && (
            <p className="err" role="alert" style={{ marginTop: 14 }}>
              {saveError}
            </p>
          )}
          <div className="row" style={{ marginTop: 14, gap: 12, alignItems: "center" }}>
            <button className="btn" type="button" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving…" : "Save preferences"}
            </button>
            {saved && !isSaving && <span className="sub">Saved</span>}
          </div>
        </section>
      </div>
    </div>
  );
}
