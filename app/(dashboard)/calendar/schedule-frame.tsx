"use client";

import { type ReactNode, useState } from "react";
import { CalendarConnectionsSlideshow } from "./calendar-connect";
import { CalendarGrid } from "./calendar-client";
import { AddAppointmentDialog } from "./add-appointment-dialog";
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
          {!isConnected && <span className="chip bad">Calendar not connected</span>}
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

      <CalendarGrid refreshKey={refreshKey} onSlotClick={isConnected ? openDialog : undefined} timezone={timezone} />

      <AddAppointmentDialog
        open={dialogOpen}
        defaultDate={dialogDate}
        defaultHour={dialogHour}
        businessName={businessName}
        timezone={timezone}
        onClose={() => setDialogOpen(false)}
        onBooked={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
