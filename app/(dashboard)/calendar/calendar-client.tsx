"use client";

import { useEffect, useMemo, useState } from "react";
import {
  cancelAppointment,
  deleteBusyPeriod,
  getWeekEvents,
  listBusyPeriods,
  markAppointmentCompleted,
  type BusyPeriod,
  type WeekEvent,
} from "@/lib/actions/calendar";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const ROW_HEIGHT = 64;
const MIN_EVENT_HEIGHT = 28;
export const GRID_START_HOUR = HOURS[0];
export const GRID_END_HOUR = HOURS[HOURS.length - 1] + 1;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatHour(h: number) {
  const hour12 = ((h + 11) % 12) + 1;
  return `${hour12}:00 ${h < 12 ? "am" : "pm"}`;
}

function formatEventTime(d: Date) {
  const hour12 = ((d.getHours() + 11) % 12) + 1;
  const minutes = d.getMinutes();
  return `${hour12}${minutes ? ":" + String(minutes).padStart(2, "0") : ""}${
    d.getHours() < 12 ? "am" : "pm"
  }`;
}

function startOfWeek(d: Date) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day; // back up to Monday
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function CalendarGrid({
  refreshKey,
  onSlotClick,
  timezone,
}: {
  refreshKey: number;
  onSlotClick?: (date: Date, hour: number) => void;
  timezone: string;
}) {
  const thisWeek = useMemo(() => startOfWeek(new Date()), []);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [events, setEvents] = useState<WeekEvent[]>([]);
  const [busyPeriods, setBusyPeriods] = useState<BusyPeriod[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedBusyId, setSelectedBusyId] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [removingBlock, setRemovingBlock] = useState(false);
  const [removeBlockError, setRemoveBlockError] = useState<string | null>(null);
  const [internalRefreshKey, setInternalRefreshKey] = useState(0);

  // Adjusting state during render (not in an effect) when a prop/state the
  // fetch depends on changes — the pattern React recommends instead of
  // calling setState synchronously inside useEffect's body.
  const [trackedWeekStart, setTrackedWeekStart] = useState(weekStart);
  if (weekStart !== trackedWeekStart) {
    setTrackedWeekStart(weekStart);
    setLoading(true);
  }

  const days = useMemo(() => {
    return DAY_LABELS.map((label, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return { label, date: d };
    });
  }, [weekStart]);

  const today = useMemo(() => new Date(), []);
  const rangeLabel = `${days[0].date.getDate()} ${
    MONTHS[days[0].date.getMonth()]
  } to ${days[4].date.getDate()} ${MONTHS[days[4].date.getMonth()]}`;

  useEffect(() => {
    let cancelled = false;
    const rangeStart = new Date(weekStart);
    const rangeEnd = new Date(weekStart);
    rangeEnd.setDate(rangeEnd.getDate() + 7);
    getWeekEvents(rangeStart.toISOString(), rangeEnd.toISOString(), timezone).then(
      (result) => {
        if (cancelled) return;
        setLoading(false);
        if (Array.isArray(result)) {
          setEvents(result);
          setLoadError(null);
        } else {
          setEvents([]);
          setLoadError(result.error);
        }
      },
    );
    listBusyPeriods(rangeStart.toISOString(), rangeEnd.toISOString()).then((result) => {
      if (cancelled) return;
      setBusyPeriods(Array.isArray(result) ? result : []);
    });
    return () => {
      cancelled = true;
    };
  }, [weekStart, refreshKey, internalRefreshKey, timezone]);

  async function handleMarkComplete(appointmentId: string) {
    setCompleting(true);
    setCompleteError(null);
    const result = await markAppointmentCompleted(appointmentId);
    setCompleting(false);
    if (result && "error" in result) {
      setCompleteError(result.error);
      return;
    }
    setSelectedEventId(null);
    setInternalRefreshKey((k) => k + 1);
  }

  async function handleCancel(appointmentId: string, title: string) {
    if (!confirm(`Remove "${title}" from the calendar? This cancels the booking.`)) return;
    setCancelling(true);
    setCancelError(null);
    const result = await cancelAppointment(appointmentId);
    setCancelling(false);
    if (result && "error" in result) {
      setCancelError(result.error);
      return;
    }
    setSelectedEventId(null);
    setInternalRefreshKey((k) => k + 1);
  }

  async function handleRemoveBlock(id: string) {
    if (!confirm("Remove this blocked time? Jobs can be booked into it again.")) return;
    setRemovingBlock(true);
    setRemoveBlockError(null);
    const result = await deleteBusyPeriod(id);
    setRemovingBlock(false);
    if (result && "error" in result) {
      setRemoveBlockError(result.error);
      return;
    }
    setSelectedBusyId(null);
    setInternalRefreshKey((k) => k + 1);
  }

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;
  const selectedBusyPeriod = busyPeriods.find((b) => b.id === selectedBusyId) ?? null;

  function shiftWeek(byDays: number) {
    setWeekStart((w) => {
      const next = new Date(w);
      next.setDate(next.getDate() + byDays);
      return next;
    });
  }

  const eventsByDay = useMemo(() => {
    const byDay: WeekEvent[][] = days.map(() => []);
    for (const ev of events) {
      const start = new Date(ev.startsAt);
      for (let i = 0; i < days.length; i++) {
        if (sameDay(start, days[i].date)) {
          byDay[i].push(ev);
          break;
        }
      }
    }
    return byDay;
  }, [events, days]);

  const busyByDay = useMemo(() => {
    const byDay: BusyPeriod[][] = days.map(() => []);
    for (const b of busyPeriods) {
      const start = new Date(b.startsAt);
      for (let i = 0; i < days.length; i++) {
        if (sameDay(start, days[i].date)) {
          byDay[i].push(b);
          break;
        }
      }
    }
    return byDay;
  }, [busyPeriods, days]);

  return (
    <section className="card">
      <div
        className="split"
        style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}
      >
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn soft icon"
            type="button"
            aria-label="Previous week"
            onClick={() => shiftWeek(-7)}
          >
            ‹
          </button>
          <button
            className="btn soft icon"
            type="button"
            aria-label="Next week"
            onClick={() => shiftWeek(7)}
          >
            ›
          </button>
          <button
            className="btn soft"
            type="button"
            onClick={() => setWeekStart(thisWeek)}
          >
            Today
          </button>
          <b style={{ marginLeft: 6 }}>{rangeLabel}</b>
        </div>
        <div className="row" style={{ gap: 18 }}>
          <span className="key">Booked by AI receptionist</span>
          <span className="key s">Added manually</span>
          <span className="key busy">Blocked</span>
        </div>
      </div>

      <div className="scroll">
        <div className="cal">
          <span />
          {days.map(({ label, date }) => (
            <div
              className={`hd ${sameDay(date, today) ? "today" : ""}`}
              key={label}
            >
              {label} {date.getDate()}
            </div>
          ))}
          <div>
            {HOURS.map((h) => (
              <div className="hr" key={h}>
                {formatHour(h)}
              </div>
            ))}
          </div>
          {days.map(({ label, date }, dayIndex) => (
            <div className="col" key={label}>
              {HOURS.map((h) =>
                onSlotClick ? (
                  <button
                    type="button"
                    className="slot"
                    key={h}
                    aria-label={`Add appointment on ${label} ${date.getDate()} at ${formatHour(h)}`}
                    onClick={() => onSlotClick(date, h)}
                  >
                    Add
                  </button>
                ) : (
                  <div className="slot" key={h} />
                ),
              )}
              {busyByDay[dayIndex].map((b) => {
                const start = new Date(b.startsAt);
                const end = new Date(b.endsAt);
                const startHour = start.getHours() + start.getMinutes() / 60;
                const endHour = end.getHours() + end.getMinutes() / 60;
                const clampedStart = Math.max(startHour, GRID_START_HOUR);
                const clampedEnd = Math.min(endHour, GRID_END_HOUR);
                if (clampedEnd <= clampedStart) return null;
                const top = (clampedStart - GRID_START_HOUR) * ROW_HEIGHT;
                const height = Math.max((clampedEnd - clampedStart) * ROW_HEIGHT, MIN_EVENT_HEIGHT);
                return (
                  <div
                    key={b.id}
                    className="ev busy"
                    style={{ top, height, cursor: "pointer" }}
                    title={`${b.label || "Blocked"} — click to remove`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedBusyId(b.id)}
                  >
                    <b>{b.label || "Blocked"}</b>
                    <span>
                      {formatEventTime(start)}–{formatEventTime(end)}
                    </span>
                  </div>
                );
              })}
              {eventsByDay[dayIndex].map((ev) => {
                const start = new Date(ev.startsAt);
                const end = new Date(ev.endsAt);
                const startHour = start.getHours() + start.getMinutes() / 60;
                const endHour = end.getHours() + end.getMinutes() / 60;
                const clampedStart = Math.max(startHour, GRID_START_HOUR);
                const clampedEnd = Math.min(endHour, GRID_END_HOUR);
                if (clampedEnd <= clampedStart) return null;
                // Height tracks the real duration (a 30-minute job is half a
                // row, a 2-hour job is two rows) — MIN_EVENT_HEIGHT just
                // keeps a very short booking from collapsing to nothing.
                const top = (clampedStart - GRID_START_HOUR) * ROW_HEIGHT;
                const height = Math.max(
                  (clampedEnd - clampedStart) * ROW_HEIGHT,
                  MIN_EVENT_HEIGHT,
                );
                const clickable = Boolean(ev.appointmentId);
                return (
                  <div
                    key={ev.id}
                    className={`ev${ev.bookedByRingly ? "" : " staff"}${clickable ? " clickable" : ""}`}
                    style={{ top, height, cursor: clickable ? "pointer" : undefined }}
                    title={clickable ? `${ev.title} — click to mark complete` : ev.title}
                    role={clickable ? "button" : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={clickable ? () => setSelectedEventId(ev.id) : undefined}
                  >
                    <b>{ev.title}</b>
                    <span>
                      {formatEventTime(start)}–{formatEventTime(end)}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {selectedEvent && selectedEvent.appointmentId && (
        <div className="conn" style={{ marginTop: 14 }}>
          <div>
            <b>{selectedEvent.title}</b>
            <br />
            <span className="sub">
              {formatEventTime(new Date(selectedEvent.startsAt))}–{formatEventTime(new Date(selectedEvent.endsAt))}
            </span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {completeError && (
              <p className="err" role="alert" style={{ margin: 0 }}>
                {completeError}
              </p>
            )}
            {cancelError && (
              <p className="err" role="alert" style={{ margin: 0 }}>
                {cancelError}
              </p>
            )}
            <button
              type="button"
              className="btn"
              disabled={completing || cancelling}
              onClick={() => handleMarkComplete(selectedEvent.appointmentId!)}
            >
              {completing ? "Marking complete…" : "Mark job complete"}
            </button>
            <button
              type="button"
              className="btn soft"
              disabled={completing || cancelling}
              onClick={() => handleCancel(selectedEvent.appointmentId!, selectedEvent.title)}
            >
              {cancelling ? "Removing…" : "Remove from calendar"}
            </button>
            <button type="button" className="btn soft" onClick={() => setSelectedEventId(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {selectedBusyPeriod && (
        <div className="conn" style={{ marginTop: 14 }}>
          <div>
            <b>{selectedBusyPeriod.label || "Blocked"}</b>
            <br />
            <span className="sub">
              {formatEventTime(new Date(selectedBusyPeriod.startsAt))}–
              {formatEventTime(new Date(selectedBusyPeriod.endsAt))}
            </span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {removeBlockError && (
              <p className="err" role="alert" style={{ margin: 0 }}>
                {removeBlockError}
              </p>
            )}
            <button
              type="button"
              className="btn soft"
              disabled={removingBlock}
              onClick={() => handleRemoveBlock(selectedBusyPeriod.id)}
            >
              {removingBlock ? "Removing…" : "Remove block"}
            </button>
            <button type="button" className="btn soft" onClick={() => setSelectedBusyId(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {loading && !loadError && <p className="empty">Loading your schedule…</p>}
      {loadError && (
        <p className="err" role="alert">
          {loadError}
        </p>
      )}
      {!loading && !loadError && events.length === 0 && (
        <p className="empty">
          No appointments yet. Connect a calendar under Integrations so Ringly
          can start booking.
        </p>
      )}
    </section>
  );
}
