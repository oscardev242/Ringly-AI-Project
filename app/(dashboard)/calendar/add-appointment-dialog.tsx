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

function addMinutesToTimeInputValue(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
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
  timezone,
  onClose,
  onBooked,
}: {
  open: boolean;
  defaultDate: Date;
  defaultHour: number;
  businessName: string;
  timezone: string;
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
      // date/start/end are uncontrolled (defaultValue only applies on first
      // mount), so re-seed them here each time the dialog opens with a new
      // slot — otherwise they'd keep showing whichever slot was clicked
      // first, not the one that triggered this open.
      const dateInput = dialog.querySelector<HTMLInputElement>('input[name="date"]');
      const startInput = dialog.querySelector<HTMLInputElement>('input[name="start"]');
      const endInput = dialog.querySelector<HTMLInputElement>('input[name="end"]');
      if (dateInput) dateInput.value = toDateInputValue(defaultDate);
      if (startInput) startInput.value = toTimeInputValue(defaultHour);
      if (endInput) endInput.value = addMinutesToTimeInputValue(toTimeInputValue(defaultHour), 30);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, defaultDate, defaultHour]);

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
    const endTimeStr = String(form.get("end") || "");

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

    const end = new Date(`${dateStr}T${endTimeStr}:00`);
    const endHour = end.getHours() + end.getMinutes() / 60;
    if (!(endHour > startHour && endHour <= GRID_END_HOUR)) {
      setError(`Choose an end time after ${formatHour(startHour)} and by ${formatHour(GRID_END_HOUR)}.`);
      return;
    }

    setSubmitting(true);
    const result = await bookAppointment({
      customerName: name,
      customerPhone: customerPhone || undefined,
      customerEmail: customerEmail || undefined,
      notes: reason || undefined,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      timeZone: timezone,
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
        <div className="g3" style={{ marginTop: 18 }}>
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
          <label className="field">
            <span>Ends</span>
            <input
              name="end"
              type="time"
              step={1800}
              defaultValue={addMinutesToTimeInputValue(toTimeInputValue(defaultHour), 30)}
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
