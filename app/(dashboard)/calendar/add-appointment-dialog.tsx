"use client";

import { useEffect, useRef, useState } from "react";
import { bookAppointment } from "@/lib/actions/calendar";
import { GRID_START_HOUR, GRID_END_HOUR } from "./calendar-client";
import { SmsConsentFields } from "@/components/sms-consent-fields";

function toDateInputValue(d: Date) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toTimeInputValue(hour: number) {
  return `${String(Math.floor(hour)).padStart(2, "0")}:${hour % 1 ? "30" : "00"}`;
}

function formatHour(hour: number) {
  const hour12 = ((Math.floor(hour) + 11) % 12) + 1;
  const minutes = hour % 1 ? "30" : "00";
  return `${hour12}:${minutes} ${hour < 12 ? "am" : "pm"}`;
}

export function AddAppointmentDialog({
  open,
  defaultDate,
  defaultHour,
  businessName,
  onClose,
  onBooked,
}: {
  open: boolean;
  defaultDate: Date;
  defaultHour: number;
  businessName: string;
  onClose: () => void;
  onBooked: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [phone, setPhone] = useState("");
  const [smsTransactional, setSmsTransactional] = useState(false);
  const [smsMarketing, setSmsMarketing] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError(null);
      setPhone("");
      setSmsTransactional(false);
      setSmsMarketing(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") || "").trim();
    const reason = String(form.get("reason") || "").trim();
    const customerPhone = String(form.get("phone") || "").trim();
    const customerEmail = String(form.get("email") || "").trim();
    const dateStr = String(form.get("date") || "");
    const timeStr = String(form.get("start") || "");

    if (!name) {
      setError("Enter who the appointment is for.");
      return;
    }
    if (!dateStr) {
      setError("Choose a day.");
      return;
    }
    const start = new Date(`${dateStr}T${timeStr}:00`);
    const dow = start.getDay();
    if (dow === 0 || dow === 6) {
      setError("Choose a weekday.");
      return;
    }
    const startHour = start.getHours() + start.getMinutes() / 60;
    const latestStart = GRID_END_HOUR - 0.5;
    if (!(startHour >= GRID_START_HOUR && startHour <= latestStart)) {
      setError(
        `Choose a time between ${formatHour(GRID_START_HOUR)} and ${formatHour(latestStart)}.`,
      );
      return;
    }

    const end = new Date(start);
    end.setMinutes(end.getMinutes() + 30);

    setSubmitting(true);
    const result = await bookAppointment({
      customerName: name,
      customerPhone: customerPhone || undefined,
      customerEmail: customerEmail || undefined,
      notes: reason || undefined,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      smsConsentTransactional: smsTransactional,
      smsConsentMarketing: smsMarketing,
    });
    setSubmitting(false);

    if ("error" in result) {
      setError(result.error);
      return;
    }
    onBooked();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label="Add appointment"
    >
      <form method="dialog" onSubmit={handleSubmit}>
        <h2>Add appointment</h2>
        <label className="field">
          <span>Name</span>
          <input name="name" type="text" required autoFocus />
        </label>
        <label className="field">
          <span>Reason</span>
          <input name="reason" type="text" placeholder="Check-up" />
        </label>
        <div className="g2" style={{ marginTop: 10 }}>
          <label className="field">
            <span>Phone (optional)</span>
            <input
              name="phone"
              type="tel"
              placeholder="+15551234567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Email (optional)</span>
            <input name="email" type="email" />
          </label>
        </div>
        {phone.trim() && (
          <div style={{ marginTop: 14 }}>
            <SmsConsentFields
              businessName={businessName}
              transactional={smsTransactional}
              marketing={smsMarketing}
              onChangeTransactional={setSmsTransactional}
              onChangeMarketing={setSmsMarketing}
            />
          </div>
        )}
        <div className="g2" style={{ marginTop: 18 }}>
          <label className="field">
            <span>Day</span>
            <input
              name="date"
              type="date"
              defaultValue={toDateInputValue(defaultDate)}
            />
          </label>
          <label className="field">
            <span>Starts</span>
            <input
              name="start"
              type="time"
              step={1800}
              defaultValue={toTimeInputValue(defaultHour)}
            />
          </label>
        </div>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <button
            type="button"
            className="btn soft"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? "Adding…" : "Add appointment"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
