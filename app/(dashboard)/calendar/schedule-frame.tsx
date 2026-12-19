"use client";

import { type ReactNode, useState } from "react";
import { CalendarConnectMenu, type ConnectionSummary } from "./calendar-connect";
import { CalendarGrid } from "./calendar-client";
import { AddAppointmentDialog } from "./add-appointment-dialog";

export function ScheduleFrame({
  title,
  connection,
  connectBaseUrl,
}: {
  title: ReactNode;
  connection: ConnectionSummary | null;
  connectBaseUrl: string;
}) {
  const isConnected = connection?.status === "connected";
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogDate, setDialogDate] = useState(() => new Date());
  const [dialogHour, setDialogHour] = useState(10);
  const [refreshKey, setRefreshKey] = useState(0);

  function openDialog(date?: Date, hour?: number) {
    setDialogDate(date ?? new Date());
    setDialogHour(hour ?? 10);
    setDialogOpen(true);
  }

  return (
    <div className="frame">
      <div className="top">
        <div>{title}</div>
        <div className="row" style={{ gap: 12 }}>
          {!isConnected && (
            <span className="chip bad">Calendar not connected</span>
          )}
          <CalendarConnectMenu
            connection={connection}
            connectBaseUrl={connectBaseUrl}
          />
          <button
            className="btn soft"
            type="button"
            disabled={!isConnected}
            title={isConnected ? undefined : "Connect a calendar first"}
            onClick={() => openDialog()}
          >
            Add appointment
          </button>
        </div>
      </div>

      <CalendarGrid
        refreshKey={refreshKey}
        onSlotClick={isConnected ? openDialog : undefined}
      />

      <AddAppointmentDialog
        open={dialogOpen}
        defaultDate={dialogDate}
        defaultHour={dialogHour}
        onClose={() => setDialogOpen(false)}
        onBooked={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
