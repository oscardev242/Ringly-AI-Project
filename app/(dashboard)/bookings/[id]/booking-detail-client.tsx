"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { BookingDetail } from "@/lib/actions/booking-summaries";
import { rescheduleAppointment, cancelAppointment } from "@/lib/actions/calendar";
import { formatPhoneNumber } from "@/lib/phone-format";
import { zonedTimeToUtc } from "@/lib/timezone";
import { BUSINESS_TYPE_LABELS } from "@/lib/business-types";

const MISSING = "Information wasn't given";

function formatDate(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString("en-AU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function formatTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleTimeString("en-AU", { timeZone, hour: "numeric", minute: "2-digit" });
}

function formatDateTime(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString("en-AU", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function toDateInputValue(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone });
}

function toTimeInputValue(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

function statusLabel(status: BookingDetail["status"]): string {
  if (status === "cancelled") return "Cancelled";
  if (status === "completed") return "Completed";
  return "Confirmed";
}

function RescheduleForm({
  booking,
  onClose,
  onDone,
}: {
  booking: BookingDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const durationMs = new Date(booking.endsAt).getTime() - new Date(booking.startsAt).getTime();
  const [date, setDate] = useState(toDateInputValue(booking.startsAt, booking.timeZone));
  const [time, setTime] = useState(toTimeInputValue(booking.startsAt, booking.timeZone));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const startsAt = zonedTimeToUtc(date, time, booking.timeZone);
    const endsAt = new Date(startsAt.getTime() + durationMs);
    const result = await rescheduleAppointment(booking.id, {
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      timeZone: booking.timeZone,
    });
    setPending(false);
    if (result && "error" in result) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="split">
          <h2>Reschedule</h2>
          <button type="button" className="link" onClick={onClose}>
            Close
          </button>
        </div>
        <form onSubmit={handleSubmit} className="stack" style={{ gap: 12, marginTop: 12 }}>
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            <span>Time</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
          </label>
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn" disabled={pending}>
            {pending ? "Saving…" : "Save new time"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function BookingDetailClient({ booking }: { booking: BookingDetail }) {
  const router = useRouter();
  const [showReschedule, setShowReschedule] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function handleCancel() {
    if (!window.confirm("Cancel this booking? This can't be undone here.")) return;
    setCancelling(true);
    setCancelError(null);
    const result = await cancelAppointment(booking.id);
    setCancelling(false);
    if (result && "error" in result) {
      setCancelError(result.error);
      return;
    }
    router.refresh();
  }

  const businessTypeLabel = BUSINESS_TYPE_LABELS[booking.businessType] ?? "Job";

  return (
    <div className="frame">
      <Link href="/bookings" className="link">
        ← All bookings
      </Link>

      <div className="top" style={{ marginTop: 8 }}>
        <div>
          <h1>{booking.customerName || MISSING}</h1>
          <p className="sub" style={{ marginTop: -2 }}>
            {businessTypeLabel} job booked by Ringly on a call
          </p>
        </div>
        <span className={`chip ${booking.status === "confirmed" ? "ok" : booking.status === "cancelled" ? "bad" : "off"}`}>
          {statusLabel(booking.status)}
        </span>
      </div>

      <div className="row" style={{ gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        {booking.customerPhone ? (
          <a className="btn" href={`tel:${booking.customerPhone}`}>
            Call {booking.customerName || "customer"}
          </a>
        ) : (
          <button type="button" className="btn" disabled>
            Call — {MISSING}
          </button>
        )}
        {booking.customerPhone ? (
          <a className="btn soft" href={`sms:${booking.customerPhone}`}>
            Text
          </a>
        ) : (
          <button type="button" className="btn soft" disabled>
            Text — {MISSING}
          </button>
        )}
        {booking.canReschedule ? (
          <button type="button" className="btn soft" onClick={() => setShowReschedule(true)}>
            Reschedule
          </button>
        ) : (
          booking.status === "confirmed" && (
            <button type="button" className="btn soft" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? "Cancelling…" : "Cancel booking"}
            </button>
          )
        )}
      </div>
      {cancelError && (
        <p className="err" role="alert">
          {cancelError}
        </p>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <b style={{ display: "block" }}>{formatDate(booking.startsAt, booking.timeZone)}</b>
        <span className="sub">
          {formatTime(booking.startsAt, booking.timeZone)} to {formatTime(booking.endsAt, booking.timeZone)},{" "}
          {booking.timeZone} time
        </span>
      </div>

      <div className="g2" style={{ marginBottom: 18 }}>
        <section className="card">
          <h2>What needs fixing</h2>
          <b style={{ display: "block", marginBottom: 6 }}>{booking.service || MISSING}</b>
          <p className="sub" style={{ margin: 0 }}>
            {booking.callSummary || MISSING}
          </p>
        </section>
        <section className="card">
          <h2>Customer</h2>
          <div className="stack" style={{ gap: 6 }}>
            <div>
              <b>{booking.customerName || MISSING}</b>
              {booking.isNewCustomer != null && (
                <span className="sub"> · {booking.isNewCustomer ? "New customer" : "Returning customer"}</span>
              )}
            </div>
            <div>
              {booking.customerPhone ? (
                <a href={`tel:${booking.customerPhone}`}>{formatPhoneNumber(booking.customerPhone)}</a>
              ) : (
                <span className="sub">{MISSING}</span>
              )}
            </div>
            <div>
              <span className="sub">{booking.customerEmail || MISSING}</span>
            </div>
            <div>
              <span className="sub">{booking.location || MISSING}</span>
              {booking.location && (
                <>
                  {" · "}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.location)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get directions
                  </a>
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      <div className="g2" style={{ marginBottom: 18 }}>
        <section className="card">
          <h2>Job details</h2>
          <div className="stack" style={{ gap: 6 }}>
            <div className="split">
              <span className="sub">Service</span>
              <span>{booking.service || MISSING}</span>
            </div>
            <div className="split">
              <span className="sub">Estimate</span>
              <span>{MISSING}</span>
            </div>
            <div className="split">
              <span className="sub">Property</span>
              <span>{MISSING}</span>
            </div>
            <div className="split">
              <span className="sub">Bring</span>
              <span>{MISSING}</span>
            </div>
          </div>
        </section>
        <section className="card">
          <h2>Getting in</h2>
          <div className="stack" style={{ gap: 6 }}>
            <div className="split">
              <span className="sub">Parking</span>
              <span>{MISSING}</span>
            </div>
            <div className="split">
              <span className="sub">Access</span>
              <span>{MISSING}</span>
            </div>
          </div>
        </section>
      </div>

      <p className="sub">
        Booked by Ringly at {formatDateTime(booking.createdAt, booking.timeZone)}
        {booking.reminderAt && (
          <>
            {" · "}Reminder text goes to {booking.customerName || "the customer"} at{" "}
            {formatDateTime(booking.reminderAt, booking.timeZone)}
          </>
        )}
      </p>
      <p className="sub">
        {booking.recordingUrl ? (
          <a href={booking.recordingUrl} target="_blank" rel="noreferrer">
            Listen to the call
          </a>
        ) : (
          <>Listen to the call — {MISSING}</>
        )}
      </p>

      {showReschedule && (
        <RescheduleForm
          booking={booking}
          onClose={() => setShowReschedule(false)}
          onDone={() => {
            setShowReschedule(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
