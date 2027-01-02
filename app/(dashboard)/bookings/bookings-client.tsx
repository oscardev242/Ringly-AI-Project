"use client";

import { useState } from "react";
import Link from "next/link";
import type { BookingListItem } from "@/lib/actions/booking-summaries";

function dateKey(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone });
}

function dayHeading(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const today = dateKey(iso, timeZone) === dateKey(new Date().toISOString(), timeZone);
  const weekday = date.toLocaleDateString("en-AU", { timeZone, weekday: "long" });
  const full = date.toLocaleDateString("en-AU", { timeZone, day: "numeric", month: "long" });
  return today ? `Today ${full}` : `${weekday} ${full}`;
}

function formatTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString("en-AU", { timeZone, hour: "numeric", minute: "2-digit" });
}

function formatDuration(startsAt: string, endsAt: string): string {
  const minutes = Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return hours === 1 ? "1 hour" : `${hours % 1 === 0 ? hours : hours.toFixed(1)} hours`;
}

function statusChip(b: BookingListItem) {
  if (b.status === "cancelled") return <span className="chip bad">Cancelled</span>;
  if (b.status === "completed") return <span className="chip off">Completed</span>;
  if (b.wasRescheduled) return <span className="chip">Moved</span>;
  return <span className="chip ok">Confirmed</span>;
}

function BookingRow({ b, timeZone }: { b: BookingListItem; timeZone: string }) {
  return (
    <Link href={`/bookings/${b.id}`} className="booking-list-row">
      <div className="booking-list-time">
        <b>{formatTime(b.startsAt, timeZone)}</b>
        <span className="sub">{formatDuration(b.startsAt, b.endsAt)}</span>
      </div>
      <div className="booking-list-detail">
        <b>{b.customerName || "Information wasn't given"}</b>
        {b.service && <span className="booking-list-service">{b.service}</span>}
        {b.callSummary && <p className="sub">{b.callSummary}</p>}
        <span className="sub">{b.location || "Information wasn't given"}</span>
      </div>
      {statusChip(b)}
    </Link>
  );
}

function groupByDay(items: BookingListItem[], timeZone: string): [string, BookingListItem[]][] {
  const groups = new Map<string, BookingListItem[]>();
  for (const item of items) {
    const key = dateKey(item.startsAt, timeZone);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return [...groups.entries()];
}

export function BookingsClient({
  upcoming,
  past,
  timeZone,
}: {
  upcoming: BookingListItem[];
  past: BookingListItem[];
  timeZone: string;
}) {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const items = tab === "upcoming" ? upcoming : past;
  const groups = groupByDay(items, timeZone);

  return (
    <div className="frame">
      <div className="top">
        <div>
          <Link href="/overview" className="link">
            ← Back
          </Link>
          <h1>All bookings</h1>
          <p className="sub">
            Every job Ringly has booked, with a short summary of each call where one&apos;s available. Times are
            in {timeZone}.
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        <button type="button" aria-pressed={tab === "upcoming"} onClick={() => setTab("upcoming")}>
          Coming up ({upcoming.length})
        </button>
        <button type="button" aria-pressed={tab === "past"} onClick={() => setTab("past")}>
          Past ({past.length})
        </button>
      </div>

      {groups.length === 0 ? (
        <p className="empty">
          {tab === "upcoming" ? "No upcoming bookings." : "No past bookings yet."}
        </p>
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          {groups.map(([key, dayItems]) => (
            <div key={key}>
              <h3 style={{ marginBottom: 10 }}>{dayHeading(dayItems[0].startsAt, timeZone)}</h3>
              <div className="stack" style={{ gap: 10 }}>
                {dayItems.map((b) => (
                  <BookingRow key={b.id} b={b} timeZone={timeZone} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
