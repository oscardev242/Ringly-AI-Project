"use client";

import { type ReactNode, useState } from "react";
import { CalendarConnectionsSlideshow } from "./calendar-connect";
import { CalendarGrid } from "./calendar-client";
import { SlotDialog, type SlotDialogMode } from "./slot-dialog";
import type { PlanId } from "@/lib/plans";

export function ScheduleFrame({
  title,
  initialHasConnectedCalendar,
  connectBaseUrl,
  planId,
  businessName,
  timezone,
}: {
  title: ReactNode;
  initialHasConnectedCalendar: boolean;
  connectBaseUrl: string;
  planId: PlanId;
  businessName: string;
  timezone: string;
}) {
  const [isConnected, setIsConnected] = useState(initialHasConnectedCalendar);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<SlotDialogMode>("both");
  const [dialogDate, setDialogDate] = useState(() => new Date());
  const [dialogHour, setDialogHour] = useState(10);
  const [refreshKey, setRefreshKey] = useState(0);

  // A click on an empty grid slot hasn't said what the user wants yet, so it
  // opens with both tabs ("both"). The header's own "Add appointment" and
  // "Block time" buttons have already answered that question, so each opens
  // straight into its own tab with no tab switcher.
  function openDialog(mode: SlotDialogMode, date?: Date, hour?: number) {
    setDialogMode(mode);
    setDialogDate(date ?? new Date());
    setDialogHour(hour ?? 10);
    setDialogOpen(true);
  }

  return (
    <div className="frame">
      <div className="top">
        <div>{title}</div>
        <div className="row" style={{ gap: 12 }}>
          {!isConnected && <span className="chip bad">Calendar not connected</span>}
          <button
            className="btn soft"
            type="button"
            disabled={!isConnected}
            title={isConnected ? undefined : "Connect a calendar first"}
            onClick={() => openDialog("block")}
          >
            Block time
          </button>
          <button
            className="btn soft"
            type="button"
            disabled={!isConnected}
            title={isConnected ? undefined : "Connect a calendar first"}
            onClick={() => openDialog("appointment")}
          >
            Add appointment
          </button>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ marginBottom: 10 }}>Connected calendars</h2>
        <CalendarConnectionsSlideshow
          connectBaseUrl={connectBaseUrl}
          planId={planId}
          onConnectionsChange={(connections) =>
            setIsConnected(connections.some((c) => c.status === "connected"))
          }
        />
      </section>

      <CalendarGrid
        refreshKey={refreshKey}
        onSlotClick={isConnected ? (date, hour) => openDialog("both", date, hour) : undefined}
        timezone={timezone}
      />

      <SlotDialog
        open={dialogOpen}
        mode={dialogMode}
        defaultDate={dialogDate}
        defaultHour={dialogHour}
        businessName={businessName}
        timezone={timezone}
        onClose={() => setDialogOpen(false)}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
